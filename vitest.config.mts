import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Test unit: cepat, tanpa database.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/unit/**/*.test.ts"],
  },
});
