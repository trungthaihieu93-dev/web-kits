// What the manifest asks for: the table of the privacy-and-permissions spec.
// `scripting` reads when the page of a tab was loaded, and waits for the slice
// that hides boxes for its other use.
export const permissions = [
  "declarativeNetRequestWithHostAccess",
  "scripting",
  "storage",
  "alarms",
  "activeTab",
];
export const hostPermissions = ["http://*/*", "https://*/*"];
export const rulesetPath = "rules/ads.json";
