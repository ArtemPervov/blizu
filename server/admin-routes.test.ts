import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";
import { Store } from "./db.js";
import { bootstrapAdministrator, changeSystemRoles, readSystemRoles } from "./system-roles.js";

const reason = "Назначение сотрудника команды для работы с обращениями.";
function fixture() {
  const dir = mkdtempSync(join(tmpdir(),"blizu-admin-"));
  const path = join(dir,"test.sqlite");
  const f = createApp({store:new Store(path),demo:true,dataDir:dir,origin:"https://blizu.test"});
  bootstrapAdministrator(f.store,"demo-customer");
  return {...f,path,cleanup(){ f.store.close();rmSync(dir,{recursive:true,force:true}); }};
}
async function login(app: ReturnType<typeof createApp>["app"], role: string) {
  const agent = request.agent(app);
  await agent.post("/api/auth/demo").send({role}).expect(200);
  return agent;
}
const edit = (roles: string[], expectedRoles: string[] = []) => ({roles,expectedRoles,reason});

test("only system administrators can list users, inspect role history or change system roles",async()=>{
  const f=fixture();
  try {
    for (const path of ["summary","users","audit"]) await request(f.app).get(`/api/admin/${path}`).expect(401);
    await request(f.app).patch("/api/admin/users/demo-provider/roles").send(edit(["admin"])).expect(401);
    for (const role of ["provider","operator","arbiter"]) {
      const actor=await login(f.app,role);
      for (const path of ["summary","users","audit"]) await actor.get(`/api/admin/${path}`).expect(403);
      await actor.patch("/api/admin/users/demo-provider/roles").send(edit(["admin"])).expect(403);
    }
    const admin=await login(f.app,"customer");
    const users=(await admin.get("/api/admin/users").expect(200)).body;
    assert.ok(users.items.some((u:{id:string;systemRoles:string[]})=>u.id==="demo-customer" && u.systemRoles.includes("admin")));
    assert.ok(users.items.every((u:Record<string,unknown>)=>!("password" in u) && !("token" in u)));
    await admin.patch("/api/admin/users/demo-provider/roles").send({...edit(["admin"]),isOperator:true}).expect(400);
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["operator"])).expect(400);
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin","admin"])).expect(400);
    await admin.patch("/api/admin/users/demo-provider/roles").send({...edit(["admin"]),reason:"short"}).expect(400);
    await admin.patch("/api/admin/users/missing/roles").send(edit(["admin"])).expect(404);
    await admin.get("/api/admin/users?pageSize=500").expect(400);
    await admin.get("/api/admin/users?role=unknown").expect(400);
  } finally {f.cleanup();}
});

test("role grants and revocations affect existing sessions immediately and are audited once",async()=>{
  const f=fixture();
  try {
    const admin=await login(f.app,"customer");
    const member=await login(f.app,"provider");
    await member.get("/api/admin/users").expect(403);
    await member.get("/api/orders/order-demo").expect(403);
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin","arbiter"])).expect(200);
    const me=(await member.get("/api/auth/me")).body.user;
    assert.equal(me.role,"provider");
    assert.deepEqual(me.systemRoles,["admin","arbiter"]);
    await member.get("/api/admin/users").expect(200);
    await member.get("/api/orders/order-demo").expect(200);
    const duplicate=(await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin","arbiter"])).expect(200)).body;
    assert.equal(duplicate.changed,false);
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["arbiter"],["admin","arbiter"])).expect(200);
    await member.get("/api/admin/users").expect(403);
    await member.get("/api/operator/users").expect(403);
    await member.get("/api/orders/order-demo").expect(200);
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit([],["arbiter"])).expect(200);
    await member.get("/api/orders/order-demo").expect(403);
    const history=(await admin.get("/api/admin/audit?q=Сергей").expect(200)).body;
    assert.equal(history.total,3);
    assert.deepEqual(history.items[2].before,[]);
    assert.deepEqual(history.items[2].after,["admin","arbiter"]);
    assert.equal(history.items[0].reason,reason);
    assert.equal(f.store.get<{n:number}>("SELECT COUNT(*) n FROM notifications WHERE userId='demo-provider' AND text LIKE '%системные роли%'")!.n,3);
  } finally {f.cleanup();}
});

