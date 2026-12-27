import { defineConfig } from "wxt";

export default defineConfig({
  imports: false,
  modules: ["@wxt-dev/module-react"],
  // The polyfill calls fetch(). Chrome and Edge do not need it.
  vite: () => ({ build: { modulePreload: { polyfill: false } } }),
  manifest: {
    name: "__MSG_extName__",
    description: "__MSG_extDescription__",
    default_locale: "en",
  },
});
