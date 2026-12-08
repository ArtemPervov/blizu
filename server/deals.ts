import { audit } from "./moderation.js";
import { randomUUID } from "node:crypto";
import type { Deal, DealState, LogisticsState } from "../shared/deals.js";
import { dealStateKeys } from "../shared/deals.js";
import { hasSystemRole, type User } from "../shared/types.js";
import { uiMessages } from "../shared/ui-messages.js";
import { Store, now } from "./db.js";
import { HttpError } from "./errors.js";

export type DealRow = {
  id:string;listingId:string|null;requestId:string|null;customerId:string;providerId:string;logisticianId:string|null;
  title:string;kind:string;city:string;quantity:number;price:number;status:string;dealStatus:DealState;
  logisticsStatus:string|null;createdAt:string;acceptedAt:string|null;bookedQuota:number;quotaReleased:number;cancellationReason:string;
};
type Slot = {id:string;providerId:string;title:string;category:string;coreCategory:string;city:string;price:number;status:string;
  listingType:string;totalQuota:number|null;availableQuota:number|null;quotaUnit:string|null;minThresholdCents:number|null;
  maxCapCents:number|null;slotDeadlineAt:string|null;slotExecutionAt:string|null};
const activeStates = ["CREATED","ACCEPTED","IN_PROGRESS","DELIVERED","COMPLETED"];
export function activeMember(store:Store,id:string) {
  if (!store.get("SELECT 1 FROM users WHERE id=? AND status='active' AND NOT EXISTS(SELECT 1 FROM account_restrictions a WHERE a.userId=users.id)",id))
    throw new HttpError(403,uiMessages["ui.accountSuspended"]);
}
export function dealRow(store:Store,id:string) {
  const row=store.get<DealRow>("SELECT * FROM orders WHERE id=?",id);
  if(!row) throw new HttpError(404,uiMessages["ui.orderNotFound"]);
  return row;
}
export function readDeal(store:Store,id:string,user:User):Deal {
  const row=dealRow(store,id);
  if(![row.customerId,row.providerId,row.logisticianId].includes(user.id) && !hasSystemRole(user,"arbiter"))
    throw new HttpError(403,uiMessages["ui.orderAccessDenied"]);
  const contacts=row.acceptedAt ? store.get<{buyer:string;provider:string}>(`SELECT c.contact buyer,p.contact provider FROM users c JOIN users p ON p.id=? WHERE c.id=?`,row.providerId,row.customerId)! : null;
  return {id:row.id,listingId:row.listingId,requestId:row.requestId,buyerId:row.customerId,providerId:row.providerId,
    logisticianId:row.logisticianId,title:row.title,city:row.city,quantity:row.quantity,fixedPriceEur:row.price,status:row.dealStatus,
    logisticsStatus:(row.logisticsStatus?.toUpperCase()??null) as LogisticsState|null,createdAt:row.createdAt,acceptedAt:row.acceptedAt,
    cancellationReason:row.cancellationReason,contacts};
}
function notifyDeal(store:Store,row:DealRow,text:string) {
  for(const id of new Set([row.customerId,row.providerId,row.logisticianId].filter((id):id is string=>!!id)))
    store.notify(id,`${row.title}: ${text}`,`/orders/${row.id}`);
}
function returnQuota(store:Store,row:DealRow) {
  if(row.listingId && store.run("UPDATE orders SET quotaReleased=1 WHERE id=? AND bookedQuota=1 AND quotaReleased=0",row.id).changes)
    store.run("UPDATE listings SET availableQuota=availableQuota+? WHERE id=?",row.quantity,row.listingId);
}
export function cancelDealInTransaction(store:Store,row:DealRow,reason:string) {
  if(!["CREATED","ACCEPTED"].includes(row.dealStatus)) throw new HttpError(409,uiMessages["ui.statusTransitionUnavailable"]);
  store.run("UPDATE orders SET dealStatus='CANCELLED',status='cancelled',cancellationReason=?,closedAt=?,updatedAt=? WHERE id=?",reason,now(),now(),row.id);
  returnQuota(store,row);
  store.event(row.id,"cancelled",reason || uiMessages["ui.dealCancelled"]);
  notifyDeal(store,row,`${uiMessages["ui.dealCancelled"]}${reason ? ` — ${reason}` : ""}`);
}
export function bookListing(store:Store,buyerId:string,listingId:string,quantity:number,key:string) {
  return store.transaction(()=>{
    activeMember(store,buyerId);
    const fingerprint=JSON.stringify([listingId,quantity]);
    const previous=store.get<{dealId:string;fingerprint:string}>("SELECT dealId,fingerprint FROM booking_keys WHERE buyerId=? AND key=?",buyerId,key);
    if(previous) {
      if(previous.fingerprint!==fingerprint) throw new HttpError(409,uiMessages["ui.bookingKeyConflict"]);
      return {id:previous.dealId,created:false};
    }
    const slot=store.get<Slot>(`SELECT l.* FROM listings l WHERE l.id=? AND l.status='published'
      AND NOT EXISTS(SELECT 1 FROM listing_moderation m WHERE m.listingId=l.id)
      AND NOT EXISTS(SELECT 1 FROM listing_sources s WHERE s.listingId=l.id)`,listingId);
    if(!slot) throw new HttpError(404,uiMessages["ui.listingUnavailable"]);
    activeMember(store,slot.providerId);
    if(slot.providerId===buyerId) throw new HttpError(400,uiMessages["ui.bookingOwnListing"]);
    const stamp=now();
    if((slot.slotDeadlineAt && slot.slotDeadlineAt<=stamp) || (slot.slotExecutionAt && slot.slotExecutionAt<=stamp))
      throw new HttpError(409,uiMessages["ui.slotBookingClosed"]);
    const quota=slot.listingType==='advance_slot';
    if(slot.quotaUnit==='eur_share' && Math.abs(quantity*100-Math.round(quantity*100))>0.000001) throw new HttpError(400,uiMessages['ui.bookingQuantityInvalid']);
    if(!quota && quantity!==1) throw new HttpError(400,uiMessages["ui.bookingQuantityInvalid"]);
    if(quota && ["seats","portions"].includes(slot.quotaUnit!) && !Number.isInteger(quantity)) throw new HttpError(400,uiMessages["ui.bookingQuantityInvalid"]);
    const price=slot.quotaUnit==='eur_share' ? quantity : Math.round(slot.price*100*quantity)/100;
    if(!Number.isFinite(price) || price<=0 || price>1000000) throw new HttpError(400,uiMessages["ui.bookingQuantityInvalid"]);
    if(quota && !store.run("UPDATE listings SET availableQuota=availableQuota-? WHERE id=? AND availableQuota>=?",quantity,listingId,quantity).changes)
      throw new HttpError(409,uiMessages["ui.slotQuotaUnavailable"]);
    const id=randomUUID();
    const delivery=slot.coreCategory==='delivery' || slot.coreCategory==='carpool';
    store.run(`INSERT INTO orders (id,customerId,providerId,listingId,title,kind,city,price,status,createdAt,updatedAt,
      quantity,dealStatus,bookedQuota,logisticianId,logisticsStatus,workflowVersion)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,2)`,id,buyerId,slot.providerId,listingId,slot.title,delivery?'delivery':'service',slot.city,
      price,'pending',stamp,stamp,quantity,'CREATED',quota?1:0,delivery?slot.providerId:null,delivery?'pending':null);
    store.run("INSERT INTO booking_keys VALUES (?,?,?,?)",buyerId,key,id,fingerprint);
    store.event(id,'pending',uiMessages["ui.dealCreated"]);
    notifyDeal(store,dealRow(store,id),uiMessages["ui.dealCreated"]);
    return {id,created:true};
  });
}
export function acceptDealOffer(store:Store,buyerId:string,offerId:string) {
  return store.transaction(()=>{
    activeMember(store,buyerId);
    const offer=store.get<{requestId:string;providerId:string;price:number;message:string;eta:string;deliveryTerms:string}>("SELECT * FROM offers WHERE id=?",offerId);
    if(!offer) throw new HttpError(404,uiMessages["ui.offerNotFound"]);
    const request=store.get<{id:string;customerId:string;title:string;kind:string;city:string;status:string}>("SELECT * FROM requests WHERE id=?",offer.requestId)!;
    if(request.customerId!==buyerId) throw new HttpError(403,uiMessages["ui.onlyAuthorChooses"]);
    const existing=store.get<{id:string;providerId:string}>("SELECT id,providerId FROM orders WHERE requestId=?",request.id);
    if(existing && existing.providerId===offer.providerId) return {id:existing.id,created:false};
    activeMember(store,offer.providerId);
    if(!store.run("UPDATE requests SET status='assigned' WHERE id=? AND status='open'",request.id).changes)
      throw new HttpError(409,uiMessages["ui.providerChosen"]);
    const id=randomUUID();
    store.run(`INSERT INTO orders (id,customerId,providerId,requestId,title,kind,city,price,status,createdAt,updatedAt,
      logisticianId,logisticsStatus,dealStatus,acceptedAt,workflowVersion) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'ACCEPTED',?,2)`,
      id,buyerId,offer.providerId,request.id,request.title,request.kind,request.city,offer.price,'confirmed',now(),now(),
      request.kind==='delivery'?offer.providerId:null,request.kind==='delivery'?'pending':null,now());
    store.event(id,'confirmed',`${offer.eta}. ${offer.message}. ${offer.deliveryTerms}`);
    notifyDeal(store,dealRow(store,id),uiMessages["ui.dealAccepted"]);
    return {id,created:true};
  });
}
export function transitionDeal(store:Store,id:string,actor:User,target:DealState,reason='') {
  return store.transaction(()=>{
    const row=dealRow(store,id);
    const buyer=row.customerId===actor.id;
    const provider=row.providerId===actor.id;
    if(!buyer && !provider) throw new HttpError(403,uiMessages["ui.orderAccessDenied"]);
    if(target==='CANCELLED') {
      if(row.listingId) {
        const slot=store.get<Slot>("SELECT * FROM listings WHERE id=?",row.listingId)!;
        if(slot.slotExecutionAt && Date.parse(slot.slotExecutionAt)-Date.now()<3*3600000 && reason.trim().length<10)
          throw new HttpError(400,uiMessages["ui.lateCancellationReason"]);
      }
      cancelDealInTransaction(store,row,reason);
      return;
    }
    const allowed:Partial<Record<DealState,DealState[]>>={CREATED:['ACCEPTED'],ACCEPTED:['IN_PROGRESS'],IN_PROGRESS:['DELIVERED','COMPLETED'],DELIVERED:['COMPLETED','CLOSED'],COMPLETED:['CLOSED']};
    if(!allowed[row.dealStatus]?.includes(target)) throw new HttpError(409,uiMessages["ui.statusTransitionUnavailable"]);
    if((['ACCEPTED','IN_PROGRESS','DELIVERED'].includes(target) && !provider) || (['COMPLETED','CLOSED'].includes(target) && !buyer))
      throw new HttpError(403,uiMessages["ui.youDonTHaveAccessToThis"]);
    if(target==='ACCEPTED') {
      activeMember(store,actor.id);activeMember(store,row.customerId);
      if(row.listingId) {
        const slot=store.get<Slot>("SELECT * FROM listings WHERE id=?",row.listingId)!;
        if(slot.coreCategory==='group_buy') {
          const sum=store.get<{cents:number}>("SELECT COALESCE(SUM(ROUND(price*100)),0) cents FROM orders WHERE listingId=? AND dealStatus NOT IN ('CANCELLED','DISPUTED')",row.listingId)!.cents;
          if(sum<(slot.minThresholdCents??0)) throw new HttpError(409,uiMessages["ui.groupBuyThresholdPending"]);
        }
      }
    }
    if(['COMPLETED','CLOSED'].includes(target) && row.kind==='delivery' && row.logisticsStatus!=='handed_over')
      throw new HttpError(409,uiMessages["ui.deliveryMustBeHandedOver"]);
    const legacy={ACCEPTED:'confirmed',IN_PROGRESS:'in_progress',DELIVERED:'delivered',COMPLETED:'completed',CLOSED:'closed'} as const;
    store.run(`UPDATE orders SET dealStatus=?,status=?,acceptedAt=CASE WHEN ?='ACCEPTED' THEN ? ELSE acceptedAt END,
      closedAt=CASE WHEN ?='CLOSED' THEN ? ELSE NULL END,updatedAt=? WHERE id=?`,target,legacy[target as keyof typeof legacy],target,now(),target,now(),now(),id);
    if(target==='CLOSED' && row.requestId) store.run("UPDATE requests SET status='closed' WHERE id=?",row.requestId);
    store.event(id,legacy[target as keyof typeof legacy],uiMessages[dealStateKeys[target]]);
    notifyDeal(store,row,uiMessages[dealStateKeys[target]]);
  });
}
export function transitionLogistics(store:Store,id:string,actor:User,target:LogisticsState,trackingTag?:string) {
  store.transaction(()=>{
    const row=dealRow(store,id);
    if(actor.id!==row.logisticianId) throw new HttpError(403,uiMessages["ui.logisticianOnly"]);
    if(!['ACCEPTED','IN_PROGRESS','DELIVERED'].includes(row.dealStatus)) throw new HttpError(409,uiMessages["ui.statusTransitionUnavailable"]);
    const sequence=['pending','in_transit','arrived','ready_for_pickup','handed_over'];
    if(sequence[sequence.indexOf(row.logisticsStatus??'')+1]!==target.toLowerCase()) throw new HttpError(409,uiMessages["ui.statusTransitionUnavailable"]);
    const state=target==='HANDED_OVER'?'DELIVERED':'IN_PROGRESS';
    const legacy=target==='IN_TRANSIT'?'in_transit':target==='ARRIVED'||target==='READY_FOR_PICKUP'?'arrived':'delivered';
    store.run("UPDATE orders SET logisticsStatus=?,dealStatus=?,status=?,trackingTag=COALESCE(?,trackingTag),updatedAt=? WHERE id=?",target.toLowerCase(),state,legacy,trackingTag??null,now(),id);
    store.event(id,legacy,uiMessages[`ui.logistics${target}`]);
    notifyDeal(store,row,uiMessages[`ui.logistics${target}`]);
  });
}
export function expireGroupBuys(store:Store,asOf=now()) {
  return store.transaction(()=>{
    let cancelled=0;
    for(const slot of store.all<Slot>("SELECT * FROM listings WHERE coreCategory='group_buy' AND listingType='advance_slot' AND status='published' AND slotDeadlineAt<=?",asOf)) {
      const raised=store.get<{sum:number}>("SELECT COALESCE(SUM(ROUND(price*100)),0) sum FROM orders WHERE listingId=? AND dealStatus NOT IN ('CANCELLED','DISPUTED')",slot.id)!.sum;
      if(raised>=(slot.minThresholdCents??0)) continue;
      for(const row of store.all<DealRow>("SELECT * FROM orders WHERE listingId=? AND dealStatus='CREATED'",slot.id)) {
        cancelDealInTransaction(store,row,uiMessages["ui.groupBuyThresholdFailed"]);cancelled++;
      }
      store.run("UPDATE listings SET status='archived' WHERE id=?",slot.id);
    }
    return cancelled;
  });
}
export function recordNoShow(store:Store,id:string,actor:User,userId:string,reason:string) {
  return store.transaction(()=>{
    if(!hasSystemRole(actor,'arbiter')) throw new HttpError(403,uiMessages["ui.independentArbiterRequired"]);
    const row=dealRow(store,id);
    if([row.customerId,row.providerId,row.logisticianId].includes(actor.id)) throw new HttpError(403,uiMessages["ui.noShowIndependentReview"]);
    if(![row.customerId,row.providerId,row.logisticianId].includes(userId)) throw new HttpError(400,uiMessages["ui.noShowParticipantRequired"]);
    const existing=store.get<{id:string}>("SELECT id FROM no_show_events WHERE dealId=? AND userId=?",id,userId);
    if(existing) return {id:existing.id,recorded:false};
    if(!['ACCEPTED','IN_PROGRESS','DELIVERED','COMPLETED','DISPUTED'].includes(row.dealStatus) || !row.acceptedAt) throw new HttpError(409,uiMessages["ui.noShowClosedDeal"]);
    const eventId=randomUUID();
    store.run("INSERT INTO no_show_events VALUES (?,?,?,?,?,?)",eventId,id,userId,actor.id,reason,now());
    const member=store.get<{noShowCount:number;status:string}>("SELECT noShowCount,status FROM users WHERE id=?",userId)!;
    audit(store,actor.id,"deal.no_show","order",id,row.title,reason,{noShowCount:member.noShowCount-1},{userId,...member});
    store.notify(userId,uiMessages["ui.noShowRecorded"],`/orders/${id}`);
    return {id:eventId,recorded:true};
  });
}
