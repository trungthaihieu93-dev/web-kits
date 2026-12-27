## Purpose

Say which filter lists the extension is built from and how they become its rules.

## ADDED Requirements

### Requirement: Pinned filter lists

The build SHALL turn pinned versions of EasyList and ABPVN into the rules of the extension.

#### Scenario: EasyList

- **WHEN** the rules are built
- **THEN** they include [EasyList](https://easylist.to/easylist/easylist.txt), which covers: International ads, pop-up hosts
- **AND** its license is [GPLv3+ or CC BY-SA 3.0+](https://easylist.to/pages/licence.html), naming its authors
- **AND** measured: 60,837 network rules, of which 2,767 for pop-ups; 24,976 hiding rules

#### Scenario: ABPVN

- **WHEN** the rules are built
- **THEN** they include [ABPVN](https://github.com/abpvn/abpvn), which covers: Vietnamese sites
- **AND** its license is [GPLv3](https://github.com/abpvn/abpvn/blob/master/LICENSE)
- **AND** measured: 416 network and 689 hiding rules; last list build 2026-12-26

#### Scenario: Coverage of Vietnamese sites

- **WHEN** coverage is judged
- **THEN** ABPVN names all six Vietnamese news sites listed in the ad-blocking spec; EasyList names one of them. That shows coverage exists, not that it is complete. [hostsVN](https://github.com/bigdargon/hostsVN) (MIT) is a possible addition if ABPVN proves thin. EasyPrivacy (57,249 rules) is about trackers, which this version does not block, and is left out.

#### Scenario: Updates

- **WHEN** a list changes
- **THEN** **Updates:** lists are fixed at build time. A weekly job (proposed) opens a pull request with the new versions and rule counts. Users get new lists only with a new build of the extension, never by a download in the background.

### Requirement: Rule budget

The build MUST join rules that differ only by host and MUST fail above 20,000 static rules (proposed).

#### Scenario: What the browser guarantees

- **WHEN** both lists are converted
- **THEN** the result fits these limits:

**Rule budget.** The browser guarantees 30,000 static rules, 50 enabled rulesets and 1,000 regular-expression rules ([limits](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#property-GUARANTEED_MINIMUM_STATIC_RULES)).

| Both lists together, measured with `@adguard/dnr-converter` 3.0.1 | Rules                                        |
| ----------------------------------------------------------------- | -------------------------------------------- |
| Converted as they are                                             | 58,251: **over the guarantee**               |
| After joining rules that differ only by host                      | 4,104 (counted, not yet loaded in a browser) |

#### Scenario: Joining

- **WHEN** the rules are built
- **THEN** Joining is therefore required. uBlock Origin Lite publishes EasyList in this form, with [3,772 rules](https://github.com/uBlockOrigin/uBOL-home/blob/main/chromium/rulesets/main/easylist.json), one of them holding 50,325 hosts.

#### Scenario: Growth

- **WHEN** the rules are built
- **THEN** The build fails above 20,000 static rules (proposed), which leaves room for growth.

#### Scenario: Criterion 1

- **WHEN** The build runs on the pinned lists
- **THEN** it passes if: At most 20,000 static and 1,000 regular-expression rules; both browsers load them without a rule error; skipped rules are reported by type; all pop-up rules reach the pop-up guard or are named as skipped
- **Proof:** Command-line video

### Requirement: Pop-up rules have their own path

The build SHALL report every skipped rule by type and SHALL give the pop-up rules to the pop-up guard separately.

#### Scenario: A converter without pop-up support

- **WHEN** the converter of the request rules does not support pop-up rules
- **THEN** **Pop-up rules need their own path.** This converter does not support them ([its README](https://github.com/AdguardTeam/tsurlfilter/tree/master/packages/dnr-converter)). In the test it dropped all 2,767 pop-up rules of EasyList, plus 28 others. The build must report every skipped rule by type, and the pop-up guard must receive the pop-up rules separately.

### Requirement: Lists stay inside the GPL extension

The converter, the lists and the generated rules MUST stay inside the GPL-3.0 extension.

#### Scenario: License of the converter

- **WHEN** a converter is chosen
- **THEN** **License of the converter:** both converters found are GPL-3.0 ([AdGuard](https://github.com/AdguardTeam/tsurlfilter), [eyeo](https://www.npmjs.com/package/@eyeo/abp2dnr)). To keep the shared packages MIT, the converter, the lists and the generated rules stay inside the GPL-3.0 extension (decided; not legal advice).
