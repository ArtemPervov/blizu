import * as oidc from "openid-client";
import { z } from "zod";
import { signInProviders, type SignInProvider } from "../shared/membership.js";
import { telegramAvatarUrl } from "./profile-avatar.js";
import { telegramUserId, type TelegramMiniAppConfig } from "./telegram-mini-app.js";

export type AuthorizationFlow = {
  state: string;
  nonce: string;
  verifier: string;
  callback: URL;
};
export type VerifiedIdentity = {
  issuer: string;
  subject: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  telegramId?: string;
};
export interface OidcProvider {
  authorize(flow: AuthorizationFlow): Promise<URL>;
  verify(flow: AuthorizationFlow): Promise<VerifiedIdentity>;
}
export type MembershipConfig = {
  origin: string;
  providers: Partial<Record<SignInProvider, OidcProvider>>;
  supportEmail?: string;
  miniApp?: TelegramMiniAppConfig;
};

const authorities = {
  telegram: {
    issuer: "https://oauth.telegram.org",
    authorization_endpoint: "https://oauth.telegram.org/auth",
    token_endpoint: "https://oauth.telegram.org/token",
    jwks_uri: "https://oauth.telegram.org/.well-known/jwks.json",
  },
  google: {
    issuer: "https://accounts.google.com",
    authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    token_endpoint: "https://oauth2.googleapis.com/token",
    jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
  },
};

export function oidcFailureReason(error: unknown): string {
  if (error instanceof oidc.ResponseBodyError)
    return ["invalid_client", "invalid_grant", "invalid_request", "unauthorized_client"].includes(error.error)
      ? error.error
      : "token_endpoint_rejected";
  if (error instanceof oidc.AuthorizationResponseError) return "provider_authorization_rejected";
  if (error instanceof TypeError && error.message === "fetch failed") return "provider_connection_failed";
  if (error instanceof oidc.ClientError) {
    const details = error.cause instanceof Error ? error.cause.cause : null;
    if (details && typeof details === "object" && "claim" in details && details.claim === "nonce")
      return "id_token_nonce_invalid";
    if (error.code && /^OAUTH_[A-Z_]{1,60}$/.test(error.code)) return error.code;
  }
  return "provider_verification_failed";
}

export function createOidcProvider(
  provider: SignInProvider,
  id: string,
  secret: string,
  transport?: oidc.CustomFetch,
): OidcProvider {
  const telegramAuth: oidc.ClientAuth = (_server, client, body, headers) => {
    // Telegram's token exchange includes client_id in the form as well as HTTP Basic.
    body.set("client_id", client.client_id);
    headers.set("authorization", `Basic ${Buffer.from(`${client.client_id}:${secret}`).toString("base64")}`);
  };
  const config = new oidc.Configuration(
    authorities[provider],
    id,
    { id_token_signed_response_alg: "RS256" },
    provider === "telegram" ? telegramAuth : oidc.ClientSecretPost(secret),
  );
  config.timeout = 12;
  if (transport) config[oidc.customFetch] = transport;
  oidc.enableNonRepudiationChecks(config);
  return {
    async authorize({ state, nonce, verifier, callback }) {
      return oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback.href,
        scope: provider === "google" ? "openid profile email" : "openid profile",
        state,
        nonce,
        code_challenge_method: "S256",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      });
    },
    async verify({ state, nonce, verifier, callback }) {
      const tokens = await oidc.authorizationCodeGrant(config, callback, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims?.sub || claims.sub.length > 255) throw new Error("Missing OIDC subject");
      const email = z.email().max(254).safeParse(claims.email);
      return {
        issuer: claims.iss,
        subject: claims.sub,
        name: typeof claims.name === "string" ? claims.name.trim().slice(0, 80) : "",
        email: claims.email_verified === true && email.success ? email.data.toLowerCase() : undefined,
        avatarUrl: provider === "telegram" ? telegramAvatarUrl(claims.picture) : undefined,
        telegramId: provider === "telegram" ? telegramUserId(claims.id) : undefined,
      };
    },
  };
}

export function membershipConfig(env: NodeJS.ProcessEnv): MembershipConfig | undefined {
  if (env.MEMBER_AUTH_ENABLED !== "true") return;
  const origin = new URL(env.APP_ORIGIN ?? "http://127.0.0.1:5173");
  if (origin.href !== `${origin.origin}/` || !["http:", "https:"].includes(origin.protocol))
    throw new Error("APP_ORIGIN must be the Blizu origin for member authentication.");
  const providers: MembershipConfig["providers"] = {};
  for (const name of signInProviders) {
    const id = env[`${name.toUpperCase()}_OAUTH_CLIENT_ID`]?.trim();
    const secret = env[`${name.toUpperCase()}_OAUTH_CLIENT_SECRET`]?.trim();
    if (!id && !secret) continue;
    if (!id || !secret) throw new Error(`Configure both OAuth credentials for ${name}.`);
    providers[name] = createOidcProvider(name, id, secret);
  }
  const supportEmail = env.AUTH_SUPPORT_EMAIL?.trim();
  const botId = (env.TELEGRAM_MINI_APP_BOT_ID?.trim() || env.TELEGRAM_OAUTH_CLIENT_ID?.trim()) ?? "";
  const miniApp = env.TELEGRAM_MINI_APP_ENABLED === "true"
    ? { botId: z.string().regex(/^[1-9]\d{0,15}$/, "Set the numeric Telegram Mini App bot ID.").parse(botId) }
    : undefined;
  return { origin: origin.origin, providers, miniApp, supportEmail: supportEmail ? z.email().parse(supportEmail) : undefined };
}
