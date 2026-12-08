import { uiMessages } from "../shared/ui-messages.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, RequestHandler, Response } from "express";
import { z } from "zod";
import {
  charterVersion,
  memberCities,
  signInProviders,
  type AuthResult,
  type MembershipInfo,
  type SignInProvider,
} from "../shared/membership.js";
import type { User } from "../shared/types.js";
import type { AuthRequest } from "./app.js";
import { now, type Store } from "./db.js";
import { HttpError } from "./errors.js";
import { isBlocked } from "./moderation.js";
import { oidcFailureReason, type MembershipConfig, type VerifiedIdentity } from "./oidc.js";
import { verifyMiniApp } from "./telegram-mini-app.js";
import { telegramAvatarUrl } from "./profile-avatar.js";

const flowCookie = "blizu_oidc";
const denialCookie = "blizu_sign_in_denial";
const flowTtl = 10 * 60 * 1000;
const oauthOnly = "oidc-login-only";
const loginEmailSuffix = "@login.blizu.invalid";
const randomToken = () => randomBytes(32).toString("base64url");
export const tokenDigest = (token: string) => createHash("sha256").update(token).digest("hex");
const denialCookies = (secure: boolean) => ({ httpOnly: true, secure, sameSite: "lax", path: "/api" } as const);

type FlowRow = {
  state: string;
  nonce: string;
  verifier: string;
  userId: string | null;
  sessionToken: string | null;
};

export function pendingCharter(store: Store, user: User, enabled: boolean) {
  const needsCharter = enabled || (!!store.get(
    "SELECT 1 FROM users WHERE id=? AND password=?",
    user.id,
    oauthOnly,
  ));
  return needsCharter && !store.get(
    "SELECT 1 FROM charter_acceptances WHERE userId=? AND version=?",
    user.id,
    charterVersion,
  );
}

export function publicAccountEmail(email: string) {
  return email.endsWith(loginEmailSuffix) ? "" : email;
}

export function accountBlockReason(store: Store, userId: string) {
  return store.get<{ reason: string }>(
    "SELECT reason FROM account_restrictions WHERE userId=?",
    userId,
  )?.reason;
}

export function recordSignInDenial(store: Store, res: Response, secure: boolean, userId: string) {
  const token = randomToken();
  store.run("DELETE FROM auth_denials WHERE expiresAt<=?", now());
  store.run("INSERT INTO auth_denials (token,userId,expiresAt) VALUES (?,?,?)",
    tokenDigest(token), userId, new Date(Date.now() + flowTtl).toISOString());
  res.cookie(denialCookie, token, { ...denialCookies(secure), maxAge: flowTtl });
}

export function clearSignInDenial(res: Response, secure: boolean) {
  res.clearCookie(denialCookie, denialCookies(secure));
}

export function readSignInDenial(store: Store, req: AuthRequest) {
  const token = req.cookies[denialCookie];
  return typeof token === "string" ? store.get<{ reason: string }>(
    `SELECT r.reason FROM auth_denials d JOIN account_restrictions r ON r.userId=d.userId
     WHERE d.token=? AND d.expiresAt>?`, tokenDigest(token), now(),
  ) : undefined;
}

export function membershipInfo(config?: MembershipConfig): MembershipInfo | undefined {
  if (!config) return;
  return {
    charterVersion,
    providers: signInProviders.filter((name) => !!config.providers[name]),
    supportEmail: config.supportEmail,
    ...(config.miniApp && { miniApp: true }),
  };
}

type ResolvedIdentity = { result: "sign-in"; userId: string } | { result: AuthResult };

