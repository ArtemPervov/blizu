import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { z } from "zod";

const telegramKey = "e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d";
const productionKey = createPublicKey({
  key: Buffer.from(`302a300506032b6570032100${telegramKey}`, "hex"),
  type: "spki",
  format: "der",
});

export type TelegramMiniAppConfig = { botId: string; verificationKey?: KeyObject };

export function telegramUserId(value: unknown): string | undefined {
  const parsed = typeof value === "string" && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : value;
  if (typeof parsed === "number" && Number.isSafeInteger(parsed) && parsed > 0) return String(parsed);
}

export function verifyMiniApp(initData: string, config: TelegramMiniAppConfig, timestamp = Date.now()) {
  const entries = new URLSearchParams(initData);
  const keys = [...entries.keys()];
  if (keys.length !== new Set(keys).size) return;
  const signature = entries.get("signature");
  const authDate = entries.get("auth_date");
  if (!signature || !/^[A-Za-z0-9_-]{86}(?:==)?$/.test(signature) || !authDate || !/^\d{1,12}$/.test(authDate)) return;
  const signedAt = Number(authDate) * 1000;
  if (signedAt < timestamp - 300_000 || signedAt > timestamp + 30_000) return;
  entries.delete("signature");
  entries.delete("hash");
  entries.sort();
  const fields = [...entries].map(([key, value]) => `${key}=${value}`).join("\n");
  const prefix = `${config.botId}:WebAppData\n`;
  const signatureBytes = Buffer.from(signature, "base64url");
  if (!verify(null, Buffer.from(prefix + fields), config.verificationKey ?? productionKey, signatureBytes)) return;
  try {
    const user = z.object({ id: z.number(),first_name:z.string().max(256),last_name:z.string().max(256).optional(),
      username:z.string().regex(/^[A-Za-z0-9_]{1,32}$/).optional(),photo_url:z.string().max(2048).optional(),
      allows_write_to_pm:z.boolean().optional(),is_bot:z.boolean().optional() }).parse(JSON.parse(entries.get("user") ?? "null"));
    if(user.is_bot)return;
    const userId = telegramUserId(user.id);
    if (userId) return { userId,user, signature: signatureBytes.toString("base64url"), expiresAt: new Date(signedAt + 300_001).toISOString() };
  } catch {
    return;
  }
}
