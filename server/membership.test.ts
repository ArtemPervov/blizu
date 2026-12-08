import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";
import sharp from "sharp";
import { charterVersion } from "../shared/membership.js";
import { createApp } from "./app.js";
import { now, Store } from "./db.js";
import { createOidcProvider, oidcFailureReason, type OidcProvider } from "./oidc.js";
import type { TelegramMiniAppConfig } from "./telegram-mini-app.js";

const origin = "https://blizu.test";
const telegramPhoto = "https://cdn4.telesco.pe/file/avatar.jpg";
const charter = {
  version: charterVersion,
  accepted: true,
  name: "Новый участник",
  city: "Будва",
  contact: "@member_test",
};

function fixture(t: { after: (callback: () => void) => void }, miniApp?: TelegramMiniAppConfig) {
  const dir = mkdtempSync(join(tmpdir(), "blizu-membership-"));
  const store = new Store(":memory:");
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  let avatarUrl: string | undefined = telegramPhoto;
  const provider: OidcProvider = {
    async authorize(flow) {
      const url = new URL("https://oidc.test/authorize");
      url.searchParams.set("state", flow.state);
      return url;
    },
    async verify(flow) {
      assert.equal(flow.callback.searchParams.get("state"), flow.state);
      const code = flow.callback.searchParams.get("code");
      if (!code) throw new Error("Missing code");
      return {
        issuer: "https://oidc.test",
        subject: code === "mini-app-member-legacy" ? "mini-app-member" : code,
        name: "Тестовый участник",
        telegramId: code === "mini-app-member" ? "123456789" : undefined,
        avatarUrl,
        email: code === "existing"
          ? store.get<{ email: string }>("SELECT email FROM users WHERE id='demo-customer'")!.email
          : undefined,
      };
    },
  };
  const { app } = createApp({
    store, demo: true, dataDir: dir, origin,
    membership: { origin, miniApp, providers: { telegram: provider, google: provider } },
  });
  return { app, store, changeAvatar(url?: string) { avatarUrl = url; } };
}

async function begin(
  agent: ReturnType<typeof request.agent>,
  provider = "telegram",
  intent = "sign-in",
) {
  const start = await agent.post(`/api/auth/oauth/${provider}/start`).send({ intent }).expect(200);
  return new URL(start.body.url).searchParams.get("state")!;
}

const callback = (provider: string, state: string, code: string) =>
  `/api/auth/oauth/${provider}/callback?${new URLSearchParams({ state, code })}`;

function signedMiniAppLaunch(privateKey: KeyObject,
  { secondsAgo = 0, queryId = "target",user={id:123456789,first_name:'Test'} as Record<string,unknown> } = {},
) {
  const form = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000) - secondsAgo),
    user: JSON.stringify(user), query_id: queryId });
  form.sort();
  const body = [...form].map(([key, value]) => `${key}=${value}`).join("\n");
  form.set("signature", sign(null, Buffer.from(`12345:WebAppData\n${body}`), privateKey).toString("base64url"));
  form.set("hash", "ignored-legacy-field");
  return form.toString();
}

test("Telegram Mini App verifies launch data and resumes the same Blizu account", async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const { app } = fixture(t, { botId: "12345", verificationKey: publicKey });
  const endpoint = "/api/auth/telegram-mini-app";
  const initData = signedMiniAppLaunch(privateKey);
  const web = request.agent(app);
  const state = await begin(web);
  await web.get(callback("telegram", state, "mini-app-member-legacy")).expect(303).expect("Location", "/?auth=charter");
  const webUser = (await web.post("/api/auth/charter").send(charter).expect(200)).body.user;
  const linkState = await begin(web, "telegram", "link");
  await web.get(callback("telegram", linkState, "mini-app-member"))
    .expect(303).expect("Location", "/dashboard/profile?auth=linked");
  const mini = request.agent(app);
  const signedIn = await mini.post(endpoint).send({ initData }).expect(200);
  assert.equal(signedIn.body.user.id, webUser.id);
  assert.equal(signedIn.body.user.charterPending, undefined);
  assert.equal((await mini.get("/api/auth/me").expect(200)).body.user.id, webUser.id);
  const nextLaunch = signedMiniAppLaunch(privateKey, { queryId: "reopened" });
  const reopened = await request(app).post(endpoint).send({ initData: nextLaunch }).expect(200);
  assert.equal(reopened.body.user.id, webUser.id);
  await mini.post(endpoint).send({ initData }).expect(200);
  await request(app).post(endpoint).send({ initData }).expect(401);
  await request(app).post(endpoint).send({ initData: signedMiniAppLaunch(privateKey, { secondsAgo: 310 }) }).expect(401);
  await request(app).post(endpoint).send({ initData: initData.replace("Test", "Changed") }).expect(401);
});

