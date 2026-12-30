# Design: popup and settings page of the ad and pop-up blocker

Design for the [proposed change](../openspec/changes/add-ad-and-popup-blocker/proposal.md), 2026-12-27. "Shield" is a working name.

The design was drawn as a clickable mockup of every state, built from the published Astryx components (core 0.7.36, neutral theme), not from imitations. The mockup, its source and its pictures are not in this repository; this page is what the build follows. P1 to P24 and S1 to S14 below name its cases.

## The idea

1. **The status comes first and is written in words.** One card at the top names the state, says what it means and holds the one button that leads out of it. Each state has its own icon shape. Green is used only for fully on, red only for a problem.
2. **Only controls that work now are shown.** When Shield is off, paused or off for the site, the ads and pop-ups switches are not shown, because an "on" switch there would contradict the status.
3. **Page and everywhere are separate.** Controls for this page come first. "All sites", with the master switch and pause, is below a line.
4. **"Open anyway" is directly under the status,** before the switches, so a wrongly blocked window is quick to find.

The alternative was to show all switches in the same place at all times and gray out those without effect. It is steadier to the eye, but in "Paused" it shows four switches that say "on" while nothing is blocked. It was not drawn.

**Would follow the text and still be wrong:** a page where the lists failed to load shows "On, 0 ad requests blocked". It looks like the normal zero case, so a problem must be detected and must win over the count.

## Popup states, usable as test cases

The first match from top to bottom wins, as in the spec. English texts are quoted here; both languages are in the table of texts.

| Case      | When                                                               | Status and icon                                                                                                                                                                                                                                                           | Can do                                                                                                                           |
| --------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| P1        | Cannot run here                                                    | "Cannot run on this page", then "Shield works only on websites…"; circle with a slash, no count                                                                                                                                                                           | Master switch, settings                                                                                                          |
| P15       | Cannot run here, while paused                                      | As P1, and "Paused until 14:30" in place of the master switch                                                                                                                                                                                                             | Resume now, settings                                                                                                             |
| P2        | Problem: ads fail, pop-ups are confirmed to work                   | "Ads are not being blocked", then "Pop-ups are still being blocked."; warning triangle, red with a thick border                                                                                                                                                           | Settings, "Open anyway"; the text says how to repair it                                                                          |
| P21       | Problem: ads fail, it is not known whether pop-ups work            | As P2 without the second sentence and without the list                                                                                                                                                                                                                    | Settings; repair text                                                                                                            |
| P22       | Problem: pop-ups fail, ads are confirmed to work                   | "Pop-ups are not being blocked", then "Ads are still being blocked."                                                                                                                                                                                                      | Settings; repair text                                                                                                            |
| P23       | Problem: both fail                                                 | "Ads and pop-ups are not being blocked"                                                                                                                                                                                                                                   | Settings; repair text                                                                                                            |
| No mockup | Problem: the hiding code did not load, ads are not known to fail   | "Empty ad boxes are not being hidden", then "Ads are still being blocked." only when that is confirmed; same look as P2. Only where hiding should be on; where ads are not blocked either, only the ads problem                                                           | All controls, as in P7, with "Open anyway" for each blocked window; repair text                                                  |
| P3, P24   | Problem: access to the site is limited                             | "Limited on example.com", then "…so ads may not be blocked"; same look, with the steps always written out                                                                                                                                                                 | Settings. P3 adds "Open extension details", only where that button was tested to work; P24 is without it, as on Edge for Android |
| P4        | Off                                                                | "Off everywhere", power symbol                                                                                                                                                                                                                                            | Turn on everywhere, settings                                                                                                     |
| P5        | Paused                                                             | "Paused until 14:30", pause symbol                                                                                                                                                                                                                                        | Resume now, settings                                                                                                             |
| P6        | Off for this site                                                  | "Off on example.com", crossed-out page                                                                                                                                                                                                                                    | Turn on for this site, master switch, pause, settings                                                                            |
| P27       | Off for this site, and ad blocking is off                          | As P6, but it says that nothing is blocked on other sites either                                                                                                                                                                                                          | As P6                                                                                                                            |
| P28       | Paused, and ad blocking is off                                     | As P5, but it says that nothing will be blocked when the pause ends                                                                                                                                                                                                       | Resume now, settings                                                                                                             |
| P7        | On                                                                 | "On", site name, both counts, filled shield with a check mark                                                                                                                                                                                                             | All controls, "Open anyway" for each blocked window                                                                              |
| P8        | On, zero blocked                                                   | As P7, "Nothing blocked on this page so far. Many pages have no ads, so this is normal." The second sentence only for a page known to have been blocked ever since it was loaded                                                                                          | All controls                                                                                                                     |
| P9, P10   | Partly on                                                          | "Blocking ads only" or "Blocking pop-ups only", half-filled shield, not green; the text names what is off                                                                                                                                                                 | All controls                                                                                                                     |
| P11       | Both off                                                           | "Nothing is being blocked", empty shield with a line                                                                                                                                                                                                                      | All controls                                                                                                                     |
| P12, P20  | The page was loaded under the other choice, or before installation | The state, and below it "Reload to apply the change", or "Reload to block ads on this page" for a page open before installation, with a warning about unsent text. It stays when the popup is opened again, until the page is loaded again or the choice is switched back | Reload page                                                                                                                      |
| P13, P14  | First opening after installation                                   | Two sentences above the normal status. P14: the first opening is on a browser page                                                                                                                                                                                        | Got it                                                                                                                           |
| P16       | On, but the count is not available                                 | "On", and a sentence instead of a wrong 0                                                                                                                                                                                                                                 | All controls                                                                                                                     |
| P17       | A change could not be stored                                       | The switch goes back, "The change was not saved"                                                                                                                                                                                                                          | Try again                                                                                                                        |
| P18       | Longest site name, 1,284 ad requests, 14 windows                   | Names wrap, addresses are shortened, three windows and "Show all 14"                                                                                                                                                                                                      | All controls                                                                                                                     |
| P19       | State not known yet                                                | Nothing for 300 ms, then "Checking this page…". Never "On" before it is known                                                                                                                                                                                             | Settings                                                                                                                         |

