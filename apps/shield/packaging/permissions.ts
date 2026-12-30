// What the manifest asks for: the table of the privacy-and-permissions spec.
// `scripting` adds the code that hides ad boxes where blocking is on, and reads
// when the page of a tab was loaded.
export const permissions = [
  "declarativeNetRequestWithHostAccess",
  "scripting",
  "storage",
  "alarms",
  "activeTab",
];
export const hostPermissions = ["http://*/*", "https://*/*"];
export const rulesetPath = "rules/ads.json";
