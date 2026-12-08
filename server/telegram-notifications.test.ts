import assert from 'node:assert/strict';
import {test} from 'node:test';
import request from 'supertest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createApp} from './app.js';
import {Store} from './db.js';
import {deliverTelegramBatch,type TelegramNotificationConfig} from './telegram-notifications.js';
const config:TelegramNotificationConfig={token:'123456789:FAKE_TEST_TOKEN_123456789012345',username:'blizubot',secret:'test-secret-with-at-least-sixteen-characters',origin:'https://blizu.test'};
function fixture(){const dir=mkdtempSync(join(tmpdir(),'blizu-bot-'));const f=createApp({store:new Store(':memory:'),demo:true,deliveryEnabled:true,dataDir:dir,telegram:config});return {...f,cleanup(){f.store.close();rmSync(dir,{recursive:true,force:true});}};}
async function login(app:ReturnType<typeof createApp>['app'],role:string){const a=request.agent(app);await a.post('/api/auth/demo').send({role}).expect(200);return a;}
async function start(f:ReturnType<typeof fixture>,telegramId:number,userId:string,update:number){
 f.store.run('INSERT INTO telegram_accounts (telegramId,userId) VALUES (?,?)',String(telegramId),userId);
 await request(f.app).post('/api/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token',config.secret).send({update_id:update,message:{text:'/start notifications',from:{id:telegramId},chat:{id:telegramId,type:'private'}}}).expect(200);
}
test('Telegram webhook verifies its secret, processes updates once and links only the verified account ID',async()=>{
 const f=fixture();try{
  const member=await login(f.app,'provider');
  const update={update_id:100,message:{text:'/start arbitrary-user-id',from:{id:111},chat:{id:111,type:'private'}}};
  await request(f.app).post('/api/telegram/webhook').send(update).expect(403);
  f.store.run("INSERT INTO telegram_accounts (telegramId,userId) VALUES ('111','demo-provider')");
  const first=await request(f.app).post('/api/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token',config.secret).send(update).expect(200);
  assert.equal(first.body.method,'sendMessage');
  const repeated=await request(f.app).post('/api/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token',config.secret).send(update).expect(200);
  assert.equal(repeated.body.method,undefined);
  assert.equal(f.store.get<{n:number}>('SELECT COUNT(*) n FROM telegram_updates')!.n,1);
  assert.equal((await member.get('/api/profile/telegram-notifications')).body.connected,true);
  await request(f.app).post('/api/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token',config.secret).send({update_id:101,message:{text:'/stop',from:{id:111},chat:{id:111,type:'private'}}}).expect(200);
  assert.equal((await member.get('/api/profile/telegram-notifications')).body.connected,false);
 }finally{f.cleanup();}
});
test('new requests notify matching categories and cities, and offers queue buyer notifications in the same transaction',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider');
  await start(f,111,'demo-provider',1);await start(f,222,'demo-customer',2);
  f.store.run("UPDATE listings SET city='Будва' WHERE id='l-repair'");
  const body={title:'Air conditioner repair',description:'Please repair an air conditioner in the apartment.',category:'repair',city:'Будва',budget:50,kind:'service'};
  const id=(await buyer.post('/api/requests').send(body).expect(201)).body.id;
  const queued=f.store.all<{userId:string;topic:string}>('SELECT n.userId,n.topic FROM telegram_outbox o JOIN notifications n ON n.id=o.notificationId');
  assert.ok(queued.some(row=>row.userId==='demo-provider' && row.topic==='request'));
  const previous=queued.length;
  await buyer.post('/api/requests').send({...body,city:'Котор'}).expect(201);
  assert.equal(f.store.all('SELECT * FROM telegram_outbox').length,previous);
  await seller.post(`/api/requests/${id}/offers`).send({price:45,message:'I can repair it with all costs included.',eta:'Tomorrow morning'}).expect(201);
  const buyerQueue=f.store.get<{text:string}>('SELECT n.text FROM telegram_outbox o JOIN notifications n ON n.id=o.notificationId WHERE n.userId=?','demo-customer');assert.ok(buyerQueue);
  const delivered:{url:string;body:{chat_id:string;text:string;reply_markup:{inline_keyboard:{url:string}[][]}}}[]=[];
  const mock=(async(url,init)=>{delivered.push({url:String(url),body:JSON.parse(String(init?.body))});return Response.json({ok:true,result:{message_id:delivered.length}});}) as typeof fetch;
  const total=await deliverTelegramBatch(f.store,config,mock);
  assert.ok(total>=2);assert.ok(delivered.some(d=>d.body.chat_id==='111' && d.body.reply_markup.inline_keyboard[0][0].url===`https://blizu.test/requests/${id}`));
  assert.equal(await deliverTelegramBatch(f.store,config,mock),0);
 }finally{f.cleanup();}
});
test('the durable outbox retries temporary errors, obeys Telegram retry_after and disables blocked chats',async()=>{
 const f=fixture();try{
  await start(f,111,'demo-provider',1);
  f.store.notify('demo-provider','Important order update','/orders/example');
  await deliverTelegramBatch(f.store,config,(async()=>Response.json({ok:false,error_code:429,parameters:{retry_after:120}},{status:429})) as typeof fetch);
  let row=f.store.get<{state:string;attempts:number;nextAttemptAt:string}>('SELECT * FROM telegram_outbox')!;
  assert.equal(row.state,'pending');assert.equal(row.attempts,1);assert.ok(Date.parse(row.nextAttemptAt)>Date.now()+110000);
  f.store.run("UPDATE telegram_outbox SET nextAttemptAt='2000-01-01T00:00:00.000Z'");
  await deliverTelegramBatch(f.store,config,(async()=>Response.json({ok:true,result:{message_id:17}})) as typeof fetch);
  row=f.store.get('SELECT * FROM telegram_outbox')!;assert.equal(row.state,'sent');assert.equal(row.attempts,2);
  f.store.notify('demo-provider','Another update','/orders/example');
  await deliverTelegramBatch(f.store,config,(async()=>Response.json({ok:false,error_code:403},{status:403})) as typeof fetch);
  assert.equal(f.store.get<{enabled:number}>("SELECT enabled FROM telegram_chats WHERE telegramId='111'")!.enabled,0);
  assert.equal(f.store.get<{state:string}>("SELECT state FROM telegram_outbox WHERE lastErrorCode='403'")!.state,'failed');
 }finally{f.cleanup();}
});
test('notification preferences, bans and transaction rollback suppress outgoing messages',async()=>{
 const f=fixture();try{
  const member=await login(f.app,'provider');await start(f,111,'demo-provider',1);
  assert.throws(()=>f.store.transaction(()=>{f.store.notify('demo-provider','Rollback','/dashboard');throw new Error('rollback');}),/rollback/);
  assert.equal(f.store.all('SELECT * FROM telegram_outbox').length,0);
  await member.patch('/api/profile/telegram-notifications').send({enabled:true,requestsEnabled:false,updatesEnabled:true}).expect(200);
  f.store.notify('demo-provider','No request notification','/requests/id','request');assert.equal(f.store.all('SELECT * FROM telegram_outbox').length,0);
  f.store.notify('demo-provider','Queue before ban','/orders/id');f.store.run("UPDATE users SET status='blocked' WHERE id='demo-provider'");
  let calls=0;await deliverTelegramBatch(f.store,config,(async()=>{calls++;return Response.json({ok:true,result:{message_id:1}});}) as typeof fetch);assert.equal(calls,0);
 }finally{f.cleanup();}
});
