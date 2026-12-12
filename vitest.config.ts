import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // apps/anatomy usa o test runner nativo do Node (npm run test:anatomy)
    exclude: [...configDefaults.exclude, "apps/anatomy/**"],
  },
});
