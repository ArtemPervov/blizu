import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, LockKeyhole, Send, ShieldCheck } from "lucide-react";
import { memberCities, type AuthResult, type SignInProvider } from "../../shared/membership";
import { api, ApiError, json, useAuth, useI18n, useUiText } from "../lib";
import { cityName } from "../market-copy";
import { Field, FormError, Modal } from "./ui";
import { UserAvatar } from "./UserAvatar";
import type {User} from '../../shared/types';
import { isTelegramMiniApp, loadTelegramWebApp } from "../telegram-runtime";

const providerName: Record<SignInProvider, string> = { telegram: "Telegram", google: "Google" };

function useProviderRedirect(intent: "sign-in" | "link",onSuccess?:(user:User)=>void) {
  const {miniAppLogin,membership}=useAuth();
  const tr=useUiText();
  const { mutate, isPending, error } = useMutation({
    mutationFn: async (provider: SignInProvider) => {
      if(provider==='telegram' && isTelegramMiniApp()){
        if(!membership?.miniApp)throw new Error(tr('ui.miniAppDisabled'));
        const telegram=await loadTelegramWebApp();telegram?.ready();telegram?.expand();
        if(!telegram?.initData)throw new ApiError(tr('ui.reopenTelegramApp'),'MINI_APP_REOPEN');
        return miniAppLogin(telegram.initData,intent);
      }
      const { url } = await api<{ url: string }>(`/auth/oauth/${provider}/start`, {
        method: "POST",
        body: json({ intent }),
      });
      window.location.assign(url);
      return undefined;
    },
    onSuccess:account=>{if(account)onSuccess?.(account);},
  });
  return {
    isPending,
    error,
    start(provider: SignInProvider) {
      mutate(provider);
    },
  };
}

export function ProviderSignIn({ providers, disabled, intent = "sign-in",onSuccess }: {
  providers: SignInProvider[];
  disabled: boolean;
  intent?: "sign-in" | "link";
  onSuccess?:(user:User)=>void;
}) {
  const tr = useUiText();
  const redirect = useProviderRedirect(intent,onSuccess);
  return (
    <div className="membership-providers">
      {providers.map((provider, index) => (
        <button key={provider} type="button" className={`button ${index === 0 ? "primary" : "secondary"} full`} disabled={disabled || redirect.isPending}
          onClick={() => redirect.start(provider)}>
          {provider === "telegram" && <Send size={17} aria-hidden="true" />}
          {provider==='telegram' && isTelegramMiniApp() && intent==='sign-in' ? tr('ui.continueWithTelegram') : tr(intent === "link" ? "ui.connectSignInProvider" : "ui.signInWithProvider", providerName[provider])}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      ))}
      <FormError message={redirect.error?.message} />
    </div>
  );
}

export function MiniAppSignInModal({ external, onClose,onSuccess }: { external: boolean; onClose: () => void;onSuccess:()=>void }) {
  const tr = useUiText();
  const { user, pendingUser, membership } = useAuth();
  const canLink = !!membership?.providers.includes("telegram");
  const loggedIn = !!(user || pendingUser);
  return (
    <Modal title={tr("ui.miniAppTitle")} className="membership-modal" onClose={onClose}>
      <p className="modal-description">{tr(external
        ? (canLink ? "ui.miniAppConfirmOnWebsite" : "ui.miniAppDisabled")
        : (membership?.miniApp ? "ui.miniAppDirectSignIn" : "ui.miniAppDisabled"))}</p>
      {external
        ? canLink && <ProviderSignIn providers={["telegram"]} disabled={false} intent={loggedIn ? "link" : "sign-in"} />
        : membership?.miniApp && <ProviderSignIn providers={["telegram"]} disabled={false} onSuccess={account=>{if(!account.charterPending)onSuccess();}}/>}
    </Modal>
  );
}

