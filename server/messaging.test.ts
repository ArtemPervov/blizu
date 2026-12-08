import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import request from 'supertest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './app.js';
import {Store} from './db.js';
import {deliverTelegramBatch,processTelegramUpdate,type TelegramNotificationConfig,pollTelegramOnce} from './telegram-notifications.js';
const config:TelegramNotificationConfig={token:'123456789:FAKE_TEST_TOKEN_123456789012345',username:'blizubot',secret:'test-secret-with-at-least-sixteen-characters',origin:'https://blizu.test'};
function fixture(){const dir=mkdtempSync(join(tmpdir(),'blizu-messages-'));const f=createApp({store:new Store(':memory:'),demo:true,deliveryEnabled:true,dataDir:dir,telegram:config});return {...f,cleanup(){f.store.close();rmSync(dir,{recursive:true,force:true});}};}
async function login(app:ReturnType<typeof createApp>['app'],role:string){const a=request.agent(app);
 if(role==='logistic')await a.post('/api/auth/login').send({email:'logistic@demo.blizu.local',password:'demo-blizu-2026'}).expect(200);
 else await a.post('/api/auth/demo').send({role}).expect(200);return a;}
function link(f:ReturnType<typeof fixture>,id:string,user:string,update:number){
 f.store.run('INSERT INTO telegram_accounts VALUES (?,?)',id,user);
 processTelegramUpdate(f.store,config,{update_id:update,message:{text:'/start',from:{id:Number(id)},chat:{id:Number(id),type:'private'}}});
}

test('listing and order messages notify only recipients, queue Telegram links and appear together in the inbox',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider'),carrier=await login(f.app,'logistic'),outsider=await login(f.app,'operator');
  link(f,'111','demo-customer',1);link(f,'222','demo-provider',2);link(f,'333','demo-logistic',3);
  const id=(await buyer.post('/api/listings/l-repair/conversations').send({text:'Can you help me tomorrow?'}).expect(201)).body.id;
  const first=(await seller.get(`/api/conversations/${id}`)).body.messages[0].id;
  let items=(await seller.get('/api/conversations').expect(200)).body.items;
  assert.equal(items[0].lastMessage,'Can you help me tomorrow?');assert.equal(items[0].unreadCount,1);
  await outsider.post(`/api/conversations/${id}/read`).send({lastMessageId:first}).expect(404);
  await seller.post(`/api/conversations/${id}/read`).send({lastMessageId:first}).expect(200);
  assert.equal((await seller.get('/api/conversations')).body.items[0].unreadCount,0);
  await buyer.post(`/api/conversations/${id}/messages`).send({text:'A second message'}).expect(201);
  await seller.post(`/api/conversations/${id}/read`).send({lastMessageId:first}).expect(200);
  assert.equal((await seller.get('/api/conversations')).body.items[0].unreadCount,1);
  await buyer.post('/api/orders/order-demo/messages').send({text:'Delivery question'}).expect(201);
  items=(await carrier.get('/api/conversations').expect(200)).body.items;
  const order=items.find((x:{id:string})=>x.id==='order-order-demo');assert.ok(order);assert.equal(order.unreadCount,1);assert.equal(order.href,'/orders/order-demo');
  const last=(await carrier.get('/api/orders/order-demo')).body.messages.at(-1).id;
  await carrier.post('/api/orders/order-demo/messages/read').send({lastMessageId:last}).expect(200);
  assert.equal((await carrier.get('/api/conversations')).body.items.find((x:{id:string})=>x.id==='order-order-demo').unreadCount,0);
  await buyer.post(`/api/conversations/${id}/read`).send({lastMessageId:last}).expect(404);
  const rows=f.store.all<{userId:string;href:string}>('SELECT n.userId,n.href FROM telegram_outbox o JOIN notifications n ON n.id=o.notificationId');
  assert.ok(rows.some(x=>x.userId==='demo-provider' && x.href===`/dashboard/messages/${id}`));
  assert.ok(rows.some(x=>x.userId==='demo-logistic' && x.href==='/orders/order-demo'));
  assert.ok(rows.every(x=>x.userId!=='demo-customer'));
  const sent:{chat_id:string;reply_markup:{inline_keyboard:{url:string}[][]}}[]=[];
  await deliverTelegramBatch(f.store,config,(async(_url,init)=>{sent.push(JSON.parse(String(init?.body)));return Response.json({ok:true,result:{message_id:sent.length}});}) as typeof fetch);
  assert.ok(sent.some(x=>x.chat_id==='333' && x.reply_markup.inline_keyboard[0][0].url==='https://blizu.test/orders/order-demo'));
 }finally{f.cleanup();}
});

