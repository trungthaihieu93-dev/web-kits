// What the manifest asks for: the table of the privacy-and-permissions spec.
// `scripting` waits for the slice that hides boxes.
export const permissions = [
  "declarativeNetRequestWithHostAccess",
  "scripting",
  "storage",
  "alarms",
  "activeTab",
];
export const hostPermissions = ["http://*/*", "https://*/*"];
export const rulesetPath = "rules/ads.json";