- **Off or paused:** off has the power symbol, no time, and "until you turn it on again". Paused has the pause symbol, an end time, and "starts again by itself".
- **Off everywhere or for this site:** the title names "everywhere" or the site. For the site, the text adds that other sites are still covered, and the master switch stays visible as on.

**A part that still works** is named only when it is confirmed and really blocking at that moment: its own switch is on, and Shield is not off, paused or off for the site. Otherwise the popup says nothing about it. While pop-ups are still being blocked, the list with "Open anyway" stays, so the way back does not disappear.

## Number on the icon

The number is ads and pop-ups blocked on this page added together. It always equals the sum of the two counts in the popup. The mockup showed it above each popup.

| Case                                                               | Number                 |
| ------------------------------------------------------------------ | ---------------------- |
| On, 10 ad requests and 2 pop-ups (P7)                              | 12                     |
| Only one type enabled (P9, P10)                                    | The count of that type |
| Zero blocked, or both types off (P8, P11)                          | None, not "0"          |
| Count not available (P16)                                          | None                   |
| Cannot run, problem, off, paused, off for this site, not known yet | None                   |

- No number therefore does not mean "off": the popup says which state it is.
- A browser shows about four characters. How a sum above 9,999 should look is not decided.

## Settings page states

The layout follows the Astryx template Settings Panels: a list of sections beside one pane, and below 768 px first the list, then the pane with a back button.

