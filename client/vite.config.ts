import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["wishora-icon.svg"],
      manifest: {
        name: "Wishora - Sổ sinh nhật",
        short_name: "Wishora",
        description: "Quản lý sinh nhật cá nhân.",
        theme_color: "#dff7ed",
        background_color: "#f7fffb",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/wishora-icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
      },
    }),
  ],
  envDir: "..",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
});