test('a new Mini App member registers inside Telegram, accepts the charter and later uses the same account on the website',async(t)=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const {app,store}=fixture(t,{botId:'12345',verificationKey:publicKey});
  const member=request.agent(app),endpoint='/api/auth/telegram-mini-app';
  const before=store.get<{n:number}>('SELECT COUNT(*) n FROM users')!.n;
  const initData=signedMiniAppLaunch(privateKey,{user:{id:123456789,first_name:'Mini',last_name:'Member',username:'mini_member',photo_url:telegramPhoto}});
  const first=(await member.post(endpoint).send({initData}).expect(200)).body.user;
  assert.equal(first.name,'Mini Member');assert.equal(first.contact,'@mini_member');assert.equal(first.status,'pending_charter');assert.equal(first.charterPending,true);
  assert.deepEqual(first.systemRoles,[]);assert.match(first.avatarUrl,/^\/api\/profile\/avatar/);
  assert.equal(store.get<{n:number}>('SELECT COUNT(*) n FROM users')!.n,before+1);
  await member.post('/api/requests').send({}).expect(403);
  await member.post('/api/auth/charter').send({...charter,name:'My chosen name'}).expect(200);
  await member.post('/api/auth/logout').expect(200);
  const again=(await member.post(endpoint).send({initData}).expect(200)).body.user;
  assert.equal(again.id,first.id);assert.equal(again.name,'My chosen name');assert.equal(again.charterPending,undefined);
  await request(app).post(endpoint).send({initData}).expect(401);
  const reopened=(await request(app).post(endpoint).send({initData:signedMiniAppLaunch(privateKey,{queryId:'reopened'})}).expect(200)).body.user;
  assert.equal(reopened.id,first.id);
  assert.deepEqual((await member.get('/api/auth/identities')).body.providers,['telegram']);
  store.run("INSERT INTO user_system_roles (userId,role) VALUES (?,'admin')",first.id);
  const web=request.agent(app),state=await begin(web);
  await web.get(callback('telegram',state,'mini-app-member')).expect(303).expect('Location','/');
  const webUser=(await web.get('/api/auth/me')).body.user;
  assert.equal(webUser.id,first.id);assert.ok(webUser.systemRoles.includes('admin'));
  assert.equal(store.get<{n:number}>('SELECT COUNT(*) n FROM users')!.n,before+1);
});

test('Mini App registration rejects invalid proofs, blocks account switching and requires an explicit link intent',async(t)=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const {app,store}=fixture(t,{botId:'12345',verificationKey:publicKey});
  const endpoint='/api/auth/telegram-mini-app',member=request.agent(app);
  const initData=signedMiniAppLaunch(privateKey);
  for(const payload of [initData.replace('Test','Changed'),signedMiniAppLaunch(privateKey,{secondsAgo:310}),signedMiniAppLaunch(privateKey,{secondsAgo:-60}),initData+'&auth_date=1'])
    await request(app).post(endpoint).send({initData:payload}).expect(401);
  const before=store.get<{n:number}>('SELECT COUNT(*) n FROM users')!.n;
  assert.equal(store.get("SELECT 1 FROM telegram_accounts WHERE telegramId='123456789'"),undefined);
  await member.post('/api/auth/demo').send({role:'customer'}).expect(200);
  await member.post('/api/auth/charter').send(charter).expect(200);
  await member.post(endpoint).send({initData}).expect(409);
  const linked=(await member.post(endpoint).send({initData,intent:'link'}).expect(200)).body.user;
  assert.equal(linked.id,'demo-customer');assert.equal(store.get<{n:number}>('SELECT COUNT(*) n FROM users')!.n,before);
  const other=request.agent(app);await other.post('/api/auth/demo').send({role:'provider'}).expect(200);
  await other.post(endpoint).send({initData:signedMiniAppLaunch(privateKey,{queryId:'different-session'})}).expect(409);
  await other.post(endpoint).send({initData:signedMiniAppLaunch(privateKey,{queryId:'different-link'}),intent:'link'}).expect(409);
  store.run("UPDATE users SET status='blocked' WHERE id='demo-customer'");
  await request(app).post(endpoint).send({initData:signedMiniAppLaunch(privateKey,{queryId:'blocked'})}).expect(403);
});

