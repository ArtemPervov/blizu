import { env } from "node:process";
import type { CapacitorConfig } from "@capacitor/cli";

// For device previews, load the staging origin so API requests remain same-origin.
const preview = env.BLIZU_CAPACITOR_PREVIEW_URL;
const previewUrl = preview ? new URL(preview) : undefined;
if (previewUrl && (previewUrl.protocol !== "https:" || previewUrl.href !== `${previewUrl.origin}/`))
  throw new Error("BLIZU_CAPACITOR_PREVIEW_URL must be an HTTPS origin.");

export default {
  appId: "ru.drillcloud.blizu",
  appName: "Blizu",
  webDir: "dist",
  ...(previewUrl && { server: { url: previewUrl.origin } }),
} satisfies CapacitorConfig;
