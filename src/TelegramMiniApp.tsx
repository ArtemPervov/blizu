import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import type { User } from "../shared/types";
import { Empty, Loading } from "./components/ui";
import { ApiError, useAuth, useUiText } from "./lib";
import { isTelegramMiniApp, loadTelegramWebApp, telegramWebApp } from "./telegram-runtime";

export function TelegramNavigation() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const telegram = telegramWebApp();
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
  const { loading, membership, miniAppLogin,logout } = useAuth();
  const navigate = useNavigate();
  const flight = useRef<Promise<User | undefined> | undefined>(undefined);
  const [problem, setProblem] = useState<{ code?: string; reason?: string }>();
  const [attempt,setAttempt]=useState(0);
  const fromTelegram = isTelegramMiniApp();

  useEffect(() => {
    if (!fromTelegram || loading || !membership?.miniApp) return;
    let active = true;
    flight.current ??= loadTelegramWebApp().then((telegram) => {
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
  }, [fromTelegram, loading, membership?.miniApp, miniAppLogin, navigate,attempt]);

  if (!fromTelegram) return <Navigate to="/" replace />;
  if (loading || (membership?.miniApp && !problem)) return <div className="page-shell"><Loading /></div>;
  const blocked = problem?.code === "ACCOUNT_BLOCKED";
  const prompt = problem?.code==='MINI_APP_REOPEN' ? 'ui.reopenTelegramApp' : problem?.code==='MINI_APP_SESSION_CONFLICT'
    ? 'ui.differentSessionAccount' : membership?.miniApp ? "ui.miniAppTryAgain" : "ui.miniAppDisabled";
  return (
    <div className="page-shell">
      <Empty title={tr(blocked ? "ui.accessDenied" : "ui.miniAppTitle")}
        description={blocked ? (problem.reason || tr("ui.blockedMembership")) : tr(prompt)}>
        {problem?.code==='MINI_APP_SESSION_CONFLICT'
          ? <button className="button secondary" onClick={()=>void logout().then(()=>{flight.current=undefined;setProblem(undefined);setAttempt(value=>value+1);}).catch(()=>setProblem({}))}>{tr('ui.signOut')}</button>
          : !blocked && membership?.miniApp && problem?.code!=='MINI_APP_REOPEN' && <button className="button primary" onClick={()=>{flight.current=undefined;setProblem(undefined);setAttempt(value=>value+1);}}>{tr("ui.continueWithTelegram")}</button>}
        <Link className="button secondary" to="/" replace>{tr("ui.miniAppBrowse")}</Link>
      </Empty>
    </div>
  );
}