| Case     | When                                                             | Shows                                                                                  | Can do                  |
| -------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------- |
| S1       | Opened from the popup                                            | Computer: the "Blocking" pane. Phone: status and the four sections                     | Choose a section        |
| S2, S5   | On, partly on                                                    | Status, three switches with an explanation each                                        | Switch                  |
| S3       | Off everywhere                                                   | "Off everywhere"; the ads and pop-ups switches keep their choice, and the text says so | Turn on                 |
| S4       | Paused                                                           | "Paused until 14:30"                                                                   | Resume now              |
| S6, S13  | Problem: ads or pop-ups fail, the other is confirmed to work     | The same texts as in the popup, a warning sign at "Filter lists"                       | Follow the repair text  |
| S11, S14 | The same, in "Filter lists": both fail, or only the pop-up rules | The problem at the top, and at each list "Did not load" or "Pop-up rules did not load" | Follow the repair text  |
| S7       | Sites turned off                                                 | One line for each site, a count in the menu                                            | Turn back on            |
| S8       | No site turned off                                               | What the section is for and how to turn a site off                                     |                         |
| S9       | Filter lists                                                     | Name, coverage, version, date, license, source                                         | Open the source         |
| S10      | Lists older than 30 days                                         | A warning with the age. Blocking still counts as on                                    | Install a newer version |
| S12      | Privacy and about                                                | Three privacy sentences, version, license                                              |                         |

"Loading" has no mockup of its own on this page: until the settings are read, the page stays empty rather than show switches in a wrong position.

## Keyboard, focus and touch

- **Tab order is reading order.** In P7: Settings, each "Open anyway", site, ads, pop-ups, master switch, pause. Space changes a switch, Enter presses a button.
- **Focus never gets lost.** A switch that stays keeps the focus, and the change is announced. When a control disappears because the state changed, focus moves to the status title, which is then read out and shows no focus box, because there is nothing to press. Every control shows where the focus is. In "Sites turned off" it moves to the section title.
- **On opening,** focus stays where the browser puts it. No control is focused by the page.
- **Buttons are at least 44 px high.** Each switch stands in a row of at least 44 px, and Astryx enlarges its touch area on touch screens.
- **Width:** the popup is 360 px wide on a computer and fills the width it is given on a phone, down to 320 px.
- **Height:** browsers limit a popup to 600 px. P7, P12, P13 and P18 are taller and scroll. The status, "Open anyway" and "Reload page" are always in the first part; pause can be below the edge.

## For the build

- **Reuse from Astryx:** Switch, Button, Banner, List, Layout, EmptyState, Badge, Link, Heading, Text, Theme. The status card and its icons are the only new parts; the icons were drawn for this design.
- **Theme:** `mode="system"` follows the browser.
- **One correction to Astryx:** its "off" switch is `#d4d4d4` on white, about 1.5:1, while its own documentation asks for 3:1. The design draws "off" as an outline and "on" as filled. Switch labels use the primary text color, because the default gray looks disabled. The rules are:

```css
/* Astryx draws an off switch at about 1.5:1; outlined off, filled on */
.row .astryx-switch-label,
.row .astryx-switch-label > span:first-child {
  color: var(--color-text-primary);
}
.row input:not(:checked) ~ .astryx-switch {
  background: var(--color-background-surface);
  box-shadow: inset 0 0 0 2px var(--color-icon-secondary);
}
.row input:not(:checked) ~ .astryx-switch .astryx-switch-thumb {
  background: var(--color-icon-secondary);
}
```

- **Easy to change:** all texts are in one file in the mockup and listed below, the pause length is one constant, and each blocking type is one switch row.
- **Must not change without a new design:** the order of states, no green outside fully on, no switches in "Off" and "Paused", no "On" before the state is known, no claim that a part works unless that is confirmed, no automatic reload.

## Decided here, not in the spec

| Point                           | Choice in the design                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| Ads fail, pop-ups still work    | The list of blocked windows with "Open anyway" stays visible                                      |
| "Remove" a site in the settings | The button says "Turn back on", because removing a site from a list of exceptions is hard to read |
| More than three blocked windows | Three are shown, then "Show all"                                                                  |

## Checked

