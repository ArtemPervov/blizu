import { Router, type Express, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { systemRoles, type AdminUser } from "../shared/admin.js";
import { hasSystemRole } from "../shared/types.js";
import { uiMessages } from "../shared/ui-messages.js";
import type { AuthRequest } from "./app.js";
import { Store } from "./db.js";
import { HttpError } from "./errors.js";
import { publicAccountEmail } from "./membership.js";
import { operatorAccessSql } from "./moderation.js";
import { changeSystemRoles } from "./system-roles.js";

const page = z.object({
  q: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
const roles = z.array(z.enum(systemRoles)).max(2).refine(values => new Set(values).size === values.length);

export function registerAdminRoutes(app: Express, store: Store, requireUser: RequestHandler) {
  const router = Router();
  app.use("/api/admin", requireUser, (req: AuthRequest, _res, next) =>
    hasSystemRole(req.user, "admin") && req.user?.status === "active"
      ? next() : next(new HttpError(403, uiMessages["ui.adminOnly"], { code: "ADMIN_ONLY" })), router);
  const count = (sql: string, params: (string | number)[] = []) => store.get<{n:number}>(sql, ...params)!.n;
  router.get("/summary", (_req, res) => res.json({
    users: count("SELECT COUNT(*) n FROM users"),
    admins: count("SELECT COUNT(*) n FROM user_system_roles WHERE role='admin'"),
    arbiters: count("SELECT COUNT(*) n FROM user_system_roles WHERE role='arbiter'"),
    availableAdmins: count(`SELECT COUNT(*) n FROM user_system_roles s JOIN users u ON u.id=s.userId
      WHERE s.role='admin' AND u.status IN ('active','pending_charter')`),
  }));
  router.get("/users", (req, res) => {
    const input = page.extend({ role: z.enum(["all","admin","arbiter","member"]).default("all") }).parse(req.query);
    const clauses = ["u.id NOT GLOB 'source-*'", "u.password<>'external-source-no-login'"];
    const params: (string | number)[] = [];
    if (input.q) {
      clauses.push(`instr(casefold(u.name || ' ' || u.email || ' ' || u.id || ' ' || u.city || ' ' ||
        COALESCE(p.telegram,'') || ' ' || COALESCE(CAST(t.telegramId AS TEXT),'')),?)>0`);
      params.push(input.q.toLocaleLowerCase("ru"));
    }
    if (input.role === "member") clauses.push("NOT EXISTS(SELECT 1 FROM user_system_roles s WHERE s.userId=u.id)");
    else if (input.role !== "all") { clauses.push("EXISTS(SELECT 1 FROM user_system_roles s WHERE s.userId=u.id AND s.role=?)"); params.push(input.role); }
    const from = ` FROM users u LEFT JOIN user_profiles p ON p.userId=u.id LEFT JOIN telegram_accounts t ON t.userId=u.id WHERE ${clauses.join(" AND ")}`;
    const total = count(`SELECT COUNT(*) n${from}`, params);
    const items = store.all<Omit<AdminUser,"systemRoles"|"isOperator"> & {systemRoles: string; isOperator: number}>(`
      SELECT u.id,u.name,u.email,u.city,u.status,COALESCE(p.telegram,'') telegram,CAST(t.telegramId AS TEXT) telegramId,
        (SELECT json_group_array(role) FROM (SELECT role FROM user_system_roles s WHERE s.userId=u.id ORDER BY role)) systemRoles,
        ${operatorAccessSql("u")} isOperator${from} ORDER BY u.createdAt DESC,u.id LIMIT ? OFFSET ?`,
      ...params,input.pageSize,(input.page-1)*input.pageSize).map(user => ({...user,email:publicAccountEmail(user.email),
        systemRoles:JSON.parse(user.systemRoles),isOperator:!!user.isOperator}));
    res.json({items,total,page:input.page,pageSize:input.pageSize});
  });
  router.patch("/users/:id/roles", rateLimit({ windowMs: 3600000, limit: 60,
    keyGenerator: req => (req as AuthRequest).user!.id, message: {error:uiMessages["ui.adminRoleRateLimit"]},
  }), (req: AuthRequest, res) => {
    const input = z.strictObject({ roles, expectedRoles: roles, reason: z.string().trim().min(10).max(2000) }).parse(req.body);
    res.json(changeSystemRoles(store, req.user!.id, String(req.params.id), input.roles, input.expectedRoles, input.reason));
  });
  router.get("/audit", (req, res) => {
    const input = page.parse(req.query);
    const params: (string | number)[] = [];
    let where = " WHERE a.action='user.roles'";
    if (input.q) { where += " AND instr(casefold(a.reason || ' ' || a.targetLabel || ' ' || a.targetId || ' ' || u.name),?)>0"; params.push(input.q.toLocaleLowerCase("ru")); }
    const from = ` FROM operator_audit a JOIN users u ON u.id=a.actorId${where}`;
    const total = count(`SELECT COUNT(*) n${from}`,params);
    const items = store.all<{id:string;actorName:string;targetId:string;targetLabel:string;reason:string;before:string;after:string;createdAt:string}>(`
      SELECT a.id,u.name actorName,a.targetId,a.targetLabel,a.reason,a.before,a.after,a.createdAt${from}
      ORDER BY a.createdAt DESC,a.rowid DESC LIMIT ? OFFSET ?`,...params,input.pageSize,(input.page-1)*input.pageSize)
      .map(row => ({...row,before:JSON.parse(row.before).systemRoles,after:JSON.parse(row.after).systemRoles}));
    res.json({items,total,page:input.page,pageSize:input.pageSize});
  });
}
