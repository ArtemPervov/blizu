import { telegramNotificationConfig, startTelegramDelivery, startTelegramPolling } from "./telegram-notifications.js";
import { bootstrapAdministrator } from "./system-roles.js";
import { createApp, passwordHash } from "./app.js";
import { now } from "./db.js";
import { randomUUID } from "node:crypto";
import { provisionOperator } from "./provision-operator.js";
import { assistantConfig, preloadAssistant } from "./assistant.js";
import { membershipConfig } from "./oidc.js";

const production = process.env.NODE_ENV === "production";
const staleHours = Number(process.env.DELIVERY_STALE_HOURS ?? 72);
if (!Number.isFinite(staleHours) || staleHours <= 0)
  throw new Error("DELIVERY_STALE_HOURS must be a positive number.");
if (production && !process.env.APP_ORIGIN)
  throw new Error("Set APP_ORIGIN to the public HTTPS origin.");
if (production && !process.env.APP_ORIGIN?.startsWith("https://"))
  throw new Error("APP_ORIGIN must use HTTPS in production.");
const assistant = assistantConfig(process.env);
const telegram = telegramNotificationConfig(process.env);
const { app, store, checkStaleOrders, stopRealtime } = createApp({
  production,
  demo:
    process.env.ENABLE_DEMO === undefined
      ? !production
      : process.env.ENABLE_DEMO === "true",
  origin: process.env.APP_ORIGIN,
  dataDir: process.env.DATA_DIR,
  staleHours,
  deliveryEnabled: process.env.ENABLE_DELIVERY === "true",
  assistant,
  telegram,
  membership: membershipConfig(process.env),
});
if (
  process.env.ADMIN_EMAIL &&
  process.env.ADMIN_PASSWORD &&
  !store.get("SELECT id FROM users WHERE email=?", process.env.ADMIN_EMAIL.toLowerCase())
) {
  if (process.env.ADMIN_PASSWORD.length < 12)
    throw new Error("ADMIN_PASSWORD must have at least 12 characters.");
  store.run(
    "INSERT INTO users (id,name,email,password,city,role,contact,createdAt) VALUES (?,?,?,?,?,?,?,?)",
    randomUUID(),
    "Команда заботы blizu",
    process.env.ADMIN_EMAIL.toLowerCase(),
    await passwordHash(process.env.ADMIN_PASSWORD),
    "Будва",
    "arbiter",
    "Поддержка в диалоге заказа",
    now(),
  );
}
if (process.env.ADMIN_EMAIL) {
  const admin = store.get<{ id: string }>("SELECT id FROM users WHERE email=?", process.env.ADMIN_EMAIL.toLowerCase());
  if (admin) bootstrapAdministrator(store, admin.id);
}
await provisionOperator(store, process.env.OPERATOR_EMAIL, process.env.OPERATOR_PASSWORD);
const server = app.listen(Number(process.env.PORT ?? 3001), "0.0.0.0", () => {
  console.log(`blizu API http://localhost:${process.env.PORT ?? 3001}`);
  if (assistant?.keepWarm) {
    void preloadAssistant(assistant).catch(() => {
      console.warn("Ollama preload failed. The next chat request will try to load the model.");
    });
  }
});
const stopTelegram = startTelegramDelivery(store,telegram);
const stopTelegramPolling = startTelegramPolling(store,telegram);
checkStaleOrders();
const timer = setInterval(() => {
  try {
    checkStaleOrders();
  } catch (error) {
    console.error("Delivery watchdog failed", error);
  }
}, 60_000);
timer.unref();
const shutdown = () => {
  clearInterval(timer);
  stopTelegram();
  stopTelegramPolling();
  stopRealtime();
  server.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