- Every row of the States table was opened and compared with its mockup: P1, P2 and P21 to P24, P3, P4, P5, P6, P7. So were partly on, zero blocked, reload, first run, empty and problem.
- 360 combinations (24 popup and 14 settings cases, two languages, two themes, at 360 and 320 px, settings also at 1100 px) in Chrome: no sideways scrolling, no text cut off apart from the shortened addresses, text contrast of at least 4.5:1, buttons at least 44 px high. The check was tried on a design with planted faults and found them.
- The change of states by keyboard alone, with the focus after each step: ads off, site off and on, pause, resume, everything off and on, reload, removing three sites until the list is empty.
- I looked at the popup in Vietnamese light and English dark, and at the settings page on a computer in Vietnamese light and on a phone in English dark.

## Not checked

- The design has not run as an extension; the mockup was an ordinary page. That Astryx renders in an extension popup has since been shown by the shell in `apps/shield`.
- No phone, no touch and no Edge: narrow widths were checked in a Chrome window. How Edge for Android shows a popup is unknown.
- No screen reader was used, and no high-contrast mode.
- **Repair of limited access (P3):** the menu names "Site access" and "On all sites" and their Vietnamese forms come from memory, not from a current Chrome or Edge. The button that opens the details page also needs a test, above all on Android.
- Texts were not read by a second Vietnamese speaker.

## All texts

`{…}` is filled in. In English, one is "1 ad request" and "1 pop-up". Texts marked with * are heard by screen readers and not seen.

### Popup: frame

| Vietnamese | English  |
| ---------- | -------- |
| Cài đặt    | Settings |

### Popup: status

