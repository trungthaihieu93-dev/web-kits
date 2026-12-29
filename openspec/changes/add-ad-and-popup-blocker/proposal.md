# Ad and pop-up blocker extension

Status: proposed, 2026-12-27. The extension blocks listed ads in Chrome and Edge; it cannot block pop-ups yet. Slices 1 and 2 are built, slices 3 to 6 and 8 can be built, and slice 7 waits for an Android device. "Proposed" marks a choice made in this spec that nobody has confirmed. "Measured" marks a number from a test run on 2026-12-27.

## Why

- **User:** someone who browses on Chrome or Edge on a computer, or Edge on Android, and meets ads, tabs that open by themselves and ad layers over the page, on Vietnamese and international sites.
- **Outcome:** with the extension on, listed ads do not load, their empty boxes disappear and unwanted tabs do not stay open. Sign-in, payment and clicked links work as before. One click on the icon shows what is happening and turns it off.
- **Example:** on a Vietnamese news page, the banner requests are blocked, the icon shows a count, and a click on an article opens that article and nothing else.
- **Looks right but is wrong:** banners are gone, but every pop-up rule of the list was silently dropped when the list was converted (see the filter-lists spec). Or: "off for this site" on `24h.com.vn` turns blocking off for all of `com.vn`.

## What Changes

A browser extension for Chrome and Edge on a computer, and Edge on Android, that blocks listed ads and unwanted pop-ups. The popup and settings page follow the approved design in [`.design/extension.md`](../../../.design/extension.md).

## Capabilities

### New Capabilities

- `filter-lists`: the pinned lists and their conversion to rules.
- `ad-blocking`: blocked requests, hidden boxes, load time.
- `popup-guard`: unwanted and wanted windows.
- `popup-states`: states, controls, count, pause, sites, first run.
- `settings-and-language`: settings page, languages, phone width.
- `privacy-and-permissions`: permissions and privacy.
- `platforms-and-distribution`: Edge on Android and what ships with a build.

## Impact

`apps/shield`. The converter, lists and generated rules stay inside it.

## Out of scope

Chrome on mobile, Edge on iOS, publishing to a store, any promise about YouTube or ads served by the site itself, trackers without ads, cookie and newsletter banners, custom filters, accounts and sync.

## Decided on 2026-12-27

- Clicks on empty space that open another site are blocked, with "Open anyway" as the way back.
- Trackers that show no ads are not blocked in the first version.
- Vietnamese and English, following the browser.
- One pause of 30 minutes.
- Android is tested only. Publishing on Edge Add-ons is decided after the desktop version works.
- Conversion code, lists and generated rules stay inside the extension, so the shared packages stay MIT.

## Still open, blocks no slice except 7

- Which often-visited sites with annoying pop-ups should be added to the public pages? Work starts with the public pages named in the ad-blocking spec.
- Which Android 11+ device with Edge Canary is used for slice 7? To be tried later.

## Not checked

- Nothing was loaded into a browser or a phone. The joined rule count is a calculation; criterion 1 tests it.
- Hiding rules were counted, not tested for speed or support. Rules in the extended syntax of other blockers are not planned.
- The AdGuard converter rejected 19 regular expressions of EasyList in the test. Whether that is a missing setting was not examined. The eyeo converter did not run: it was installed without its compiled part.
- Facebook's sign-in documentation could not be read automatically, so its window behavior is unconfirmed. The same holds for how Vietnamese banks and wallets open windows.
- Public pages were only checked for an answer from the server. stackoverflow.com and canva.com refused the automated request, and Vietcombank's online banking did not answer, so it is not in the list.
- WXT documents [React](https://wxt.dev/guide/essentials/frontend-frameworks.html), Bun commands and an Edge target. Astryx core 0.7.36 asks for React 19+ and StyleX 0.19. That they work together in Bun workspaces has since been shown by the shell, which builds for Chrome and Edge.
- Whether the Android emulator can run Edge Canary with a sideloaded extension.
- The exact installation warning text in Chrome and Edge.
