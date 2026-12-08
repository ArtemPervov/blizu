export const coreCategories = ["food", "service", "delivery", "secondhand", "carpool", "group_buy"] as const;
export type CoreCategory = (typeof coreCategories)[number];
export const legacyCategories = ["repair", "auto", "beauty", "business", "goods"] as const;
export const listingCategories = [...coreCategories, ...legacyCategories] as const;

export function coreCategory(category: string): CoreCategory {
  if (category === "goods") return "secondhand";
  return coreCategories.includes(category as CoreCategory) ? category as CoreCategory : "service";
}

export type MemberStatus = "pending_charter" | "active" | "suspended" | "blocked";
export type SystemRole = "admin" | "arbiter";
