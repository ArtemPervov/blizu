import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import ru from "./locales/ru.json";

// Подставляет тексты из locales/ru.json в index.html: %i18n.meta.title% и т.п.
const i18nHtml = {
  name: "i18n-html",
  transformIndexHtml: (html: string) =>
    html.replace(/%i18n\.([\w.]+)%/g, (_, path: string) =>
      String(path.split(".").reduce((node: any, key) => node?.[key], ru) ?? ""),
    ),
};

export default defineConfig({
  plugins: [react(), i18nHtml],
  server: { proxy: { "/api": "http://127.0.0.1:3001" } },
  build: {
    rollupOptions: {
      output: {
        // Keep React and its shared helpers out of the optional WebGL bundle.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          const path = id.replaceAll("\\", "/");
          if (/node_modules\/(react|react-dom|scheduler)\//.test(path))
            return "vendor";
          if (
            /node_modules\/(three|@react-three\/fiber|react-reconciler)\//.test(
              path,
            )
          )
            return "three";
        },
      },
    },
  },
});