| Vietnamese                                                                                                                                                                                                                        | English                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đang kiểm tra trang này…                                                                                                                                                                                                          | Checking this page…                                                                                                                                                               |
| Đang bật                                                                                                                                                                                                                          | On                                                                                                                                                                                |
| Đã chặn {ads} lượt tải quảng cáo và {pops} cửa sổ bật lên trên trang này.                                                                                                                                                         | Blocked on this page: {ads} ad requests and {pops} pop-ups.                                                                                                                       |
| Chưa chặn gì trên trang này. Nhiều trang không có quảng cáo, nên điều này là bình thường.                                                                                                                                         | Nothing blocked on this page so far. Many pages have no ads, so this is normal.                                                                                                   |
| Chưa chặn gì trên trang này.                                                                                                                                                                                                      | Nothing blocked on this page so far.                                                                                                                                              |
| Vẫn đang chặn, nhưng không đếm được số quảng cáo trên trang này.                                                                                                                                                                  | Blocking works, but the ads on this page could not be counted.                                                                                                                    |
| Chỉ chặn quảng cáo                                                                                                                                                                                                                | Blocking ads only                                                                                                                                                                 |
| Chặn cửa sổ bật lên đang tắt. Đã chặn {ads} lượt tải quảng cáo trên trang này.                                                                                                                                                    | Pop-up blocking is off. Blocked on this page: {ads} ad requests.                                                                                                                  |
| Chỉ chặn cửa sổ bật lên                                                                                                                                                                                                           | Blocking pop-ups only                                                                                                                                                             |
| Chặn quảng cáo đang tắt. Đã chặn {pops} cửa sổ bật lên trên trang này.                                                                                                                                                            | Ad blocking is off. Blocked on this page: {pops} pop-ups.                                                                                                                         |
| Không chặn gì cả                                                                                                                                                                                                                  | Nothing is being blocked                                                                                                                                                          |
| Chặn quảng cáo và chặn cửa sổ bật lên đều đang tắt.                                                                                                                                                                               | Ad blocking and pop-up blocking are both off.                                                                                                                                     |
| Đã tắt ở mọi trang                                                                                                                                                                                                                | Off everywhere                                                                                                                                                                    |
| Shield không chặn gì cho đến khi bạn bật lại.                                                                                                                                                                                     | Shield blocks nothing until you turn it on again.                                                                                                                                 |
| Bật lại ở mọi trang                                                                                                                                                                                                               | Turn on everywhere                                                                                                                                                                |
| Tạm dừng đến {time}                                                                                                                                                                                                               | Paused until {time}                                                                                                                                                               |
| Áp dụng cho mọi trang. Đến giờ, Shield tự chặn lại.                                                                                                                                                                               | This applies everywhere. Shield starts again by itself at that time.                                                                                                              |
| Áp dụng cho mọi trang. Đến giờ, tạm dừng tự kết thúc, nhưng chặn quảng cáo đang tắt nên lúc đó vẫn không có gì được chặn.                                                                                                         | This applies everywhere. The pause ends by itself, but ad blocking is off, so nothing will be blocked then.                                                                       |
| Tiếp tục ngay                                                                                                                                                                                                                     | Resume now                                                                                                                                                                        |
| Đã tắt trên {site}                                                                                                                                                                                                                | Off on {site}                                                                                                                                                                     |
| Chỉ tắt ở trang web này. Các trang khác vẫn được chặn.                                                                                                                                                                            | Off for this site only. Other sites are still covered.                                                                                                                            |
| Đã tắt ở trang web này. Chặn quảng cáo đang tắt, nên các trang khác cũng không được chặn.                                                                                                                                         | Off for this site. Ad blocking is off, so nothing is blocked on other sites either.                                                                                               |
| Bật cho trang này                                                                                                                                                                                                                 | Turn on for this site                                                                                                                                                             |
| Không chạy được trên trang này                                                                                                                                                                                                    | Cannot run on this page                                                                                                                                                           |
| Shield chỉ hoạt động trên trang web. Trình duyệt cũng không cho tiện ích chạy trên trang riêng của trình duyệt và cửa hàng tiện ích.                                                                                              | Shield works only on websites. The browser also keeps extensions out of its own pages and extension stores.                                                                       |
| Quảng cáo không được chặn                                                                                                                                                                                                         | Ads are not being blocked                                                                                                                                                         |
| Cửa sổ bật lên không được chặn                                                                                                                                                                                                    | Pop-ups are not being blocked                                                                                                                                                     |
| Quảng cáo và cửa sổ bật lên không được chặn                                                                                                                                                                                       | Ads and pop-ups are not being blocked                                                                                                                                             |
| Cửa sổ bật lên vẫn được chặn.                                                                                                                                                                                                     | Pop-ups are still being blocked.                                                                                                                                                  |
| Quảng cáo vẫn được chặn.                                                                                                                                                                                                          | Ads are still being blocked.                                                                                                                                                      |
| Khung quảng cáo trống không được ẩn                                                                                                                                                                                               | Empty ad boxes are not being hidden                                                                                                                                               |
| Phần ẩn khung trống không tải được. Hãy đóng rồi mở lại trình duyệt; nếu vẫn lỗi, hãy cài lại Shield.                                                                                                                             | The part that hides them did not load. Close and reopen the browser; if this stays, install Shield again.                                                                         |
| Danh sách lọc không tải được. Hãy đóng rồi mở lại trình duyệt; nếu vẫn lỗi, hãy cài lại Shield.                                                                                                                                   | The filter lists did not load. Close and reopen the browser; if this stays, install Shield again.                                                                                 |
| Phần chặn cửa sổ bật lên không tải được. Hãy đóng rồi mở lại trình duyệt; nếu vẫn lỗi, hãy cài lại Shield.                                                                                                                        | The pop-up rules did not load. Close and reopen the browser; if this stays, install Shield again.                                                                                 |
| Bị giới hạn trên {site}                                                                                                                                                                                                           | Limited on {site}                                                                                                                                                                 |
| Trình duyệt đang giới hạn Shield trên trang này, nên quảng cáo có thể không được chặn. Trong danh sách tiện ích của trình duyệt, mở phần chi tiết của Shield, tìm “Quyền truy cập trang web” và chọn “Trên tất cả các trang web”. | The browser limits Shield on this site, so ads may not be blocked. In the browser’s list of extensions, open the details of Shield, find “Site access” and choose “On all sites”. |
| Mở chi tiết tiện ích                                                                                                                                                                                                              | Open extension details                                                                                                                                                            |
| Phiên bản này chưa chặn được cửa sổ bật lên.                                                                                                                                                                                      | This version cannot block pop-ups yet.                                                                                                                                            |
| Trình duyệt chưa áp dụng lựa chọn của bạn. Hãy đóng rồi mở lại trình duyệt; nếu vẫn lỗi, hãy cài lại Shield.                                                                                                                      | The browser did not apply your choice. Close and reopen the browser; if this stays, install Shield again.                                                                         |
| Shield không kiểm tra được trạng thái                                                                                                                                                                                             | Shield could not check its state                                                                                                                                                  |
| Trình duyệt không trả lời. Hãy đóng rồi mở lại trình duyệt; nếu vẫn lỗi, hãy cài lại Shield.                                                                                                                                      | The browser did not answer. Close and reopen the browser; if this stays, install Shield again.                                                                                    |
| Trình duyệt không mở được trang đó                                                                                                                                                                                                | The browser did not open that page                                                                                                                                                |
| Hãy làm theo các bước ở trên.                                                                                                                                                                                                     | Follow the steps above.                                                                                                                                                           |

