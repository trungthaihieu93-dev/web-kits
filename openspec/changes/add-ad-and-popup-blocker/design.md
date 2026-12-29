# Design notes

The look of the popup and settings page is in [`.design/extension.md`](../../../.design/extension.md).

## Edge on Android

**How a user gets it.** Microsoft's answers in its public issue tracker are the best source found; it says there is no end-user documentation.

- Extensions published on Edge Add-ons can be installed from Menu → Extensions → Search extensions, with Edge 145+ on Android 11+ ([issue 959, 2026-12-10 and 12-16](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/959)).
- An earlier answer required an application form and test cases ([issue 529, 2026-03-16](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/529)). The newer one limits a selection process to the built-in default list. The newer answer is used here.
- An extension Microsoft has not validated for mobile shows a warning, and one developer has waited more than a month for validation ([issue 938](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/938)).
- **Consequence:** without publishing to Edge Add-ons, ordinary Android users have no supported way to install it. This is accepted: in this version Android is only tested. Publishing on Edge Add-ons is decided after the desktop version works.

## Lists to rules

Decided while building slice 1, and measured on EasyList 202612270814 and ABPVN
20261226221057190:

- **Lists are committed** in `apps/shield/lists` and pinned by sha256, so a
  build downloads nothing.
- **One ruleset** holds both lists. Exceptions apply across the lists, and rules
  of both lists can join.
- **Joining** covers block, allow and other rules whose URL filter is exactly
  `||host^` and whose action, priority and other conditions are equal. An IP
  address is not joined, because `requestDomains` matches names.
- **Measured:** 86,981 list rules give 4,208 static rules, 7 of them with a
  regular expression. Chrome and Edge 159 hold all 4,208 without a warning.
- **Regular expressions** are checked with `@adguard/re2-wasm`, without which
  the converter rejects every one of them. With it, 14 remain that are too large
  for the browser.
- **Skipped request rules,** so these requests are treated as if the rule were
  not there: 14 regular expressions too large for the browser, 15 redirects to
  a file the extension would have to hold, and one `$csp` exception. Hiding
  rules and their exceptions wait for slice 4.
- **Pop-up rules** are written to `popup-rules.json` for the pop-up guard of
  slice 5, with their exceptions and any `$all` rule. A pop-up rule that also
  names a request type, such as `$document,popup`, becomes a request rule too;
  8 lines do. A rule that `$badfilter` cancels reaches neither.
- **The ruleset ships in both builds,** with `LICENSE` and the notices, and
  the build checks its permissions.

## Blocking ads

Decided while building slice 2, and tried on Chrome and Edge 159:

- **The stored choice is the truth.** The browser keeps enabled rulesets across
  restarts and drops them on an extension update, so the worker applies the
  choice when it starts.
- **The number on the icon is the browser's own count**, with no permission
  beyond the table. The popup reads the matches of the page and leaves out every
  rule that does not block.
- **Notices are written from the modules in the build,** so a new dependency
  cannot be left out.
- **Rules that add a header are left out:** 8 `$csp` rules, 2 of EasyList and
  6 of ABPVN. The browser counts their matches on the icon, the site's own
  images and scripts among them, so the icon would not equal the popup. The
  sites they name lose those limits on what they may load or run. The build
  report names each.
- **Known limit: the popup can ask for the count 20 times in ten minutes.** The
  browser's quota on `getMatchedRules` covers it. From the next opening the
  popup says the ads could not be counted, while the icon keeps its number,
  which differs from the approved design. No cheap fix is known.
- **A reload is offered only when blocking was turned on or off,** and an offer
  stays while the popup is open and no change fails.
- **Waiting for slice 3:** the registrable domain as the site name (the host
  name is shown), and the state for limited site access.

## Risks

- **Pop-up rule 4 blocks something wanted.** Reduced by "Open anyway" and the site switch; criterion 5 guards the known cases.
- **Lists age** between builds, and Vietnamese ad and film sites change address often.
- **Another blocker is installed.** Only 30,000 static rules are guaranteed to each extension; beyond that they share a common pool. The budget stays under the guarantee.
- **Edge on Android changes quickly** and is documented mostly in issues.