export function CharterModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const tr = useUiText();
  const { language } = useI18n();
  const auth = useAuth();
  const [accepted, setAccepted] = useState(false);
  const save = useMutation({
    mutationFn: (form: FormData) => auth.acceptCharter({
      name: String(form.get("name")),
      city: String(form.get("city")),
      contact: String(form.get("contact")),
      accepted,
      version: auth.membership!.charterVersion,
    }),
    onSuccess,
  });
  const signOut = useMutation({ mutationFn: auth.logout, onSuccess: onClose });
  const user = auth.pendingUser;
  if (!user || !auth.membership) return null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }
  return (
    <Modal title={tr("ui.memberCharter")} className="membership-modal" onClose={onClose}>
      {user.avatarUrl && (
        <div className="membership-identity">
          <UserAvatar user={user} />
          {user.name && <strong>{user.name}</strong>}
        </div>
      )}
      <p className="modal-description">{tr("ui.charterBeforeParticipating")}</p>
      <ul className="membership-rules">
        <li>{tr("ui.charterDescribeHonestly")}</li>
        <li>{tr("ui.charterHonorAgreements")}</li>
        <li>{tr("ui.charterRespectPrivacy")}</li>
      </ul>
      <form className="form-stack" onSubmit={submit}>
        <Field label={tr("ui.whatShouldWeCallYou")}>
          <input name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={user.name} />
        </Field>
        <Field label={tr("ui.yourCity")}>
          <select name="city" required defaultValue={memberCities.some((city) => city === user.city) ? user.city : ""}>
            <option value="" disabled>{tr("ui.chooseMemberCity")}</option>
            {memberCities.map((city) => <option key={city} value={city}>{cityName(city, language)}</option>)}
          </select>
        </Field>
        <Field label={tr("ui.contactDetails")} hint={tr("ui.sharedWithTheOtherPartyAfterAn")}>
          <input name="contact" required minLength={3} maxLength={150} defaultValue={user.contact}
            placeholder={tr("ui.phoneOrTelegram")} />
        </Field>
        <label className="membership-consent">
          <input type="checkbox" required checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
          {tr("ui.acceptMemberCharter")}
        </label>
        <FormError message={save.error?.message ?? signOut.error?.message} />
        <button className="button primary full" disabled={!accepted || save.isPending || signOut.isPending}>
          {tr("ui.completeMembership")} <ShieldCheck size={17} aria-hidden="true" />
        </button>
        <button type="button" className="button secondary full" disabled={save.isPending || signOut.isPending}
          onClick={() => signOut.mutate()}>{tr("ui.signOut")}</button>
      </form>
    </Modal>
  );
}

export function AuthOutcomeModal({
  result,
  onClose,
  reason,
}: {
  result: Extract<AuthResult, "blocked" | "failed" | "already-linked" | "linked">;
  onClose: () => void;
  reason?: string;
}) {
  const tr = useUiText();
  const { membership } = useAuth();
  const denial = useQuery({
    queryKey: ["auth-denial"],
    queryFn: () => api<{ reason?: string }>("/auth/denial"),
    enabled: result === "blocked" && reason === undefined,
    retry: false,
  });
  const descriptions = {
    blocked: "ui.blockedMembership",
    failed: "ui.providerSignInFailed",
    linked: "ui.signInMethodConnected",
    "already-linked": "ui.signInMethodConflict",
  };
  const blockReason = reason ?? denial.data?.reason;
  return (
    <Modal title={tr(result === "blocked" ? "ui.accessDenied" : "ui.signInStatus")} className="membership-modal" onClose={onClose}>
      <p className="modal-description">{tr(descriptions[result])}</p>
      {result === "blocked" && blockReason && <p className="membership-reason">{blockReason}</p>}
      {result === "blocked" && membership?.supportEmail && (
        <a className="button primary full" href={`mailto:${membership.supportEmail}`}>{tr("ui.contactArbitrator")}</a>
      )}
      <button type="button" className="button secondary full" onClick={onClose}>{tr("ui.close")}</button>
    </Modal>
  );
}

export function ConnectedSignIns() {
  const tr = useUiText();
  const { user, membership } = useAuth();
  const redirect = useProviderRedirect("link");
  const linked = useQuery({
    queryKey: ["auth-identities", user?.id],
    queryFn: () => api<{ providers: SignInProvider[] }>("/auth/identities"),
    enabled: !!user && !!membership?.providers.length,
  });
  if (!membership?.providers.length) return null;
  return (
    <section className="profile-panel glass-panel" aria-label={tr("ui.connectedSignInMethods")}>
      <h2><LockKeyhole size={19} aria-hidden="true" /> {tr("ui.connectedSignInMethods")}</h2>
      <div className="membership-providers">
        {linked.data && membership.providers.map((provider) => linked.data.providers.includes(provider)
          ? <p key={provider}>{tr("ui.providerConnected", providerName[provider])}</p>
          : <button key={provider} type="button" className="button secondary" disabled={redirect.isPending}
              onClick={() => redirect.start(provider)}>{tr("ui.connectSignInProvider", providerName[provider])}</button>)}
        <FormError message={linked.error?.message ?? redirect.error?.message} />
      </div>
    </section>
  );
}