function resolveIdentity(
  store: Store,
  provider: SignInProvider,
  identity: VerifiedIdentity,
  linkUserId: string | null,
): ResolvedIdentity {
  return store.transaction(() => {
    const linked = store.get<{ userId: string }>(
      "SELECT userId FROM auth_identities WHERE provider=? AND issuer=? AND subject=?",
      provider, identity.issuer, identity.subject,
    );
    const telegramAccount=provider==='telegram' && identity.telegramId
      ? store.get<{userId:string}>('SELECT userId FROM telegram_accounts WHERE telegramId=?',identity.telegramId):undefined;
    if(linked && telegramAccount && linked.userId!==telegramAccount.userId)return {result:'already-linked'};
    const existingId=linked?.userId ?? telegramAccount?.userId;
    if (linkUserId && existingId && existingId !== linkUserId) return { result: "already-linked" };
    if ((linkUserId || existingId) && !linked && store.get(
      "SELECT 1 FROM auth_identities WHERE userId=? AND provider=?", linkUserId ?? existingId!, provider,
    )) return { result: "already-linked" };
    const newAccount = !existingId && !linkUserId;
    if (newAccount && identity.email && store.get("SELECT 1 FROM users WHERE email=?", identity.email))
      return { result: "link-existing" };

    const userId = existingId ?? linkUserId ?? randomUUID();
    const telegramId = provider === "telegram" ? identity.telegramId : undefined;
    if (telegramId && store.get(
      "SELECT 1 FROM telegram_accounts WHERE (telegramId=? AND userId<>?) OR (userId=? AND telegramId<>?)",
      telegramId, userId, userId, telegramId,
    )) return { result: "already-linked" };
    if (newAccount)
      store.run(
        `INSERT INTO users (id,name,email,password,city,role,contact,createdAt)
         VALUES (?,?,?,?,?,'customer','',?)`,
        userId, identity.name, identity.email ?? `${userId}${loginEmailSuffix}`, oauthOnly, "", now(),
      );
    if (!linked)
      store.run(
        "INSERT INTO auth_identities (provider,issuer,subject,userId,createdAt) VALUES (?,?,?,?,?)",
        provider, identity.issuer, identity.subject, userId, now(),
      );
    if (provider === "telegram") {
      if (telegramId) store.run("INSERT OR IGNORE INTO telegram_accounts (telegramId,userId) VALUES (?,?)", telegramId, userId);
      if (identity.avatarUrl)
        store.run(
          `INSERT INTO user_profiles (userId,avatarUrl) VALUES (?,?)
           ON CONFLICT(userId) DO UPDATE SET avatarUrl=excluded.avatarUrl`,
          userId, identity.avatarUrl,
        );
      else
        store.run("UPDATE user_profiles SET avatarUrl='' WHERE userId=? AND avatarUrl<>''", userId);
    }
    return linkUserId ? { result: "linked" } : { result: "sign-in", userId };
  });
}

