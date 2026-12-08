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

export function isTelegramMiniApp() {
  return !!telegramWebApp()?.initData || new URLSearchParams(window.location.hash.slice(1)).has("tgWebAppData");
}

export function openMiniAppSignIn() {
  const url = new URL("/?auth=mini-app-link", window.location.origin).href;
  const telegram = telegramWebApp();
  if (telegram?.initData) telegram.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
