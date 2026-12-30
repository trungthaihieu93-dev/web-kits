# Tasks

One slice for each pull request. The criteria are the scenarios named "Criterion" in the spec deltas.

- [x] 1. Lists to rules: pinned lists, conversion, joining, budget check, skipped-rule report, license notices (criteria 1)
- [x] 2. Block ads: rules in the extension, master and ads switches, count (criteria 2, 11)
- [x] 3. Site switch, pause and all popup states (criteria 6, 7, 8)
- [x] After 3, from the user test of slice 2: the reload offer until the page is loaded again (criterion 16), "ad requests" in the count, no focus box on the title
- [x] 4. Hide ad boxes (criterion 3; 12 not yet measured)
- [ ] 5. Pop-up guard with its test pages, pop-ups switch, blocked list, "Open anyway" (criteria 4, 5). Also the popup's states for a pop-up guard that failed, the part of criterion 6 that slice 3 could not bring about
- [ ] 6. Settings page, first run and both languages (criteria 9, 10, 15). Also from criterion 6, "off and on again during a pause gives on", done from the settings page and shown on video
- [ ] 7. Edge on Android: sideload guide, fixes, test run. Waits for a device and holds back no other slice (criteria 13)
- [ ] 8. Weekly list update and the public-page run (criteria 14)

## Order

Slice 1 comes first because it carries the largest technical risk. Slices 4 and 5 can follow 2 in either order. Slice 7 can start with any build from slice 2 on, once there is a device.

## Not in a slice

The 15 redirect rules of the lists (`$rewrite=abp-resource:`) stay skipped: they need replacement files shipped in the extension, and no slice builds them. The rules report counts them.
