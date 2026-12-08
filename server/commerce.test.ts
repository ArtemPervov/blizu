import assert from 'node:assert/strict';
import {test} from 'node:test';
import request from 'supertest';
import sharp from 'sharp';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './app.js';
import {Store} from './db.js';
import {expireGroupBuys} from './deals.js';

function fixture(){const dir=mkdtempSync(join(tmpdir(),'blizu-commerce-'));const f=createApp({store:new Store(':memory:'),demo:true,deliveryEnabled:true,dataDir:dir});return {...f,cleanup(){f.store.close();rmSync(dir,{recursive:true,force:true});}};}
async function login(app:ReturnType<typeof createApp>['app'],role:string){const a=request.agent(app);await a.post('/api/auth/demo').send({role}).expect(200);return a;}
const future=(hours:number)=>new Date(Date.now()+hours*3600000).toISOString();
const base={title:'New marketplace listing',description:'Complete listing description with all relevant details.',category:'service',city:'Будва',price:25,unit:'item'};
const key=(tag:string)=>`booking-key-${tag}-2026`;
async function listing(seller:ReturnType<typeof request.agent>,slot=false,extra:Record<string,unknown>={}){
  return (await seller.post('/api/listings').send({...base,...(slot?{category:'carpool',listingType:'advance_slot',totalQuota:3,quotaUnit:'seats',routeOrigin:'Bar',routeDestination:'Budva',slotDeadlineAt:future(5),slotExecutionAt:future(6)}:{}),...extra}).expect(201)).body.id as string;
}
test('a catalogue booking fixes its price and hides both contacts until seller acceptance',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider'),outsider=await login(f.app,'operator');
  const listingId=await listing(seller);
  const id=(await buyer.post(`/api/listings/${listingId}/book`).send({key:key('standard')}).expect(201)).body.id;
  let deal=(await buyer.get(`/api/deals/${id}`).expect(200)).body.deal;
  assert.equal(deal.status,'CREATED');assert.equal(deal.fixedPriceEur,25);assert.equal(deal.contacts,null);
  const legacy=(await buyer.get(`/api/orders/${id}`)).body.order;assert.equal(legacy.providerContact,'');assert.equal(legacy.customerContact,'');
  await outsider.get(`/api/deals/${id}`).expect(403);
  await buyer.patch(`/api/deals/${id}/status`).send({status:'ACCEPTED'}).expect(403);
  await seller.patch(`/api/deals/${id}/status`).send({status:'ACCEPTED'}).expect(200);
  deal=(await buyer.get(`/api/deals/${id}`)).body.deal;assert.ok(deal.contacts.provider);assert.equal(deal.status,'ACCEPTED');
  f.store.run('UPDATE listings SET price=500 WHERE id=?',listingId);
  assert.equal((await buyer.get(`/api/deals/${id}`)).body.deal.fixedPriceEur,25);
  await buyer.patch(`/api/deals/${id}/status`).send({status:'CLOSED'}).expect(409);
  await seller.patch(`/api/deals/${id}/status`).send({status:'IN_PROGRESS'}).expect(200);
  await seller.patch(`/api/deals/${id}/status`).send({status:'DELIVERED'}).expect(200);
  await buyer.patch(`/api/deals/${id}/status`).send({status:'CLOSED'}).expect(200);
  await buyer.patch(`/api/deals/${id}/status`).send({status:'CANCELLED'}).expect(409);
  assert.ok(f.store.get<{closedAt:string}>('SELECT closedAt FROM orders WHERE id=?',id)!.closedAt);
 }finally{f.cleanup();}
});
test('quota reservation is atomic, retry-safe and returned once on cancellation',async()=>{
 const f=fixture();try{
  const first=await login(f.app,'customer'),second=await login(f.app,'arbiter'),seller=await login(f.app,'provider');
  const listingId=await listing(seller,true);
  const attempts=await Promise.all([first,second].map((agent,index)=>agent.post(`/api/listings/${listingId}/book`).send({quantity:2,key:key(String(index))})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
  const winner=attempts[0].status===201?first:second;const winnerIndex=attempts[0].status===201?0:1;
  const id=attempts[winnerIndex].body.id;
  const replay=await winner.post(`/api/listings/${listingId}/book`).send({quantity:2,key:key(String(winnerIndex))}).expect(200);assert.equal(replay.body.id,id);
  await winner.post(`/api/listings/${listingId}/book`).send({quantity:1,key:key(String(winnerIndex))}).expect(409);
  assert.equal(f.store.get<{availableQuota:number}>('SELECT availableQuota FROM listings WHERE id=?',listingId)!.availableQuota,1);
  await winner.patch(`/api/deals/${id}/status`).send({status:'CANCELLED'}).expect(200);
  await winner.patch(`/api/deals/${id}/status`).send({status:'CANCELLED'}).expect(409);
  assert.equal(f.store.get<{availableQuota:number}>('SELECT availableQuota FROM listings WHERE id=?',listingId)!.availableQuota,3);
  await first.post(`/api/listings/${listingId}/book`).send({quantity:0.5,key:key('fraction')}).expect(400);
  await seller.put(`/api/listings/${listingId}/slot`).send({listingType:'standard'}).expect(200);
 }finally{f.cleanup();}
});
test('late cancellation requires a recorded reason and never counts as a no-show',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider');
  const listingId=await listing(seller,true,{slotDeadlineAt:future(1),slotExecutionAt:future(2)});
  const id=(await buyer.post(`/api/listings/${listingId}/book`).send({key:key('late')}).expect(201)).body.id;
  await buyer.patch(`/api/deals/${id}/status`).send({status:'CANCELLED'}).expect(400);
  const reason='My travel plans changed unexpectedly.';
  await buyer.patch(`/api/deals/${id}/status`).send({status:'CANCELLED',reason}).expect(200);
  assert.equal((await buyer.get(`/api/deals/${id}`)).body.deal.cancellationReason,reason);
  assert.equal((await buyer.get('/api/auth/me')).body.user.noShowCount,0);
 }finally{f.cleanup();}
});
test('underfunded group buys cancel CREATED bookings at deadline and release all quota without penalties',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider');
  const listingId=await listing(seller,true,{category:'group_buy',price:1,totalQuota:140,quotaUnit:'eur_share',minThresholdEur:60,maxCapEur:140});
  const id=(await buyer.post(`/api/listings/${listingId}/book`).send({quantity:40,key:key('group')}).expect(201)).body.id;
  assert.equal((await buyer.get(`/api/deals/${id}`)).body.deal.fixedPriceEur,40);
  await seller.patch(`/api/deals/${id}/status`).send({status:'ACCEPTED'}).expect(409);
  assert.equal(expireGroupBuys(f.store,future(5.1)),1);assert.equal(expireGroupBuys(f.store,future(5.1)),0);
  assert.equal((await buyer.get(`/api/deals/${id}`)).body.deal.status,'CANCELLED');
  assert.equal(f.store.get<{availableQuota:number}>('SELECT availableQuota FROM listings WHERE id=?',listingId)!.availableQuota,140);
  assert.equal((await buyer.get('/api/auth/me')).body.user.noShowCount,0);
  await seller.post('/api/listings').send({...base,category:'group_buy',listingType:'advance_slot',totalQuota:141,quotaUnit:'eur_share',minThresholdEur:60,maxCapEur:141,slotDeadlineAt:future(5),slotExecutionAt:future(6)}).expect(400);
 }finally{f.cleanup();}
});
test('only the assigned logistician advances all five delivery states in order',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider');
  const listingId=await listing(seller,true);
  const id=(await buyer.post(`/api/listings/${listingId}/book`).send({key:key('logistics')}).expect(201)).body.id;
  await seller.patch(`/api/deals/${id}/logistics`).send({status:'IN_TRANSIT'}).expect(409);
  await seller.patch(`/api/deals/${id}/status`).send({status:'ACCEPTED'}).expect(200);
  await buyer.patch(`/api/deals/${id}/logistics`).send({status:'IN_TRANSIT'}).expect(403);
  await seller.patch(`/api/deals/${id}/logistics`).send({status:'READY_FOR_PICKUP'}).expect(409);
  for(const status of ['IN_TRANSIT','ARRIVED','READY_FOR_PICKUP','HANDED_OVER']){
   await seller.patch(`/api/deals/${id}/logistics`).send({status,trackingTag:'PM-9'}).expect(200);
   assert.equal((await buyer.get(`/api/deals/${id}`)).body.deal.logisticsStatus,status);
  }
  await buyer.patch(`/api/deals/${id}/status`).send({status:'CLOSED'}).expect(200);
  await seller.patch(`/api/deals/${id}/logistics`).send({status:'IN_TRANSIT'}).expect(409);
  await seller.patch(`/api/orders/${id}/status`).send({status:'in_transit'}).expect(409);
 }finally{f.cleanup();}
});
test('a linked request receives its first response timestamp and fixes the complete accepted offer price',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider');
  const req=(await buyer.post('/api/requests').send({title:'Find and deliver a product',description:'Please find this product and include delivery in the price.',category:'goods',city:'Будва',budget:60,kind:'service',productUrl:'https://example.test/product'}).expect(201)).body.id;
  await buyer.patch(`/api/requests/${req}`).send({title:'Find a specific product',description:'Please include all costs and delivery in the final price.',category:'goods',city:'Будва',budget:70,productUrl:'https://example.test/product'}).expect(200);
  const offer=(await seller.post(`/api/requests/${req}/offers`).send({price:55,message:'All costs and delivery are included.',eta:'Tomorrow afternoon',deliveryTerms:'To your address in Budva.'}).expect(201)).body.id;
  assert.ok(f.store.get<{firstResponseAt:string}>('SELECT firstResponseAt FROM requests WHERE id=?',req)!.firstResponseAt);
  const id=(await buyer.post(`/api/deals/from-offer/${offer}`).send({}).expect(201)).body.id;
  const duplicate=(await buyer.post(`/api/deals/from-offer/${offer}`).send({}).expect(200)).body.id;assert.equal(duplicate,id);
  f.store.run('UPDATE offers SET price=90 WHERE id=?',offer);
  const deal=(await buyer.get(`/api/deals/${id}`)).body.deal;assert.equal(deal.fixedPriceEur,55);assert.equal(deal.status,'ACCEPTED');assert.ok(deal.contacts.provider);
  await buyer.delete(`/api/requests/${req}`).expect(409);
 }finally{f.cleanup();}
});
test('disputes accept private validated photos from either party and preserve their price and quota',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider'),outsider=await login(f.app,'operator');
  const listingId=await listing(seller,true);const id=(await buyer.post(`/api/listings/${listingId}/book`).send({key:key('dispute')}).expect(201)).body.id;
  const photo=await sharp({create:{width:3,height:3,channels:3,background:'#cccccc'}}).png().toBuffer();
  await seller.post(`/api/deals/${id}/dispute`).field('reason','The booking terms are not being followed.').attach('photos',Buffer.from('bad'),{filename:'bad.png',contentType:'image/png'}).expect(400);
  const result=await seller.post(`/api/deals/${id}/dispute`).field('reason','The booking terms are not being followed.').attach('photos',photo,{filename:'proof.png',contentType:'image/png'}).expect(201);assert.ok(result.body.guidance);
  await buyer.get(`/api/deals/${id}/dispute/photos/0`).expect(200);await outsider.get(`/api/deals/${id}/dispute/photos/0`).expect(403);
  await buyer.post(`/api/deals/${id}/dispute`).send({reason:'Duplicate dispute is not allowed.'}).expect(409);
  const deal=(await buyer.get(`/api/deals/${id}`)).body.deal;assert.equal(deal.status,'DISPUTED');assert.equal(deal.fixedPriceEur,25);assert.equal(deal.contacts,null);
 }finally{f.cleanup();}
});
test('an arbitrator records unique confirmed no-shows and two events suspend new activity',async()=>{
 const f=fixture();try{
  const buyer=await login(f.app,'customer'),seller=await login(f.app,'provider'),arbiter=await login(f.app,'arbiter'),operator=await login(f.app,'operator');
  const listingId=await listing(seller,true);
  for(let i=0;i<2;i++){
   const id=(await buyer.post(`/api/listings/${listingId}/book`).send({key:key(`show-${i}`)}).expect(201)).body.id;
   await seller.patch(`/api/deals/${id}/status`).send({status:'ACCEPTED'}).expect(200);
   const body={userId:'demo-customer',reason:'Confirmed failure to arrive at the meeting.'};
   await operator.post(`/api/deals/${id}/no-show`).send(body).expect(403);
   await arbiter.post(`/api/deals/${id}/no-show`).send(body).expect(201);
   await arbiter.post(`/api/deals/${id}/no-show`).send(body).expect(200);
  }
  const user=(await buyer.get('/api/auth/me')).body.user;assert.equal(user.noShowCount,2);assert.equal(user.status,'suspended');
  await buyer.post(`/api/listings/${listingId}/book`).send({key:key('after')}).expect(403);
 }finally{f.cleanup();}
});