### Popup: first run

| Vietnamese                                                                                                                     | English                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Shield đã sẵn sàng                                                                                                             | Shield is ready                                                                                                                               |
| Shield chặn quảng cáo và các cửa sổ tự bật lên trên những trang bạn mở. Mọi thứ diễn ra trên máy này, không có gì được gửi đi. | Shield blocks ads and windows that open by themselves on the pages you visit. Everything happens on this device and nothing is sent anywhere. |
| Đã hiểu                                                                                                                        | Got it                                                                                                                                        |

### Popup: reload

| Vietnamese                                          | English                                             |
| --------------------------------------------------- | --------------------------------------------------- |
| Tải lại trang để áp dụng                            | Reload to apply the change                          |
| Tải lại trang để chặn quảng cáo                     | Reload to block ads on this page                    |
| Nội dung bạn đang nhập dở trên trang có thể bị mất. | Text you have not sent yet on the page may be lost. |
| Tải lại trang                                       | Reload page                                         |

### Popup: save problem

| Vietnamese                             | English                                 |
| -------------------------------------- | --------------------------------------- |
| Không lưu được thay đổi                | The change was not saved                |
| Lựa chọn cũ vẫn được giữ. Hãy thử lại. | Your earlier choice is kept. Try again. |

### Popup: controls

| Vietnamese             | English                 |
| ---------------------- | ----------------------- |
| Chặn trên {site}       | Block on {site}         |
| Chặn quảng cáo         | Block ads               |
| Chặn cửa sổ bật lên    | Block pop-ups           |
| Mọi trang              | All sites               |
| Bật Shield ở mọi trang | Shield on everywhere    |
| Tạm dừng {min} phút    | Pause for {min} minutes |
| {label}: bật *         | {label}: on *           |
| {label}: tắt *         | {label}: off *          |

### Popup: blocked list

| Vietnamese                          | English                            |
| ----------------------------------- | ---------------------------------- |
| Cửa sổ đã chặn trên trang này ({n}) | Pop-ups blocked on this page ({n}) |
| Vẫn mở                              | Open anyway                        |
| Vẫn mở {site} *                     | Open anyway: {site} *              |
| Hiện tất cả {n}                     | Show all {n}                       |

### Settings: frame

| Vietnamese                   | English                |
| ---------------------------- | ---------------------- |
| Cài đặt Shield               | Shield settings        |
| Quay lại danh mục *          | Back to all settings * |
| Chặn                         | Blocking               |
| Trang đang tắt               | Sites turned off       |
| Danh sách lọc                | Filter lists           |
| Quyền riêng tư và giới thiệu | Privacy and about      |
| Cần chú ý *                  | Needs attention *      |

### Settings: blocking

