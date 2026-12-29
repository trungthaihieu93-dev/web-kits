// What the manifest asks for: the table of the privacy-and-permissions spec.
// `scripting` and `alarms` wait for the slices that hide boxes and pause.
export const permissions = [
  "declarativeNetRequestWithHostAccess",
  "scripting",
  "storage",
  "alarms",
  "activeTab",
];
export const hostPermissions = ["http://*/*", "https://*/*"];
export const rulesetPath = "rules/ads.json";