test('change events are sent after commit and a rolled back message emits nothing',()=>{
 const store=new Store(':memory:');try{
  const changes:string[]=[];const off=store.subscribeChanges(id=>changes.push(id));
  store.transaction(()=>{store.changed('one');store.changed('one');assert.deepEqual(changes,[]);});assert.deepEqual(changes,['one']);
  assert.throws(()=>store.transaction(()=>{store.changed('two');throw new Error('rollback');}));assert.deepEqual(changes,['one']);
  off();store.changed('three');assert.deepEqual(changes,['one']);
 }finally{store.close();}
});

test('authenticated SSE delivers immediate private invalidation hints through HTTP',async()=>{
 const f=fixture();const server=f.app.listen(0);await once(server,'listening');
 const address=server.address() as {port:number};const origin=`http://127.0.0.1:${address.port}`;const abort=new AbortController();
 try{
  const auth=await request(f.app).post('/api/auth/demo').send({role:'customer'}).expect(200);
  await request(f.app).get('/api/events').expect(401);
  const cookie=(auth.headers['set-cookie'] as unknown as string[]).map(x=>x.split(';')[0]).join('; ');
  const response=await fetch(origin+'/api/events',{headers:{cookie},signal:AbortSignal.any([abort.signal,AbortSignal.timeout(4000)])});
  assert.match(response.headers.get('content-type')!,/text\/event-stream/);assert.equal(response.headers.get('x-accel-buffering'),'no');
  const reader=response.body!.getReader(),decoder=new TextDecoder();assert.match(decoder.decode((await reader.read()).value),/event: ready/);
  f.store.changed('demo-provider');f.store.changed('demo-customer');
  assert.equal(decoder.decode((await reader.read()).value),'event: change\ndata: {}\n\n');
  await reader.cancel();
 }finally{abort.abort();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));f.cleanup();}
});

test('Telegram polling persists Start and Stop with a cursor, avoids duplicates and excludes concurrent pollers',async()=>{
 const f=fixture();try{
  let receivedOffset=-1;let welcomes=0;
  const update={update_id:10,message:{text:'/start',from:{id:111},chat:{id:111,type:'private'}}};
  const mock=(async(url,init)=>{
   if(String(url).endsWith('/sendMessage')){welcomes++;return Response.json({ok:true,result:{message_id:1}});}
   receivedOffset=JSON.parse(String(init?.body)).offset;return Response.json({ok:true,result:[update]});
  }) as typeof fetch;
  assert.equal(await pollTelegramOnce(f.store,config,'worker-a',mock),true);assert.equal(receivedOffset,0);assert.equal(welcomes,1);
  assert.equal(f.store.get<{enabled:number}>("SELECT enabled FROM telegram_chats WHERE telegramId='111'")!.enabled,1);
  assert.equal(f.store.get<{nextOffset:number}>('SELECT nextOffset FROM telegram_poll_state')!.nextOffset,11);
  assert.equal(await pollTelegramOnce(f.store,config,'worker-b',mock),false);
  await pollTelegramOnce(f.store,config,'worker-a',mock);assert.equal(receivedOffset,11);assert.equal(welcomes,1);
  processTelegramUpdate(f.store,config,{...update,update_id:12,message:{...update.message,text:'/stop'}});
  processTelegramUpdate(f.store,config,{update_id:13,my_chat_member:{chat:{id:111,type:'private'},new_chat_member:{status:'member'}}});
  assert.equal(f.store.get<{enabled:number}>("SELECT enabled FROM telegram_chats WHERE telegramId='111'")!.enabled,0);
 }finally{f.cleanup();}
});
