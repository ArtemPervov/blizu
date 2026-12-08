import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import type { AuthRequest } from "./app.js";
import { Store, now } from "./db.js";
import { uiMessages } from "../shared/ui-messages.js";
import { HttpError } from "./errors.js";

export type TelegramNotificationConfig={token:string;username:string;secret:string;origin:string;updatesMode?:'webhook'|'polling'};
export function telegramNotificationConfig(env:NodeJS.ProcessEnv):TelegramNotificationConfig|undefined {
  if(env.TELEGRAM_NOTIFICATIONS_ENABLED!=='true')return;
  const token=z.string().regex(/^\d{6,16}:[A-Za-z0-9_-]{20,}$/,'Set TELEGRAM_BOT_TOKEN.').parse(env.TELEGRAM_BOT_TOKEN);
  const secret=z.string().regex(/^[A-Za-z0-9_-]{16,256}$/,'Set TELEGRAM_WEBHOOK_SECRET.').parse(env.TELEGRAM_WEBHOOK_SECRET);
  const username=z.string().regex(/^[A-Za-z0-9_]{5,32}$/).parse(env.TELEGRAM_BOT_USERNAME??'blizubot');
  if(env.TELEGRAM_OAUTH_CLIENT_ID && token.split(':')[0]!==env.TELEGRAM_OAUTH_CLIENT_ID)
    throw new Error('Telegram notification bot must match the Telegram sign-in bot.');
  const origin=new URL(env.APP_ORIGIN!).origin;
  if(!origin.startsWith('https://'))throw new Error('Telegram notifications require an HTTPS APP_ORIGIN.');
  const updatesMode=z.enum(['webhook','polling']).default('webhook').parse(env.TELEGRAM_UPDATES_MODE);
  return {token,secret,username,origin,updatesMode};
}
const digest=(value:string)=>createHash('sha256').update(value).digest();
const telegramUpdate=z.looseObject({update_id:z.number().int().nonnegative(),message:z.looseObject({text:z.string().optional(),
  from:z.looseObject({id:z.number().int().positive()}).optional(),chat:z.looseObject({id:z.number().int(),type:z.string()})}).optional(),
  my_chat_member:z.looseObject({chat:z.looseObject({id:z.number().int(),type:z.string()}),new_chat_member:z.looseObject({status:z.string()})}).optional()});

export function processTelegramUpdate(store:Store,config:TelegramNotificationConfig,value:unknown,inTransaction=false) {
  const input=telegramUpdate.parse(value);
  const apply=()=>{
    if(!store.run('INSERT OR IGNORE INTO telegram_updates VALUES (?,?)',input.update_id,now()).changes)return false;
    const message=input.message;
    if(message?.chat.type==='private' && message.chat.id===message.from?.id && /^\/(?:start|stop)(?:@\w+)?(?:\s|$)/.test(message.text??'')){
      const enabled=/^\/start/.test(message.text!)?1:0;
      store.run('INSERT INTO telegram_chats VALUES (?,?,?) ON CONFLICT(telegramId) DO UPDATE SET enabled=excluded.enabled,updatedAt=excluded.updatedAt',String(message.from!.id),enabled,now());
    }
    const change=input.my_chat_member;
    if(change?.chat.type==='private'){
      // Only /start opts in. A Telegram membership change must not undo /stop.
      if(['kicked','left'].includes(change.new_chat_member.status))
        store.run('UPDATE telegram_chats SET enabled=0,updatedAt=? WHERE telegramId=?',now(),String(change.chat.id));
    }
    return true;
  };
  const fresh=inTransaction?apply():store.transaction(apply);
  if(fresh && input.message?.chat.type==='private' && input.message.from?.id===input.message.chat.id && /^\/start(?:@\w+)?(?:\s|$)/.test(input.message.text??''))
    return {method:'sendMessage',chat_id:input.message.chat.id,text:uiMessages['ui.telegramBotWelcome'],
      reply_markup:{inline_keyboard:[[{text:uiMessages['ui.telegramOpenBlizu'],url:`${config.origin}/dashboard/profile`}]]}};
  return {ok:true};
}
export function registerTelegramNotificationRoutes(app:Express,store:Store,requireUser:RequestHandler,config?:TelegramNotificationConfig) {
  app.get('/api/profile/telegram-notifications',requireUser,(req:AuthRequest,res)=>{
    const prefs=store.get<{enabled:number;requestsEnabled:number;updatesEnabled:number}>('SELECT * FROM telegram_notification_prefs WHERE userId=?',req.user!.id);
    const link=store.get<{telegramId:string;enabled:number|null}>(`SELECT t.telegramId,c.enabled FROM telegram_accounts t
      LEFT JOIN telegram_chats c ON c.telegramId=t.telegramId WHERE t.userId=?`,req.user!.id);
    res.json({configured:!!config,linked:!!link,connected:!!link?.enabled,botUrl:config?`https://t.me/${config.username}?start=notifications`:null,
      enabled:!!(prefs?.enabled??1),requestsEnabled:!!(prefs?.requestsEnabled??1),updatesEnabled:!!(prefs?.updatesEnabled??1)});
  });
  app.patch('/api/profile/telegram-notifications',requireUser,(req:AuthRequest,res)=>{
    const input=z.strictObject({enabled:z.boolean(),requestsEnabled:z.boolean(),updatesEnabled:z.boolean()}).parse(req.body);
    store.run(`INSERT INTO telegram_notification_prefs VALUES (?,?,?,?) ON CONFLICT(userId) DO UPDATE SET
      enabled=excluded.enabled,requestsEnabled=excluded.requestsEnabled,updatesEnabled=excluded.updatesEnabled`,
      req.user!.id,Number(input.enabled),Number(input.requestsEnabled),Number(input.updatesEnabled));
    res.json({ok:true});
  });
  app.post('/api/telegram/webhook',(req,res)=>{
    if(!config || !timingSafeEqual(digest(req.get('X-Telegram-Bot-Api-Secret-Token')??''),digest(config.secret)))
      throw new HttpError(403,uiMessages['ui.telegramWebhookDenied']);
    res.json(processTelegramUpdate(store,config,req.body));
  });
}

