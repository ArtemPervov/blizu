import {useState} from "react";
import {useNavigate} from "react-router-dom";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Check,ShieldCheck,Truck} from "lucide-react";
import type {Listing,Order,User} from "../../shared/types";
import {hasSystemRole} from "../../shared/types";
import {dealStateKeys,type DealState,type LogisticsState} from "../../shared/deals";
import {api,json,useAuth,useToast,useUiText} from "../lib";
import {Field,FormError,Modal} from "./ui";

export function BookingPanel({listing,authorize}:{listing:Listing;authorize:(action:()=>void)=>void}) {
  const tr=useUiText(),navigate=useNavigate();
  const {loading}=useAuth();
  const client=useQueryClient();
  const [quantity,setQuantity]=useState(1);
  const [key]=useState(()=>globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const quota=listing.listingType==='advance_slot';
  const book=useMutation({mutationFn:()=>api<{id:string}>(`/listings/${listing.id}/book`,{method:'POST',body:json({quantity,key})}),
    onSuccess:result=>{void client.invalidateQueries();navigate(`/orders/${result.id}`);}});
  return <div className="commerce-panel form-stack">
    {quota && <><p className="muted small">{tr('ui.slotAvailable',String(listing.availableQuota??0),listing.quotaUnit?tr(`ui.quota${listing.quotaUnit}`):'')}</p>
      {listing.routeOrigin && <p>{listing.routeOrigin} → {listing.routeDestination}</p>}
      <Field label={tr('ui.bookingQuantity')}><input type="number" min="0.01" max={listing.availableQuota??undefined}
        step={['seats','portions'].includes(listing.quotaUnit??'')?1:0.01} value={quantity} onChange={event=>setQuantity(Number(event.target.value))}/></Field></>}
    <button className="button primary full" disabled={loading || book.isPending || (quota && !listing.availableQuota) || quantity<=0}
      onClick={()=>authorize(()=>book.mutate())}>{tr(quota?'ui.bookSlot':'ui.orderListing')}</button>
    <small className="muted">{tr('ui.contactsAfterAcceptance')}</small><FormError message={book.error?.message}/>
  </div>;
}

export function DealActions({order,user,refresh}:{order:Order;user:User;refresh:()=>void}) {
  const tr=useUiText(),toast=useToast();
  const [modal,setModal]=useState<'cancel'|'dispute'|'noShow'|null>(null);
  const [reason,setReason]=useState(''),[target,setTarget]=useState(order.customerId),[photos,setPhotos]=useState<File[]>([]);
  const state=order.dealStatus??'ACCEPTED';
  const provider=order.providerId===user.id,buyer=order.customerId===user.id;
  const participant=provider||buyer||order.logisticianId===user.id;
  const terminal=['CLOSED','CANCELLED','DISPUTED'].includes(state);
  const change=useMutation({mutationFn:(action:{status?:DealState;logistics?:LogisticsState;modal?:string})=>{
    if(action.modal==='dispute'){
      const body=new FormData();body.set('reason',reason);photos.forEach(photo=>body.append('photos',photo));
      return api(`/deals/${order.id}/dispute`,{method:'POST',body});
    }
    if(action.modal==='noShow')return api(`/deals/${order.id}/no-show`,{method:'POST',body:json({userId:target,reason})});
    return api(`/deals/${order.id}/${action.logistics?'logistics':'status'}`,{method:'PATCH',body:json(action.logistics?{status:action.logistics}:{status:action.status,reason:action.modal==='cancel'?reason:''})});
  },onSuccess:()=>{setModal(null);setReason('');setPhotos([]);refresh();toast(tr('ui.orderStatusUpdated'),'success');}});
  const buttons:{label:string;status?:DealState;logistics?:LogisticsState}[]=[];
  if(provider && state==='CREATED')buttons.push({label:'ui.confirmBooking',status:'ACCEPTED'});
  if(provider && state==='ACCEPTED' && !order.logisticianId)buttons.push({label:'ui.startWork',status:'IN_PROGRESS'});
  if(provider && state==='IN_PROGRESS' && !order.logisticianId)buttons.push({label:'ui.markDelivered',status:'DELIVERED'});
  if(buyer && state==='DELIVERED')buttons.push({label:'ui.closeDeal',status:'CLOSED'});
  if(buyer && state==='IN_PROGRESS' && !order.logisticianId)buttons.push({label:'ui.confirmCompletion',status:'COMPLETED'});
  if(buyer && state==='COMPLETED')buttons.push({label:'ui.closeDeal',status:'CLOSED'});
  const next:{[key:string]:LogisticsState}={pending:'IN_TRANSIT',in_transit:'ARRIVED',arrived:'READY_FOR_PICKUP',ready_for_pickup:'HANDED_OVER'};
  if(order.logisticianId===user.id && ['ACCEPTED','IN_PROGRESS','DELIVERED'].includes(state) && next[order.logisticsStatus??'']){
    const logistics=next[order.logisticsStatus!];buttons.push({label:`ui.logistics${logistics}`,logistics});
  }
  function open(value:typeof modal){change.reset();setReason('');setPhotos([]);setModal(value);}
  return <div className="commerce-panel form-stack">
    <strong>{tr(dealStateKeys[state])}</strong>
    {!order.acceptedAt && <p className="muted small">{tr('ui.contactsAfterAcceptance')}</p>}
    {buttons.map(button=><button key={button.label} className="button primary" disabled={change.isPending} onClick={()=>change.mutate(button)}><Check size={16}/>{tr(button.label)}</button>)}
    {participant && ['CREATED','ACCEPTED'].includes(state) && <button className="button secondary" onClick={()=>open('cancel')}>{tr('ui.cancelBooking')}</button>}
    {participant && !terminal && <button className="button secondary" onClick={()=>open('dispute')}><ShieldCheck size={16}/>{tr('ui.openDealDispute')}</button>}
    {hasSystemRole(user,'arbiter') && !participant && !['CLOSED','CANCELLED','CREATED'].includes(state) && !!order.acceptedAt && <button className="button secondary" onClick={()=>open('noShow')}>{tr('ui.confirmNoShow')}</button>}
    <FormError message={!modal?change.error?.message:undefined}/>
    {modal && <Modal title={tr(modal==='cancel'?'ui.cancelBooking':modal==='dispute'?'ui.openDealDispute':'ui.confirmNoShow')} onClose={()=>{if(!change.isPending)setModal(null);}}>
      <form className="form-stack" onSubmit={event=>{event.preventDefault();change.mutate(modal==='cancel'?{status:'CANCELLED',modal}:{modal});}}>
        <p className="form-note">{tr(modal==='dispute'?'ui.disputeGuidance':modal==='cancel'?'ui.lateCancellationHint':'ui.noShowIndependentHint')}</p>
        {modal==='noShow' && <Field label={tr('ui.participant')}><select value={target} onChange={event=>setTarget(event.target.value)}>
          <option value={order.customerId}>{order.customerName}</option><option value={order.providerId}>{order.providerName}</option>
        </select></Field>}
        <Field label={tr('ui.reasonForTheDecision')}><textarea value={reason} onChange={event=>setReason(event.target.value)} rows={4} minLength={modal==='dispute'?15:10} maxLength={modal==='dispute'?5000:2000} required/></Field>
        {modal==='dispute' && <Field label={tr('ui.disputePhotos')}><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={event=>setPhotos(Array.from(event.target.files??[]))}/></Field>}
        <FormError message={change.error?.message}/>
        <button className="button primary" disabled={change.isPending || photos.length>5 || photos.some(file=>file.size>5*1024*1024)}>{tr('ui.confirm')}</button>
      </form>
    </Modal>}
  </div>;
}

type TelegramPrefs={configured:boolean;linked:boolean;connected:boolean;botUrl:string|null;enabled:boolean;requestsEnabled:boolean;updatesEnabled:boolean};
export function TelegramNotifications() {
  const tr=useUiText(),{user}=useAuth();
  const query=useQuery({queryKey:['telegram-notifications',user?.id],queryFn:()=>api<TelegramPrefs>('/profile/telegram-notifications'),refetchInterval:15000,enabled:!!user});
  const save=useMutation({mutationFn:(value:TelegramPrefs)=>api('/profile/telegram-notifications',{method:'PATCH',body:json({enabled:value.enabled,requestsEnabled:value.requestsEnabled,updatesEnabled:value.updatesEnabled})}),onSuccess:()=>{void query.refetch();}});
  const data=query.data;
  if(!data)return null;
  return <section className="profile-panel glass-panel form-stack"><h2><Truck size={19}/>{tr('ui.telegramNotifications')}</h2>
    <p>{tr(!data.configured?'ui.telegramNotConfigured':!data.linked?'ui.telegramLinkAccount':data.connected?'ui.telegramConnected':'ui.telegramStartBot')}</p>
    {data.configured && data.botUrl && <a className="button secondary" href={data.botUrl} target="_blank" rel="noopener noreferrer">{tr('ui.telegramOpenBot')}</a>}
    {data.configured && data.linked && (['enabled','requestsEnabled','updatesEnabled'] as const).map(field=><label key={field} className="profile-publication">
      <input type="checkbox" checked={data[field]} disabled={save.isPending} onChange={event=>save.mutate({...data,[field]:event.target.checked})}/>
      <span>{tr(field==='enabled'?'ui.telegramEnableNotifications':field==='requestsEnabled'?'ui.telegramRequestNotifications':'ui.telegramDealNotifications')}</span>
    </label>)}
    <FormError message={save.error?.message}/>
  </section>;
}