| Vietnamese                                                                                                 | English                                                                                                              |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Tắt mục này thì Shield không chặn gì ở bất kỳ trang nào. Các lựa chọn bên dưới vẫn được giữ.               | When this is off, Shield blocks nothing on any site. Your choices below are kept.                                    |
| Chặn quảng cáo có trong danh sách lọc và ẩn khung trống còn lại.                                           | Blocks ads named in the filter lists and hides the empty boxes they leave.                                           |
| Chặn cửa sổ tự mở, và cửa sổ mở ra khi bạn bấm vào chỗ trống. Bạn luôn có thể mở lại từ biểu tượng Shield. | Blocks windows that open by themselves or when you click empty space. You can always open them from the Shield icon. |
| Trang đang mở sẽ đổi sau khi được tải lại.                                                                 | Pages that are already open change after a reload.                                                                   |
| Shield đang chặn quảng cáo và cửa sổ bật lên.                                                              | Shield is blocking ads and pop-ups.                                                                                  |
| Chặn cửa sổ bật lên đang tắt.                                                                              | Pop-up blocking is off.                                                                                              |
| Chặn quảng cáo đang tắt.                                                                                   | Ad blocking is off.                                                                                                  |

### Settings: sites

| Vietnamese                                                                             | English                                                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Shield không chặn gì trên các trang này và mọi tên miền con của chúng.                 | Shield blocks nothing on these sites and their subdomains.                                             |
| Bật lại                                                                                | Turn back on                                                                                           |
| Bật lại trên {site} *                                                                  | Turn back on: {site} *                                                                                 |
| Đã bật lại trên {site} *                                                               | Turned back on for {site} *                                                                            |
| Không có trang nào đang tắt                                                            | No sites are turned off                                                                                |
| Để tắt ở một trang, hãy mở trang đó, bấm biểu tượng Shield rồi gạt công tắc của trang. | To turn Shield off for a site, open the site, select the Shield icon and use the switch for that site. |

### Settings: lists

| Vietnamese                                                                             | English                                                                                |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Danh sách đi kèm Shield và chỉ đổi khi bạn cài phiên bản mới.                          | The lists come with Shield and change only when you install a new version.             |
| Quảng cáo và cửa sổ bật lên quốc tế                                                    | International ads and pop-ups                                                          |
| Trang web Việt Nam                                                                     | Vietnamese sites                                                                       |
| Phiên bản {v}, ngày {date}                                                             | Version {v}, {date}                                                                    |
| Giấy phép: {lic}                                                                       | License: {lic}                                                                         |
| Nguồn của {name}                                                                       | Source of {name}                                                                       |
| Danh sách đã {days} ngày chưa cập nhật                                                 | The lists are {days} days old                                                          |
| Shield vẫn chặn, nhưng quảng cáo mới có thể lọt qua. Hãy cài phiên bản Shield mới hơn. | Shield still blocks, but newer ads may get through. Install a newer version of Shield. |
| Không tải được                                                                         | Did not load                                                                           |
| Phần cửa sổ bật lên không tải được                                                     | Pop-up rules did not load                                                              |

### Settings: about

| Vietnamese                                                                                                 | English                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Quyền riêng tư                                                                                             | Privacy                                                                                                                    |
| Shield không gửi dữ liệu nào ra khỏi máy này.                                                              | Shield sends no data from this device.                                                                                     |
| Shield chỉ lưu các cài đặt của bạn, tên những trang bạn đã tắt, thời điểm cài đặt và lần bật tắt gần nhất. | Shield stores only your settings, the names of the sites you turned off, and the times it was installed and last switched. |
| Địa chỉ các cửa sổ đã chặn được xóa khi bạn đóng trình duyệt.                                              | Addresses of blocked windows are gone when you close the browser.                                                          |
| Giới thiệu                                                                                                 | About                                                                                                                      |
| Phiên bản {v}                                                                                              | Version {v}                                                                                                                |
| Phần mềm nguồn mở, giấy phép GPL-3.0                                                                       | Open source, GPL-3.0 license                                                                                               |