export function registerMembership(
  app: Express,
  store: Store,
  config: MembershipConfig,
  options: {
    secure: boolean;
    limiter: RequestHandler;
    requireSession: RequestHandler;
    account: (id: string) => User;
    startSession: (res: Response, id: string) => User;
  },
) {
  const cookies = { httpOnly: true, secure: options.secure, sameSite: "lax", path: "/api/auth" } as const;
  const callbackFor = (provider: SignInProvider) => new URL(`/api/auth/oauth/${provider}/callback`, config.origin);
  const activeSession = (req: AuthRequest, flow: FlowRow) =>
    !!flow.userId && req.user?.id === flow.userId &&
    typeof req.cookies.blizu_session === "string" &&
    flow.sessionToken === tokenDigest(req.cookies.blizu_session) &&
    !!store.get("SELECT 1 FROM sessions WHERE token=? AND userId=? AND expiresAt>?", flow.sessionToken, flow.userId, now()) &&
    !isBlocked(store, flow.userId);

  const miniApp = config.miniApp;
  if (miniApp) app.post("/api/auth/telegram-mini-app", options.limiter, (req: AuthRequest, res) => {
    const { initData,intent } = z.object({ initData: z.string().min(1).max(8192),intent:z.enum(['sign-in','link']).default('sign-in') }).parse(req.body);
    const verified = verifyMiniApp(initData, miniApp);
    if (!verified) throw new HttpError(401, uiMessages["ui.telegramVerificationFailed"], { code: "MINI_APP_INVALID" });
    if(intent==='link' && !req.user)throw new HttpError(401,uiMessages['ui.signInToContinue']);
    const clientCookie='blizu_mini_app_client';
    const previousClient=typeof req.cookies[clientCookie]==='string' && /^[A-Za-z0-9_-]{43}$/.test(req.cookies[clientCookie])?req.cookies[clientCookie]:undefined;
    const client=previousClient ?? randomToken();
    const user = store.transaction(() => {
      const account = store.get<{ userId: string }>("SELECT userId FROM telegram_accounts WHERE telegramId=?", verified.userId);
      if(account && isBlocked(store,account.userId))throw new HttpError(403,uiMessages['ui.accountBlockedShort'],{
        code:'ACCOUNT_BLOCKED',reason:accountBlockReason(store,account.userId)});
      if(req.user && ((account && req.user.id!==account.userId) || (!account && intent!=='link')))
        throw new HttpError(409,uiMessages['ui.differentSessionAccount'],{code:'MINI_APP_SESSION_CONFLICT'});
      if(intent==='link' && !account && store.get('SELECT 1 FROM telegram_accounts WHERE userId=?',req.user!.id))
        throw new HttpError(409,uiMessages['ui.signInMethodConflict'],{code:'MINI_APP_SESSION_CONFLICT'});
      store.run("DELETE FROM telegram_mini_app_receipts WHERE expiresAt<=?", now());
      const receipt = store.run(
        "INSERT OR IGNORE INTO telegram_mini_app_receipts (digest,expiresAt,clientDigest) VALUES (?,?,?)",
        tokenDigest(verified.signature), verified.expiresAt,tokenDigest(client),
      );
      const owner=store.get<{clientDigest:string|null}>('SELECT clientDigest FROM telegram_mini_app_receipts WHERE digest=?',tokenDigest(verified.signature));
      if (!receipt.changes && !req.user && (!previousClient || owner?.clientDigest!==tokenDigest(previousClient)))
        throw new HttpError(401, uiMessages["ui.reopenTelegramApp"], { code: "MINI_APP_REOPEN" });
      const userId=account?.userId ?? (intent==='link'?req.user!.id:randomUUID());
      if(!account){
        if(intent!=='link')store.run(`INSERT INTO users (id,name,email,password,city,role,contact,createdAt)
          VALUES (?,?,?,?,?,'customer',?,?)`,userId,[verified.user.first_name,verified.user.last_name].filter(Boolean).join(' ').trim().slice(0,80),
          `${userId}${loginEmailSuffix}`,oauthOnly,'',verified.user.username?`@${verified.user.username}`:'',now());
        store.run('INSERT INTO telegram_accounts (telegramId,userId) VALUES (?,?)',verified.userId,userId);
      }
      const avatar=telegramAvatarUrl(verified.user.photo_url);
      store.run(`INSERT INTO user_profiles (userId,telegram,avatarUrl) VALUES (?,?,?) ON CONFLICT(userId) DO UPDATE SET
        telegram=CASE WHEN user_profiles.telegram='' THEN excluded.telegram ELSE user_profiles.telegram END,
        avatarUrl=CASE WHEN excluded.avatarUrl<>'' THEN excluded.avatarUrl ELSE user_profiles.avatarUrl END`,
        userId,verified.user.username?`@${verified.user.username}`:'',avatar??'');
      return req.user ? options.account(userId) : options.startSession(res,userId);
    });
    res.cookie(clientCookie,client,{httpOnly:true,secure:options.secure,sameSite:'lax',path:'/api/auth',maxAge:300000});
    res.set("Cache-Control", "no-store").json({ user, membership: membershipInfo(config) });
  });

  app.post("/api/auth/oauth/:provider/start", options.limiter, async (req: AuthRequest, res) => {
    const name = z.enum(signInProviders).parse(req.params.provider);
    const provider = config.providers[name];
    if (!provider) throw new HttpError(404, uiMessages["ui.providerUnavailable"]);
    const { intent } = z.object({ intent: z.enum(["sign-in", "link"]) }).parse(req.body);
    if (intent === "link" && (!req.user || typeof req.cookies.blizu_session !== "string"))
      throw new HttpError(401, uiMessages["ui.signInToContinue"]);
    if (intent === "sign-in" && req.user)
      throw new HttpError(409, uiMessages["ui.pointToProfileForProvider"]);
    const token = randomToken();
    const flow = { state: randomToken(), nonce: randomToken(), verifier: randomToken(), callback: callbackFor(name) };
    const url = await provider.authorize(flow);
    store.transaction(() => {
      store.run("DELETE FROM auth_flows WHERE expiresAt<=?", now());
      store.run(
        "INSERT INTO auth_flows (token,provider,state,verifier,nonce,sessionToken,userId,expiresAt) VALUES (?,?,?,?,?,?,?,?)",
        tokenDigest(token), name, flow.state, flow.verifier, flow.nonce,
        intent === "link" ? tokenDigest(req.cookies.blizu_session) : null,
        intent === "link" ? req.user!.id : null,
        new Date(Date.now() + flowTtl).toISOString(),
      );
    });
    res.cookie(flowCookie, token, { ...cookies, maxAge: flowTtl });
    res.json({ url: url.href });
  });

  app.get("/api/auth/oauth/:provider/callback", options.limiter, async (req: AuthRequest, res) => {
    res.set("Referrer-Policy", "no-referrer");
    const name = z.enum(signInProviders).safeParse(req.params.provider);
    const token = req.cookies[flowCookie];
    const redirect = (result: AuthResult, profile = false) =>
      res.redirect(303, `${profile ? "/dashboard/profile" : "/"}?auth=${result}`);
    const reject = (reason: string, profile = false) => {
      console.warn("[auth:oauth] Callback rejected", { provider: name.success ? name.data : "unknown", reason });
      return redirect("failed", profile);
    };
    if (!name.success) return reject("unknown_provider");
    if (typeof token !== "string") return reject("missing_flow_cookie");
    if (typeof req.query.state !== "string") return reject("missing_callback_state");
    const provider = config.providers[name.data];
    if (!provider) return reject("provider_disabled");
    const flow = store.get<FlowRow>(
      `DELETE FROM auth_flows WHERE token=? AND provider=? AND state=? AND expiresAt>?
       RETURNING state,nonce,verifier,sessionToken,userId`,
      tokenDigest(token), name.data, req.query.state, now(),
    );
    if (!flow) return reject("invalid_or_expired_flow");
    res.clearCookie(flowCookie, cookies);
    if (flow.userId && !activeSession(req, flow)) return reject("link_session_changed");
    if (!flow.userId && req.user) return reject("session_already_active");
    const callback = callbackFor(name.data);
    callback.search = new URL(req.originalUrl, config.origin).search;
    let identity: VerifiedIdentity;
    try {
      identity = await provider.verify({ ...flow, callback });
    } catch (error) {
      return reject(oidcFailureReason(error), !!flow.userId);
    }
    if (flow.userId && !activeSession(req, flow)) return reject("link_session_changed");
    const resolved = resolveIdentity(store, name.data, identity, flow.userId);
    if (resolved.result !== "sign-in") return redirect(resolved.result, !!flow.userId);
    if (isBlocked(store, resolved.userId)) {
      recordSignInDenial(store, res, options.secure, resolved.userId);
      return redirect("blocked");
    }
    const user = options.startSession(res, resolved.userId);
    return user.charterPending ? redirect("charter") : res.redirect(303, "/");
  });

  app.get("/api/auth/denial", (req, res) => {
    const row = readSignInDenial(store, req);
    res.json({ reason: row?.reason });
  });

  app.get("/api/auth/identities", options.requireSession, (req: AuthRequest, res) => {
    const rows = store.all<{ provider: SignInProvider }>(
      "SELECT provider FROM auth_identities WHERE userId=? UNION SELECT 'telegram' provider FROM telegram_accounts WHERE userId=? ORDER BY provider",
      req.user!.id,req.user!.id,
    );
    res.json({ providers: rows.map(({ provider }) => provider) });
  });

  app.post("/api/auth/charter", options.requireSession, (req: AuthRequest, res) => {
    const input = z.object({
      version: z.literal(charterVersion),
      accepted: z.literal(true),
      name: z.string().trim().min(2).max(80),
      city: z.enum(memberCities),
      contact: z.string().trim().min(3).max(150),
    }).parse(req.body);
    const id = req.user!.id;
    store.transaction(() => {
      const accepted = store.run(
        "INSERT INTO charter_acceptances (userId,version,acceptedAt) VALUES (?,?,?) ON CONFLICT DO NOTHING",
        id, charterVersion, now(),
      );
      if (accepted.changes)
        store.run("UPDATE users SET name=?,city=?,contact=? WHERE id=?", input.name, input.city, input.contact, id);
    });
    res.json({ user: options.account(id), membership: membershipInfo(config) });
  });
}