test("optimistic role updates reject stale edits and never silently restore a removed role",async()=>{
  const f=fixture();
  try {
    const admin=await login(f.app,"customer");
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["arbiter"])).expect(200);
    const stale=await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin"])).expect(409);
    assert.equal(stale.body.code,"ROLE_CONFLICT");
    assert.deepEqual(readSystemRoles(f.store,"demo-provider"),["arbiter"]);
    assert.equal(f.store.get<{n:number}>("SELECT COUNT(*) n FROM operator_audit WHERE action='user.roles'")!.n,1);
    const other=new Store(f.path);
    try {assert.deepEqual(readSystemRoles(other,"demo-provider"),["arbiter"]);}finally{other.close();}
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin"],["arbiter"])).expect(200);
    await admin.patch("/api/admin/users/demo-customer/roles").send(edit([],["admin"])).expect(200);
    assert.equal(bootstrapAdministrator(f.store,"demo-customer"),false);
    assert.deepEqual(readSystemRoles(f.store,"demo-customer"),[]);
    await admin.get("/api/admin/summary").expect(403);
  } finally {f.cleanup();}
});

test("the final available administrator is protected even when other administrators are suspended",async()=>{
  const f=fixture();
  try {
    const admin=await login(f.app,"customer");
    let rejected=await admin.patch("/api/admin/users/demo-customer/roles").send(edit([],["admin"])).expect(409);
    assert.equal(rejected.body.code,"LAST_ADMIN");
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin"])).expect(200);
    f.store.run("UPDATE users SET status='suspended' WHERE id='demo-provider'");
    rejected=await admin.patch("/api/admin/users/demo-customer/roles").send(edit([],["admin"])).expect(409);
    assert.equal(rejected.body.code,"LAST_ADMIN");
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["admin","arbiter"],["admin"])).expect(409);
    f.store.run("UPDATE users SET status='active' WHERE id='demo-provider'");
    await admin.patch("/api/admin/users/demo-customer/roles").send(edit([],["admin"])).expect(200);
    assert.equal(f.store.get<{n:number}>("SELECT COUNT(*) n FROM user_system_roles WHERE role='admin'")!.n,1);
    assert.throws(()=>changeSystemRoles(f.store,"demo-customer","demo-arbiter",[],["arbiter"],reason),/только активным администраторам/);
  } finally {f.cleanup();}
});

test("simultaneous attempts to remove each other cannot remove both administrators",async()=>{
  const f=fixture();
  try {
    const first=await login(f.app,"customer");
    const second=await login(f.app,"provider");
    await first.patch("/api/admin/users/demo-provider/roles").send(edit(["admin"])).expect(200);
    const results=await Promise.all([
      first.patch("/api/admin/users/demo-provider/roles").send(edit([],["admin"])),
      second.patch("/api/admin/users/demo-customer/roles").send(edit([],["admin"])),
    ]);
    assert.equal(results.filter(result=>result.status===200).length,1);
    assert.ok(results.some(result=>[403,409].includes(result.status)));
    assert.equal(f.store.get<{n:number}>("SELECT COUNT(*) n FROM user_system_roles WHERE role='admin'")!.n,1);
  } finally {f.cleanup();}
});

test("admin search finds Telegram accounts without exposing internal login email addresses",async()=>{
  const f=fixture();
  try {
    f.store.run("UPDATE users SET email='tg-login@login.blizu.invalid' WHERE id='demo-provider'");
    f.store.run("INSERT INTO telegram_accounts (telegramId,userId) VALUES ('987654321','demo-provider')");
    const admin=await login(f.app,"customer");
    const users=(await admin.get("/api/admin/users?q=987654321").expect(200)).body;
    assert.equal(users.total,1);
    assert.equal(users.items[0].id,"demo-provider");
    assert.equal(users.items[0].email,"");
    assert.equal(users.items[0].telegramId,"987654321");
    assert.equal((await admin.get("/api/admin/users?q=' OR 1=1 --")).body.total,0);
    await admin.patch("/api/admin/users/demo-provider/roles").send(edit(["arbiter"])).expect(200);
    const arbiters=(await admin.get("/api/admin/users?role=arbiter")).body;
    assert.ok(arbiters.items.every((u:{systemRoles:string[]})=>u.systemRoles.includes("arbiter")));
  } finally {f.cleanup();}
});

test("an administrator cannot decide a dispute in their own deal",async()=>{
  const f=fixture();
  try {
    const admin=await login(f.app,"customer");
    const stamp=new Date().toISOString();
    f.store.run(`INSERT INTO incidents (id,orderId,description,previousStatus,createdAt)
      VALUES ('self-case','order-demo','A dispute requiring independent review','in_transit',?)`,stamp);
    await admin.post("/api/incidents/self-case/resolve").send({decision:"rejected",resolution:reason,refundAmount:0,guilty:"none"}).expect(403);
    assert.equal(f.store.get<{status:string}>("SELECT status FROM incidents WHERE id='self-case'")!.status,"open");
  } finally {f.cleanup();}
});
