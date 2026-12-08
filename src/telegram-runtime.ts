type TelegramWebApp = {
  initData: string;
  ready(): void;
  expand(): void;
  openLink(url: string): void;
  BackButton?: {
    onClick(handler: () => void): void;
    offClick(handler: () => void): void;
    show(): void;
    hide(): void;
  };
};

export const telegramWebApp = () => (window as Window & { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;

let sdk:Promise<ReturnType<typeof telegramWebApp>>|undefined;
export function loadTelegramWebApp(){
  if(telegramWebApp())return Promise.resolve(telegramWebApp());
  sdk ??= new Promise(resolve=>{
    const script=document.createElement('script');
    let finished=false;
    const finish=()=>{if(finished)return;finished=true;window.clearTimeout(timeout);
      const telegram=telegramWebApp();if(!telegram)sdk=undefined;resolve(telegram);};
    const timeout=window.setTimeout(finish,8000);
    script.src='https://telegram.org/js/telegram-web-app.js';script.referrerPolicy='no-referrer';
    script.onload=finish;script.onerror=finish;document.head.append(script);
  });
  return sdk;
}

export function isTelegramMiniApp() {
  return !!telegramWebApp()?.initData || new URLSearchParams(window.location.hash.slice(1)).has("tgWebAppData");
}
