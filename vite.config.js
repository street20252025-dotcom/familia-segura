import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base relative ('./') so assets load from file:// inside the Capacitor WebView
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { outDir: "dist" },
});
