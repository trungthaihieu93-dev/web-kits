# Design notes

The look of the popup and settings page is in [`.design/extension.md`](../../../.design/extension.md).

## Edge on Android

**How a user gets it.** Microsoft's answers in its public issue tracker are the best source found; it says there is no end-user documentation.

- Extensions published on Edge Add-ons can be installed from Menu → Extensions → Search extensions, with Edge 145+ on Android 11+ ([issue 959, 2026-12-10 and 12-16](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/959)).
- An earlier answer required an application form and test cases ([issue 529, 2026-03-16](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/529)). The newer one limits a selection process to the built-in default list. The newer answer is used here.
- An extension Microsoft has not validated for mobile shows a warning, and one developer has waited more than a month for validation ([issue 938](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/938)).
- **Consequence:** without publishing to Edge Add-ons, ordinary Android users have no supported way to install it. This is accepted: in this version Android is only tested. Publishing on Edge Add-ons is decided after the desktop version works.

## Risks

- **Pop-up rule 4 blocks something wanted.** Reduced by "Open anyway" and the site switch; criterion 5 guards the known cases.
- **Lists age** between builds, and Vietnamese ad and film sites change address often.
- **Another blocker is installed.** Only 30,000 static rules are guaranteed to each extension; beyond that they share a common pool. The budget stays under the guarantee.
- **Edge on Android changes quickly** and is documented mostly in issues.
