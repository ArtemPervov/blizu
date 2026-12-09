import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import ru from "./src/locales/ru.json";

export default defineConfig({
  plugins: [
    {
      name: "localized-html",
      transformIndexHtml: (html) => html
        .replace("__BLIZU_TITLE__", ru.metadata.title)
        .replace("__BLIZU_DESCRIPTION__", ru.metadata.description),
    },
    react(),
    VitePWA({
      injectRegister: false,
      registerType: "prompt",
      includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "Blizu",
        short_name: "Blizu",
        description: ru.pwa.description,
        lang: "ru",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#f7f5f0",
        background_color: "#f7f5f0",
        icons: [
          { src: "/icons/blizu-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/blizu-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/blizu-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{html,css,js,woff2}", "images/categories/*.webp", "images/abstract/*.svg"],
        globIgnores: ["**/three-*.js", "**/AdriaticLightScene-*.js", "**/Particles-*.js"],
        cleanupOutdatedCaches: true,
        navigateFallbackDenylist: [
          /^\/api(?:[/?]|$)/,
          /^\/mini-app(?:[/?]|$)/,
          /^\/healthz(?:\?|$)/,
          /\/[^/?]+\.[^/]+(?:\?.*)?$/,
        ],
      },
    }),
  ],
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