export async function pollTelegramOnce(store:Store,config:TelegramNotificationConfig,owner:string,fetcher:typeof fetch=fetch,signal?:AbortSignal) {
  const lease=store.transaction(()=>{
    if(!store.run(`UPDATE telegram_poll_state SET leaseOwner=?,leasedUntil=? WHERE id=1
      AND (leasedUntil IS NULL OR leasedUntil<=? OR leaseOwner=?)`,owner,new Date(Date.now()+60000).toISOString(),now(),owner).changes)return;
    return store.get<{nextOffset:number}>('SELECT nextOffset FROM telegram_poll_state WHERE id=1')!;
  });
  if(!lease)return false;
  const response=await fetcher(`https://api.telegram.org/bot${config.token}/getUpdates`,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({offset:lease.nextOffset,limit:100,timeout:20,allowed_updates:['message','my_chat_member']}),
    signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000),
  });
  const result=await response.json() as {ok?:boolean;result?:unknown[]};
  if(!response.ok || !result.ok || !Array.isArray(result.result))throw new Error('Telegram polling failed.');
  const replies:ReturnType<typeof processTelegramUpdate>[]=[];
  for(const raw of result.result){
    const update=telegramUpdate.parse(raw);
    const reply=store.transaction(()=>{
      const current=store.get<{leaseOwner:string}>('SELECT leaseOwner FROM telegram_poll_state WHERE id=1');
      if(current?.leaseOwner!==owner)throw new Error('Telegram polling lease lost.');
      const reply=processTelegramUpdate(store,config,update,true);
      store.run('UPDATE telegram_poll_state SET nextOffset=? WHERE id=1 AND leaseOwner=?',update.update_id+1,owner);
      return reply;
    });
    replies.push(reply);
  }
  for(const reply of replies){
    if(!('method' in reply))continue;
    try { await fetcher(`https://api.telegram.org/bot${config.token}/sendMessage`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reply),
      signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000),
    }); } catch { /* /start is saved; ordinary notifications use the durable outbox. */ }
  }
  return true;
}

export function startTelegramPolling(store:Store,config?:TelegramNotificationConfig) {
  if(config?.updatesMode!=='polling')return ()=>{};
  const owner=randomUUID(),abort=new AbortController();
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,failures=0;
  const tick=async()=>{
    let delay=1000;
    try { const acquired=await pollTelegramOnce(store,config,owner,fetch,abort.signal);failures=0;delay=acquired?100:5000; }
    catch { if(!stopped) {failures++;delay=Math.min(60000,1000*2**Math.min(failures,6));console.warn('Telegram polling unavailable; retrying.');} }
    if(!stopped){timer=setTimeout(()=>void tick(),delay);timer.unref();}
  };
  void tick();
  return ()=>{stopped=true;abort.abort();if(timer)clearTimeout(timer);
    store.run('UPDATE telegram_poll_state SET leaseOwner=NULL,leasedUntil=NULL WHERE leaseOwner=?',owner);};
}
type DeliveryRow={notificationId:string;attempts:number;userId:string;text:string;href:string;topic:string;telegramId:string;
  chatEnabled:number;enabled:number;requestsEnabled:number;updatesEnabled:number;userStatus:string};
