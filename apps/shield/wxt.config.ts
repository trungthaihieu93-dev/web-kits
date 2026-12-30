import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { defineConfig } from "wxt";
import { genericSheet } from "./extension/hide-register.ts";
import {
  notices,
  noticesFile,
  packageNotices,
  thirdPartyFolders,
} from "./packaging/notices.ts";
import {
  hostPermissions,
  permissions,
  rulesetPath,
} from "./packaging/permissions.ts";
import { rulesPlugin } from "./packaging/rules-module.ts";

const app = import.meta.dirname;
const rules = resolve(app, ".output/shield-rules");
// Each entry point is a build of its own, so the modules are gathered here.
const bundled = new Set<string>();

export default defineConfig({
  imports: false,
  modules: ["@wxt-dev/module-react"],
  vite: () => ({
    // The polyfill calls fetch(). Chrome and Edge do not need it.
    build: { modulePreload: { polyfill: false } },
    plugins: [
      rulesPlugin(rules),
      {
        name: "shield-notices",
        generateBundle(_options, bundle) {
          for (const output of Object.values(bundle)) {
            if (output.type !== "chunk") continue;
            for (const id of output.moduleIds) bundled.add(id);
          }
        },
      },
    ],
  }),
  hooks: {
    "build:publicAssets": (_wxt, files) => {
      files.push(
        { absoluteSrc: join(rules, "ads.json"), relativeDest: rulesetPath },
        { absoluteSrc: join(rules, "generic.css"), relativeDest: genericSheet },
        { absoluteSrc: join(app, "LICENSE"), relativeDest: "LICENSE" },
      );
    },
    "build:done": (wxt) => {
      const { folders, problems } = thirdPartyFolders(
        bundled,
        app,
        resolve(app, "../.."),
      );
      const packages = packageNotices(folders);
      const all = [...problems, ...packages.problems];
      if (all.length > 0) throw new Error(`Notices:\n${all.join("\n")}`);
      writeFileSync(
        join(wxt.config.outDir, noticesFile),
        notices(readFileSync(join(rules, "NOTICE.txt"), "utf8"), packages.text),
      );
    },
  },
  manifest: {
    name: "__MSG_extName__",
    description: "__MSG_extDescription__",
    default_locale: "en",
    permissions,
    host_permissions: hostPermissions,
    action: { default_title: "__MSG_extName__" },
    declarative_net_request: {
      rule_resources: [{ id: "ads", enabled: true, path: rulesetPath }],
    },
  },
});
