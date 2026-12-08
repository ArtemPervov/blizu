import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import type { User } from "../shared/types";
import { Empty, Field, FormError, Loading } from "./components/ui";
import { ApiError, useAuth, useUiText } from "./lib";
import { isTelegramMiniApp, openMiniAppSignIn, telegramWebApp } from "./telegram-runtime";

let sdk: Promise<ReturnType<typeof telegramWebApp>> | undefined;

function loadTelegram() {
  if (telegramWebApp()) return Promise.resolve(telegramWebApp());
  sdk ??= new Promise((resolve) => {
    const script = document.createElement("script");
    const finish = () => { window.clearTimeout(timeout); resolve(telegramWebApp()); };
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
  const { loading, membership, miniAppLogin } = useAuth();
  const navigate = useNavigate();
  const flight = useRef<Promise<User | undefined> | undefined>(undefined);
  const [problem, setProblem] = useState<{ code?: string; reason?: string }>();
  const fromTelegram = isTelegramMiniApp();
  const pairing = useMutation({
    mutationFn: (code: string) => miniAppLogin(telegramWebApp()!.initData, code),
    onSuccess: (user) => navigate(user.charterPending ? "/?auth=charter" : "/", { replace: true }),
  });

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
        {needsLink && (
          <form className="form-stack mini-app-pairing" onSubmit={(event) => {
            event.preventDefault();
            pairing.mutate(String(new FormData(event.currentTarget).get("code")));
          }}>
            <button type="button" className="button primary full" onClick={openMiniAppSignIn}>{tr("ui.miniAppOpenWebsite")}</button>
            <Field label={tr("ui.miniAppCodeLabel")}>
              <input name="code" required pattern="[0-9A-Fa-f]{10}" maxLength={10} autoCapitalize="characters"
                autoComplete="one-time-code" spellCheck={false} />
            </Field>
            <button type="submit" className="button secondary full" disabled={pairing.isPending}>{tr("ui.miniAppConfirmCode")}</button>
            <FormError message={pairing.error?.message} />
          </form>
        )}
        <Link className="button secondary" to="/" replace>{tr("ui.miniAppBrowse")}</Link>
      </Empty>
    </div>
  );
}
