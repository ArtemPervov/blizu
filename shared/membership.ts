import { CITIES } from "./types.js";

export const charterVersion = "pilot-1";
export const memberCities = CITIES.filter((city) => city !== "Вся Черногория");
export const signInProviders = ["telegram", "google"] as const;
export type SignInProvider = (typeof signInProviders)[number];
export type MembershipInfo = {
  charterVersion: string;
  providers: SignInProvider[];
  supportEmail?: string;
  miniApp?: boolean;
};

export type AuthResult =
  | "charter"
  | "blocked"
  | "linked"
  | "link-existing"
  | "already-linked"
  | "failed";