test("the Telegram OIDC adapter sends the documented token request and verifies the returned identity", async () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const otherSigner = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const claims = {
    iss: "https://oauth.telegram.org",
    sub: "member-telegram-sub",
    id: 123456789 as number | string,
    aud: "12345",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 60,
    nonce: "state-nonce",
    picture: telegramPhoto,
  };
  const flow = {
    state: "browser-state",
    nonce: "state-nonce",
    verifier: "a".repeat(43),
    callback: new URL(`${origin}/api/auth/oauth/telegram/callback?state=browser-state&code=sample`),
  };
  let signer = keys.privateKey;
  let tokenRejected = false;
  const secret = "test-secret+example";
  const adapter = createOidcProvider("telegram", "12345", secret, async (input, init) => {
    if (String(input).endsWith("/jwks.json"))
      return Response.json({ keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "key", alg: "RS256" }] });
    assert.equal(String(input), "https://oauth.telegram.org/token");
    const form = new URLSearchParams(String(init?.body));
    assert.equal(form.get("client_id"), "12345");
    assert.equal(form.get("grant_type"), "authorization_code");
    assert.equal(form.get("code"), "sample");
    assert.equal(new Headers(init?.headers).get("authorization"), `Basic ${Buffer.from(`12345:${secret}`).toString("base64")}`);
    assert.equal(form.get("code_verifier"), flow.verifier);
    assert.equal(form.get("redirect_uri"), `${origin}/api/auth/oauth/telegram/callback`);
    if (tokenRejected)
      return Response.json({ error: "invalid_client", error_description: secret }, { status: 400 });
    const head = Buffer.from(JSON.stringify({ alg: "RS256", kid: "key" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const signature = sign("RSA-SHA256", Buffer.from(`${head}.${body}`), signer).toString("base64url");
    return Response.json({ access_token: "unused", token_type: "Bearer", id_token: `${head}.${body}.${signature}` });
  });
  const url = await adapter.authorize({ ...flow, callback: new URL(flow.callback.pathname, origin) });
  assert.equal(url.searchParams.get("nonce"), flow.nonce);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.notEqual(url.searchParams.get("code_challenge"), flow.verifier);
  const identity = await adapter.verify(flow);
  assert.equal(identity.subject, claims.sub);
  assert.equal(identity.avatarUrl, telegramPhoto);
  assert.equal(identity.telegramId, "123456789");
  claims.id = "123456789";
  assert.equal((await adapter.verify(flow)).telegramId, "123456789");
  claims.picture = "https://cdn4.telesco.pe.example.com/file/avatar.jpg";
  assert.equal((await adapter.verify(flow)).avatarUrl, undefined);
  await assert.rejects(() => adapter.verify({ ...flow, nonce: "different" }),
    (error) => oidcFailureReason(error) === "id_token_nonce_invalid");
  tokenRejected = true;
  await assert.rejects(() => adapter.verify(flow), (error) => oidcFailureReason(error) === "invalid_client");
  tokenRejected = false;
  signer = otherSigner.privateKey;
  await assert.rejects(() => adapter.verify(flow));
});

