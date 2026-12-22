import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const server = "http://127.0.0.1:8787";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // `--mode mock` swaps the T3N SDK for a local stand-in, and never writes to dist/.
  ...(mode === "mock"
    ? { resolve: { alias: { "@terminal3/t3n-sdk": fileURLToPath(new URL("../scripts/mock/sdk.ts", import.meta.url)) } } }
    : {}),
  // The SDK loads its .wasm file relative to its own module.
  optimizeDeps: { exclude: ["@terminal3/t3n-sdk"] },
  build: { target: "es2022", sourcemap: false, outDir: mode === "mock" ? "../.cache/mock-dist" : "dist", emptyOutDir: true },
  server: { proxy: { "/t3n": server, "/api": server } },
}));
