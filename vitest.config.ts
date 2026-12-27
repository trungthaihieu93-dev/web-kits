import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [
      ...configDefaults.exclude,
      "**/dist/**",
      "**/.output/**",
      // Another worktree of this repository has tests of its own.
      "**/.worktrees/**",
      "**/worktrees/**",
    ],
  },
});