test("member authentication keeps guests read-only until consent, and denies blocked accounts", async (t) => {
  const { app, store, changeAvatar } = fixture(t);
  const visitor = request.agent(app);
  const listing = store.get<{ id: string }>("SELECT id FROM listings LIMIT 1")!;
  store.run("INSERT INTO listing_contacts(listingId,telegram) VALUES (?,?)", listing.id, "provider_sample");
  const listingPath = `/api/listings/${listing.id}`;
  const state = await begin(visitor);
  await request(app).get(callback("telegram", state, "first-member")).expect(303).expect("Location", "/?auth=failed");
  await visitor.get(callback("telegram", "wrong", "first-member")).expect(303).expect("Location", "/?auth=failed");
  await visitor.get(callback("telegram", state, "first-member")).expect(303).expect("Location", "/?auth=charter");
  const pending = (await visitor.get("/api/auth/me").expect(200)).body.user;
  assert.equal(pending.charterPending, true);
  assert.equal(pending.email, "");
  assert.match(pending.avatarUrl, /^\/api\/profile\/avatar\?v=[\w-]+$/);
  const image = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#427275" } }).png().toBuffer();
  const download = t.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, telegramPhoto);
    return new Response(image, { headers: { "content-type": "image/png" } });
  });
  await request(app).get(pending.avatarUrl).expect(401);
  await visitor.get("/api/profile/avatar?v=other").expect(404);
  await visitor.get(pending.avatarUrl).expect(200).expect("Content-Type", /image\/webp/);
  await visitor.get(pending.avatarUrl).expect(200);
  assert.equal(download.mock.calls.length, 1);
  const view = (await visitor.get(listingPath).expect(200)).body.item;
  assert.equal(view.publicContact, undefined);
  assert.equal(view.contactsRequireCharter, true);
  const rejected = await visitor.post("/api/requests").send({}).expect(403);
  assert.equal(rejected.body.code, "CHARTER_REQUIRED");
  await visitor.post("/api/auth/charter").send({ ...charter, accepted: false }).expect(400);
  const registration = await visitor.post("/api/auth/charter").send(charter).expect(200);
  assert.equal(registration.body.user.id, pending.id);
  assert.equal(registration.body.user.charterPending, undefined);
  assert.equal(registration.body.user.avatarUrl, pending.avatarUrl);
  assert.equal((await visitor.get(listingPath).expect(200)).body.item.publicContact, undefined);
  assert.equal((await visitor.get(listingPath).expect(200)).body.item.contactsRequireBooking, true);
  await visitor.post("/api/auth/charter").send({ ...charter, name: "Другой текст" }).expect(200);
  assert.equal(store.get<{ name: string }>("SELECT name FROM users WHERE id=?", pending.id)!.name, charter.name);
  assert.ok(store.get("SELECT acceptedAt FROM charter_acceptances WHERE userId=? AND version=?", pending.id, charterVersion));
  await visitor.post("/api/auth/logout").expect(200);
  await visitor.get(callback("telegram", state, "first-member")).expect(303).expect("Location", "/?auth=failed");
  const refreshedPhoto = "https://cdn2.telesco.pe/file/updated.jpg";
  changeAvatar(refreshedPhoto);
  const repeat = await begin(visitor);
  await visitor.get(callback("telegram", repeat, "first-member")).expect(303).expect("Location", "/");
  const returning = (await visitor.get("/api/auth/me").expect(200)).body.user;
  assert.equal(returning.id, pending.id);
  assert.match(returning.avatarUrl, /^\/api\/profile\/avatar\?v=[\w-]+$/);
  assert.notEqual(returning.avatarUrl, pending.avatarUrl);
  await visitor.get(pending.avatarUrl).expect(404);
  download.mock.mockImplementation(async (input: string) => {
    assert.equal(input, refreshedPhoto);
    return new Response(null, { status: 302, headers: { location: "https://example.test/untrusted.jpg" } });
  });
  await visitor.get(returning.avatarUrl).expect(404);
  assert.equal(download.mock.calls.length, 2);
  store.run("INSERT INTO account_restrictions VALUES (?,?,?,?)", pending.id, "demo-arbiter", "Причина блокировки", now());
  const blocked = await begin(visitor);
  await visitor.get(callback("telegram", blocked, "first-member")).expect(303).expect("Location", "/?auth=blocked");
  assert.equal((await visitor.get("/api/auth/me").expect(200)).body.user, null);
  assert.equal((await visitor.get("/api/auth/denial").expect(200)).body.reason, "Причина блокировки");
  assert.equal((await request(app).get("/api/auth/denial").expect(200)).body.reason, undefined);
  const denied = await visitor.post("/api/requests").send({}).expect(403);
  assert.equal(denied.body.code, "ACCOUNT_BLOCKED");
  assert.equal(denied.body.reason, "Причина блокировки");
  await visitor.post("/api/auth/logout").expect(200);
  await visitor.post("/api/requests").send({}).expect(401);
});

test("provider identities are linked only from the same signed-in account", async (t) => {
  const { app, store } = fixture(t);
  const customer = request.agent(app);
  const provider = request.agent(app);
  await customer.get(callback("google", await begin(customer, "google"), "existing"))
    .expect(303).expect("Location", "/?auth=link-existing");
  await customer.post("/api/auth/demo").send({ role: "customer" }).expect(200);
  const invalidated = await begin(customer, "google", "link");
  await customer.post("/api/auth/logout").expect(200);
  await customer.post("/api/auth/demo").send({ role: "customer" }).expect(200);
  await customer.get(callback("google", invalidated, "existing")).expect(303).expect("Location", "/?auth=failed");
  const state = await begin(customer, "google", "link");
  await customer.get(callback("google", state, "existing"))
    .expect(303).expect("Location", "/dashboard/profile?auth=linked");
  await customer.get("/api/auth/identities").expect(200, { providers: ["google"] });
  await provider.post("/api/auth/demo").send({ role: "provider" }).expect(200);
  await provider.get(callback("google", await begin(provider, "google", "link"), "existing"))
    .expect(303).expect("Location", "/dashboard/profile?auth=already-linked");
  assert.equal(store.get<{ userId: string }>("SELECT userId FROM auth_identities WHERE subject='existing'")!.userId, "demo-customer");
  await customer.post("/api/auth/logout").expect(200);
  await customer.get(callback("google", await begin(customer, "google"), "existing"))
    .expect(303).expect("Location", "/?auth=charter");
  assert.equal((await customer.get("/api/auth/me").expect(200)).body.user.id, "demo-customer");
});
