import type { SystemRole } from "../shared/core-categories.js";
import { uiMessages } from "../shared/ui-messages.js";
import { Store } from "./db.js";
import { HttpError } from "./errors.js";
import { audit } from "./moderation.js";

export function readSystemRoles(store: Store, userId: string): SystemRole[] {
  return store.all<{role: SystemRole}>("SELECT role FROM user_system_roles WHERE userId=? ORDER BY role", userId).map(row => row.role);
}

// Initial recovery/bootstrap only. Restarting must never restore a deliberately revoked role.
export function bootstrapAdministrator(store: Store, userId: string) {
  return store.transaction(() => {
    if (store.get("SELECT 1 FROM user_system_roles WHERE role='admin' LIMIT 1")) return false;
    store.run("INSERT INTO user_system_roles (userId,role) VALUES (?,'admin')", userId);
    return true;
  });
}

export function changeSystemRoles(store: Store, actorId: string, userId: string,
  roles: SystemRole[], expectedRoles: SystemRole[], reason: string) {
  return store.transaction(() => {
    if (!store.get(`SELECT 1 FROM user_system_roles sr JOIN users u ON u.id=sr.userId
      WHERE sr.userId=? AND sr.role='admin' AND u.status='active'`, actorId))
      throw new HttpError(403, uiMessages["ui.adminOnly"], { code: "ADMIN_ONLY" });
    const user = store.get<{ name: string; status: string; canReceiveRole: number }>("SELECT name,status,(id NOT GLOB 'source-*' AND password<>'external-source-no-login') canReceiveRole FROM users WHERE id=?", userId);
    if (!user) throw new HttpError(404, uiMessages["ui.userNotFound"]);
    const before = readSystemRoles(store, userId);
    const after = [...roles].sort();
    if (JSON.stringify(before) === JSON.stringify(after)) return { systemRoles: before, changed: false };
    if (JSON.stringify(before) !== JSON.stringify([...expectedRoles].sort()))
      throw new HttpError(409, uiMessages["ui.adminRoleConflict"], { code: "ROLE_CONFLICT" });
    if (after.some(role => !before.includes(role)) && !user.canReceiveRole)
      throw new HttpError(409, uiMessages["ui.adminTechnicalAccount"]);
    if (after.some(role => !before.includes(role)) && ["blocked", "suspended"].includes(user.status))
      throw new HttpError(409, uiMessages["ui.adminInactiveTarget"]);
    if (before.includes("admin") && !after.includes("admin") && !store.get(`
      SELECT 1 FROM user_system_roles sr JOIN users u ON u.id=sr.userId
      WHERE sr.role='admin' AND sr.userId<>? AND u.status IN ('active','pending_charter') AND u.id NOT GLOB 'source-*' AND u.password<>'external-source-no-login' LIMIT 1`, userId))
      throw new HttpError(409, uiMessages["ui.adminLastAdministrator"], { code: "LAST_ADMIN" });
    store.run("DELETE FROM user_system_roles WHERE userId=?", userId);
    for (const role of after) store.run("INSERT INTO user_system_roles (userId,role) VALUES (?,?)", userId, role);
    audit(store, actorId, "user.roles", "user", userId, user.name, reason,
      { systemRoles: before }, { systemRoles: after });
    store.notify(userId, uiMessages["ui.adminRolesUpdatedNotification"], "/dashboard");
    return { systemRoles: after, changed: true };
  });
}
