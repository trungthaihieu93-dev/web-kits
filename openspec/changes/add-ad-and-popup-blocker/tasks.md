# Tasks

One slice for each pull request. The criteria are the scenarios named "Criterion" in the spec deltas.

- [x] 1. Lists to rules: pinned lists, conversion, joining, budget check, skipped-rule report, license notices (criteria 1)
- [ ] 2. Block ads: rules in the extension, master and ads switches, count (criteria 2, 11)
- [ ] 3. Site switch, pause and all popup states (criteria 6, 7, 8)
- [ ] 4. Hide ad boxes (criteria 3, 12)
- [ ] 5. Pop-up guard with its test pages, pop-ups switch, blocked list, "Open anyway" (criteria 4, 5)
- [ ] 6. Settings page, first run and both languages (criteria 9, 10, 15)
- [ ] 7. Edge on Android: sideload guide, fixes, test run. Waits for a device and holds back no other slice (criteria 13)
- [ ] 8. Weekly list update and the public-page run (criteria 14)

## Order

Slice 1 comes first because it carries the largest technical risk. Slices 4 and 5 can follow 2 in either order. Slice 7 can start with any build from slice 2 on, once there is a device.

## Not in a slice

The 15 redirect rules of the lists (`$rewrite=abp-resource:`) stay skipped: they need replacement files shipped in the extension, and no slice builds them. The rules report counts them.
