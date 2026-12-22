import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Test database: butuh Supabase lokal (`npx supabase start`, port 55421/55422).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
