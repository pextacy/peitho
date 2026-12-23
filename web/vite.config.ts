import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const server = "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [react()],
  // The SDK loads its .wasm file relative to its own module.
  optimizeDeps: { exclude: ["@terminal3/t3n-sdk"] },
  // Our content policy allows only files from this origin, so nothing may be inlined as a data: URL.
  build: { assetsInlineLimit: 0, target: "es2022", sourcemap: false, outDir: "dist", emptyOutDir: true },
  server: { proxy: { "/t3n": server, "/api": server } },
});
