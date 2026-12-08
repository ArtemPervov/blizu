import type { MemberStatus, SystemRole } from "./core-categories.js";

export const systemRoles = ["admin", "arbiter"] as const;
export type AdminUser = {
  id: string;
  name: string;
  email: string;
  city: string;
  telegram: string;
  telegramId: string | null;
  status: MemberStatus;
  systemRoles: SystemRole[];
  isOperator: boolean;
};
export type AdminSummary = { users: number; admins: number; arbiters: number; availableAdmins: number };
export type RoleAudit = {
  id: string;
  actorName: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  before: SystemRole[];
  after: SystemRole[];
  createdAt: string;
};