export async function deliverTelegramBatch(store:Store,config:TelegramNotificationConfig,fetcher:typeof fetch=fetch,max=10) {
  let processed=0;
  for(let index=0;index<max;index++){
    const row=store.transaction(()=>{
      const candidate=store.get<DeliveryRow>(`SELECT o.notificationId,o.attempts,n.userId,n.text,n.href,n.topic,t.telegramId,
        COALESCE(c.enabled,0) chatEnabled,COALESCE(p.enabled,1) enabled,COALESCE(p.requestsEnabled,1) requestsEnabled,
        COALESCE(p.updatesEnabled,1) updatesEnabled,u.status userStatus
        FROM telegram_outbox o JOIN notifications n ON n.id=o.notificationId JOIN users u ON u.id=n.userId
        JOIN telegram_accounts t ON t.userId=n.userId LEFT JOIN telegram_chats c ON c.telegramId=t.telegramId
        LEFT JOIN telegram_notification_prefs p ON p.userId=n.userId
        WHERE (o.state='pending' AND o.nextAttemptAt<=?) OR (o.state='sending' AND o.lockedUntil<=?)
        ORDER BY o.nextAttemptAt,o.notificationId LIMIT 1`,now(),now());
      if(!candidate)return;
      store.run("UPDATE telegram_outbox SET state='sending',attempts=attempts+1,lockedUntil=? WHERE notificationId=?",new Date(Date.now()+45000).toISOString(),candidate.notificationId);
      return candidate;
    });
    if(!row)break;
    processed++;
    if(!row.chatEnabled || !row.enabled || row.userStatus==='blocked' || (row.topic==='request' && (!row.requestsEnabled || row.userStatus!=='active')) || (row.topic!=='request' && !row.updatesEnabled)){
      store.run("UPDATE telegram_outbox SET state='failed',lastErrorCode='DISABLED',lockedUntil=NULL WHERE notificationId=?",row.notificationId);continue;
    }
    let code='NETWORK',retry=0,messageId:string|null=null;
    try{
      const link=row.href.startsWith('/') && !row.href.startsWith('//')?new URL(row.href,config.origin):new URL('/dashboard',config.origin);
      if(link.origin!==config.origin)throw new Error('invalid link');
      const response=await fetcher(`https://api.telegram.org/bot${config.token}/sendMessage`,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),
        body:JSON.stringify({chat_id:row.telegramId,text:row.text.slice(0,3900),link_preview_options:{is_disabled:true},
          reply_markup:{inline_keyboard:[[{text:uiMessages['ui.telegramOpenBlizu'],url:link.href}]]}}),
      });
      const result=await response.json() as {ok?:boolean;error_code?:number;parameters?:{retry_after?:number};result?:{message_id:number}};
      if(response.ok && result.ok){messageId=String(result.result!.message_id);code='OK';}
      else {code=String(result.error_code??response.status);retry=Math.max(0,Math.min(86400,result.parameters?.retry_after??0));}
    }catch{code='NETWORK';}
    if(code==='OK')store.run("UPDATE telegram_outbox SET state='sent',sentAt=?,telegramMessageId=?,lockedUntil=NULL,lastErrorCode=NULL WHERE notificationId=?",now(),messageId,row.notificationId);
    else {
      const terminal=['400','401','403'].includes(code) || row.attempts+1>=32;
      if(code==='403')store.run('UPDATE telegram_chats SET enabled=0 WHERE telegramId=?',row.telegramId);
      store.run('UPDATE telegram_outbox SET state=?,nextAttemptAt=?,lastErrorCode=?,lockedUntil=NULL WHERE notificationId=?',terminal?'failed':'pending',
        new Date(Date.now()+Math.max(retry,Math.min(900,2**(row.attempts+1)))*1000).toISOString(),code,row.notificationId);
      if(code==='429')break;
    }
  }
  return processed;
}
export function startTelegramDelivery(store:Store,config?:TelegramNotificationConfig) {
  if(!config)return ()=>{};
  let running=false,stopped=false;
  const tick=()=>{
    if(running || stopped)return;
    running=true;
    void deliverTelegramBatch(store,config).catch(()=>console.warn('Telegram delivery batch failed; the outbox will retry.')).finally(()=>{running=false;});
  };
  store.onNotification=()=>{setTimeout(tick,0).unref();};
  const timer=setInterval(tick,1000);timer.unref();tick();
  return ()=>{stopped=true;clearInterval(timer);store.onNotification=undefined;};
}
