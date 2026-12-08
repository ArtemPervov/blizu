import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import type { User } from "../shared/types";
import { Empty, Loading } from "./components/ui";
import { ApiError, useAuth, useUiText } from "./lib";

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
const webApp = () => (window as Window & { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
let sdk: Promise<TelegramWebApp | undefined> | undefined;

function loadTelegram() {
  if (webApp()) return Promise.resolve(webApp());
  sdk ??= new Promise((resolve) => {
    const script = document.createElement("script");
    const finish = () => { window.clearTimeout(timeout); resolve(webApp()); };
    const timeout = window.setTimeout(finish, 8000);
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.referrerPolicy = "no-referrer";
    script.onload = finish;
    script.onerror = finish;
    document.head.append(script);
  });
  return sdk;
}

export function TelegramNavigation() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const telegram = webApp();
    const back = telegram?.initData && telegram.BackButton;
    if (!back || pathname === "/mini-app") return;
    const goBack = () => window.history.state?.idx > 0 ? navigate(-1) : navigate("/", { replace: true });
    if (pathname === "/") back.hide();
    else {
      back.show();
      back.onClick(goBack);
    }
    return () => { back.offClick(goBack); back.hide(); };
  }, [pathname, navigate]);
  return null;
}

export function TelegramMiniApp() {
  const tr = useUiText();
  const { loading, membership, miniAppLogin } = useAuth();
  const navigate = useNavigate();
  const flight = useRef<Promise<User | undefined> | undefined>(undefined);
  const [problem, setProblem] = useState<{ code?: string; reason?: string }>();
  const fromTelegram = !!webApp()?.initData || new URLSearchParams(window.location.hash.slice(1)).has("tgWebAppData");

  useEffect(() => {
    if (!fromTelegram || loading || !membership?.miniApp) return;
    let active = true;
    flight.current ??= loadTelegram().then((telegram) => {
      telegram?.ready();
      telegram?.expand();
      if (telegram?.initData) return miniAppLogin(telegram.initData);
    });
    void flight.current.then((user) => {
      if (!active) return;
      if (user) navigate(user.charterPending ? "/?auth=charter" : "/", { replace: true });
      else setProblem({});
    }).catch((error: unknown) => {
      if (active) setProblem(error instanceof ApiError ? { code: error.code, reason: error.reason } : {});
    });
    return () => { active = false; };
  }, [fromTelegram, loading, membership?.miniApp, miniAppLogin, navigate]);

  if (!fromTelegram) return <Navigate to="/" replace />;
  if (loading || (membership?.miniApp && !problem)) return <div className="page-shell"><Loading /></div>;
  const needsLink = problem?.code === "MINI_APP_LINK_REQUIRED";
  const blocked = problem?.code === "ACCOUNT_BLOCKED";
  const prompt = needsLink ? "ui.miniAppConnectAccount" : membership?.miniApp ? "ui.miniAppTryAgain" : "ui.miniAppDisabled";
  return (
    <div className="page-shell">
      <Empty title={tr(blocked ? "ui.accessDenied" : "ui.miniAppTitle")}
        description={blocked ? (problem.reason || tr("ui.blockedMembership")) : tr(prompt)}>
        {needsLink && <button className="button primary" onClick={() => {
          const site = new URL("/", window.location.origin).href;
          const telegram = webApp();
          if (telegram) telegram.openLink(site);
          else window.location.assign(site);
        }}>{tr("ui.miniAppOpenWebsite")}</button>}
        <Link className="button secondary" to="/" replace>{tr("ui.miniAppBrowse")}</Link>
      </Empty>
    </div>
  );
}
