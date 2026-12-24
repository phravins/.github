import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import pkg from "./package.json" with { type: "json" }

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    // "2.0.0" is shown as "2", "2.1.0" as "2.1"
    __APP_VERSION__: JSON.stringify(pkg.version.replace(/(\.0)+$/, "")),
  },
  build: {
    // three.js lives in its own lazily loaded chunk
    chunkSizeWarningLimit: 1100,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
