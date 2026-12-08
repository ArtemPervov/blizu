import {telegramNotificationConfig} from './telegram-notifications.js';

const config=telegramNotificationConfig(process.env);
if(!config)throw new Error('Enable TELEGRAM_NOTIFICATIONS_ENABLED and configure the bot credentials first.');
async function call<T>(method:string,body:Record<string,unknown>={}):Promise<T>{
  const response=await fetch(`https://api.telegram.org/bot${config!.token}/${method}`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),
  });
  const result=await response.json() as {ok:boolean;result:T};
  if(!response.ok || !result.ok)throw new Error(`Telegram ${method} failed (HTTP ${response.status}).`);
  return result.result;
}
const bot=await call<{id:number;username:string}>('getMe');
if(bot.username.toLowerCase()!==config.username.toLowerCase())throw new Error('TELEGRAM_BOT_USERNAME does not match the configured token.');
const existing=await call<{url:string}>('getWebhookInfo');
const url=`${config.origin}/api/telegram/webhook`;
if(existing.url && existing.url!==url && !process.argv.includes('--replace-webhook'))
  throw new Error('This bot already has a different webhook. Review it before using --replace-webhook.');
if(config.updatesMode==='polling'){
  await call('deleteWebhook',{drop_pending_updates:false});
  console.log(JSON.stringify({configured:true,bot:bot.username,mode:'polling'}));
}else{
  await call('setWebhook',{url,secret_token:config.secret,allowed_updates:['message','my_chat_member'],drop_pending_updates:false});
  console.log(JSON.stringify({configured:true,bot:bot.username,webhook:url}));
}
