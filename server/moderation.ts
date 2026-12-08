import { charterVersion } from "../shared/membership.js";
import { uiMessages } from "../shared/ui-messages.js";
import { randomUUID } from "node:crypto";
import { Store, now } from "./db.js";
import { HttpError } from "./errors.js";

export const VISIBLE_LISTING_SQL =
  "l.status='published' AND u.status='active' AND NOT EXISTS (SELECT 1 FROM listing_moderation lm WHERE lm.listingId=l.id) AND NOT EXISTS (SELECT 1 FROM account_restrictions ar WHERE ar.userId=u.id)";
export const operatorAccessSql = (alias: string) =>
  `(EXISTS (SELECT 1 FROM operator_access oa WHERE oa.userId=${alias}.id) OR EXISTS(SELECT 1 FROM user_system_roles sr WHERE sr.userId=${alias}.id AND sr.role='admin'))`;
export function isBlocked(store: Store, userId: string) {
  return !!store.get(
    "SELECT id FROM users WHERE id=? AND (status='blocked' OR EXISTS(SELECT 1 FROM account_restrictions ar WHERE ar.userId=users.id))",
    userId,
  );
}
export function audit(
  store: Store,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  targetLabel: string,
  reason: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  store.run(
    "INSERT INTO operator_audit VALUES (?,?,?,?,?,?,?,?,?,?)",
    randomUUID(),
    actorId,
    action,
    targetType,
    targetId,
    targetLabel,
    reason,
    JSON.stringify(before),
    JSON.stringify(after),
    now(),
  );
}
export function moderateUser(
  store: Store,
  actorId: string,
  id: string,
  action: "block" | "unblock" | "verify" | "unverify" | "resume",
  reason: string,
) {
  const user = store.get<{
    id: string;
    name: string;
    role: string;
    verified: number;
    status: string;
    isOperator: number;
  }>(
    `SELECT id,name,role,verified,status,${operatorAccessSql("users")} isOperator FROM users WHERE id=?`,
    id,
  );
  if (!user) throw new HttpError(404, uiMessages["ui.userNotFound"]);
  const blocked = isBlocked(store, id);
  if (action === "resume") {
    if (user.status !== "suspended") throw new HttpError(409, uiMessages["ui.accountStateChanged"]);
    if (actorId === id) throw new HttpError(403, uiMessages["ui.operatorBlockingForbidden"]);
    store.run(`UPDATE users SET status=CASE WHEN NOT EXISTS(
      SELECT 1 FROM charter_acceptances c WHERE c.userId=users.id AND c.version=?
    ) AND (charterAcceptedAt IS NOT NULL OR password='oidc-login-only') THEN 'pending_charter' ELSE 'active' END,
      suspendedAt=NULL WHERE id=?`, charterVersion, id);
    audit(store, actorId, "user.resume", "user", id, user.name, reason,
      { status: "suspended" }, { status: store.get<{status:string}>("SELECT status FROM users WHERE id=?", id)!.status });
    return;
  }
  if (action === "block" || action === "unblock") {
    if (user.isOperator || actorId === id)
      throw new HttpError(
        403,
        uiMessages["ui.operatorBlockingForbidden"],
      );
    const next = action === "block";
    if (blocked === next)
      throw new HttpError(
        409,
        uiMessages["ui.accountStateChanged"],
      );
    if (next) {
      store.run(
        "INSERT INTO account_restrictions VALUES (?,?,?,?)",
        id,
        actorId,
        reason,
        now(),
      );
      store.run("DELETE FROM sessions WHERE userId=?", id);
    } else store.run("DELETE FROM account_restrictions WHERE userId=?", id);
    audit(
      store,
      actorId,
      `user.${action}`,
      "user",
      id,
      user.name,
      reason,
      { blocked },
      { blocked: next },
    );
  } else {
    if (
      user.role !== "provider" &&
      (user.role !== "customer" ||
        !store.get("SELECT id FROM listings WHERE providerId=? LIMIT 1", id))
    )
      throw new HttpError(
        400,
        uiMessages["ui.providerBadgeOnly"],
      );
    const next = action === "verify";
    if (!!user.verified === next)
      throw new HttpError(
        409,
        uiMessages["ui.badgeAlreadyChanged"],
      );
    store.run("UPDATE users SET verified=? WHERE id=?", Number(next), id);
    audit(
      store,
      actorId,
      `user.${action}`,
      "user",
      id,
      user.name,
      reason,
      { verified: !!user.verified },
      { verified: next },
    );
  }
}
export function moderateListing(
  store: Store,
  actorId: string,
  id: string,
  action: "hide" | "restore",
  reason: string,
) {
  const listing = store.get<{ title: string; providerId: string }>(
    "SELECT title,providerId FROM listings WHERE id=?",
    id,
  );
  if (!listing) throw new HttpError(404, uiMessages["ui.listingNotFound"]);
  const hidden = !!store.get(
    "SELECT listingId FROM listing_moderation WHERE listingId=?",
    id,
  );
  const next = action === "hide";
  if (hidden === next)
    throw new HttpError(409, uiMessages["ui.visibilityChanged"]);
  if (next)
    store.run(
      "INSERT INTO listing_moderation VALUES (?,?,?,?)",
      id,
      actorId,
      reason,
      now(),
    );
  else store.run("DELETE FROM listing_moderation WHERE listingId=?", id);
  audit(
    store,
    actorId,
    `listing.${action}`,
    "listing",
    id,
    listing.title,
    reason,
    { hidden },
    { hidden: next },
  );
  store.notify(
    listing.providerId,
    next
      ? `Предложение «${listing.title}» скрыто оператором: ${reason}`
      : `Скрытие предложения «${listing.title}» снято оператором.`,
    "/dashboard?tab=listings",
  );
}
