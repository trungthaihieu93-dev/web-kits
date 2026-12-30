## Purpose

Say what the popup and the icon show in each state, and how pause, sites and the first run behave.

## ADDED Requirements

### Requirement: One state at a time

The popup SHALL show exactly one state. If several apply, the first of the scenarios below wins.

#### Scenario: Cannot run here

- **WHEN** Browser pages, extension stores, other non-web addresses
- **THEN** the popup shows: "Cannot run on this page", no count
- **AND** the user can: Master switch, settings

#### Scenario: Problem

- **WHEN** Rules failed to load, or the browser limits the extension's access to this site
- **THEN** the popup shows: What is not working, in one sentence; never shown as "on"
- **AND** the user can: Settings; how to restore access; "Open anyway" while pop-ups are confirmed to be blocked (proposed)

#### Scenario: Empty ad boxes are not being hidden

- **WHEN** hiding should be on for the page and the browser has not taken the part that does it, while ad blocking works
- **THEN** the popup shows: "Empty ad boxes are not being hidden", "Ads are still being blocked." only when that is confirmed, and "The part that hides them did not load. Close and reopen the browser; if this stays, install Shield again." (proposed)
- **AND** if ads are not being blocked either, it shows only the problem with ads
- **AND** it does not show this while the extension is off, paused, off for the site, or ads are off
- **AND** the user can use the same controls as in "On", and "Reload page" is offered when the open page needs it (proposed)
- **AND** it is never shown as "on", and the icon shows no number

#### Scenario: A hiding failure never stops a change

- **WHEN** the browser does not take the part that hides, and the user turns on everywhere, for this site or ads, ends a pause, turns off, pauses or turns a site off
- **THEN** the choice is kept, ads are blocked where it says so, and nothing is hidden on a page loaded afterwards where the extension is off (proposed)
- **AND** if the choice cannot be stored or the ad rules cannot be applied, the change is taken back

#### Scenario: Hiding works again

- **WHEN** the browser takes the part that hides again
- **THEN** the problem is no longer shown (proposed)

#### Scenario: Off

- **WHEN** Master switch off
- **THEN** the popup shows: "Off everywhere"
- **AND** the user can: Turn on

#### Scenario: Paused

- **WHEN** Pause was pressed
- **THEN** the popup shows: "Paused until 14:30", everywhere
- **AND** the user can: Resume now

#### Scenario: Off for this site

- **WHEN** Site switch off
- **THEN** the popup shows: "Off on example.com"
- **AND** the user can: Turn on for this site

#### Scenario: On

- **WHEN** Otherwise
- **THEN** the popup shows: Site name, ads blocked and pop-ups blocked on this page
- **AND** the user can: All controls

#### Scenario: Criterion 6

- **WHEN** Each state above is brought about; "problem" once with the ad rules failing, once with the pop-up guard failing, once with limited site access; "off" also during a pause
- **THEN** it passes if: The popup shows that state and names the failing part; off and on again during a pause gives on; blocking behaves accordingly after a reload
- **Proof:** Video

### Requirement: Popup controls and partial states

In the On state the popup SHALL offer all its controls, and in any other state the ones that state allows. It SHALL say which part is off, or in a problem what is not working.

#### Scenario: Controls

- **WHEN** the popup is open
- **THEN** **Popup controls:** master switch, switch for this site, ads switch, pop-ups switch, pause, link to settings, list of pop-ups blocked on this page with "Open anyway".

#### Scenario: On, partly

- **WHEN** only ads or only pop-ups are enabled
- **THEN** **On, partly:** with only ads or only pop-ups enabled, the popup says which one is off. With both off it says nothing is being blocked.

#### Scenario: A problem names the part

- **WHEN** something fails
- **THEN** **Problem names the part that fails** (proposed): ads, pop-ups or both. If the other part is confirmed to work, the popup says so in the same place. If that is not known, it does not claim it.

#### Scenario: Limited site access

- **WHEN** the browser limits access to the site
- **THEN** **Limited site access:** the popup always gives written steps to restore it. A button to the browser's page for the extension is an extra, shown only where it has been tested to work; on Edge for Android the written steps are enough (proposed).

### Requirement: Count on the icon

While the extension is on for the page and has a count above zero, the number on the icon SHALL be the sum of the two counts in the popup, and otherwise the icon SHALL show no number (proposed).

#### Scenario: Number on the icon

- **WHEN** the extension is on
- **THEN** **Number on the icon** (proposed): ads and pop-ups blocked on this page, added together, so it equals the sum of the two counts in the popup. No number at zero, when the count is not available, or in any state other than on.

#### Scenario: Zero blocked

- **WHEN** nothing is blocked on the page
- **THEN** **Zero blocked** is normal and is not an error. The popup calls it normal only for a page known to have been blocked ever since it was loaded.

### Requirement: Pause and off

Pause SHALL last 30 minutes and end by itself, and off SHALL stay until changed.

#### Scenario: Pause

- **WHEN** the user pauses or turns off
- **THEN** **Pause** lasts 30 minutes, one fixed length, ends by itself and survives a browser restart. "Off" stays until changed. Turning off and on again keeps the ads, pop-ups and site choices. Turning off during a pause ends the pause, so turning on again means on (proposed).

#### Scenario: Criterion 8

- **WHEN** Pause, then restart the browser before it ends
- **THEN** it passes if: Still paused with the same end time; blocking returns within 1 minute after it, without a click
- **Proof:** Video

### Requirement: No reload by itself

The popup MUST NOT reload a page by itself.

#### Scenario: After a change

- **WHEN** a change needs a reload
- **THEN** **After a change** that needs a reload, the popup offers "Reload page". It never reloads by itself: a form could be lost.

### Requirement: Reload is offered until the page is loaded again

A page loaded before the current blocking choice applied to it SHALL get "Reload page", also after the popup is closed and opened again, until the page is reloaded or left.

#### Scenario: Which changes

- **WHEN** the extension is installed, ads, the site, the master switch or the pause change in either direction, or a pause ends by itself
- **THEN** a page loaded before that shows "Reload to apply the change", or "Reload to block ads on this page" when it was open before installation, and the warning about unsent text

#### Scenario: Changed back

- **WHEN** the choice is switched back before the page is loaded again
- **THEN** no reload is offered, and zero blocked is not called normal

#### Scenario: Load time not known

- **WHEN** the browser does not say when the page was loaded
- **THEN** zero blocked reads only "Nothing blocked on this page so far." and a reload is offered only for a change made in the open popup

#### Scenario: A page older than the record

- **WHEN** the browser or the extension was restarted, or the extension was turned off and on in the browser's list, and the page was loaded before that
- **THEN** it may get no reload offer, or a change made in the popup may offer a reload it does not need; zero blocked is never called normal. Criterion 16 does not cover such a page. A page loaded afterwards is judged as usual

#### Scenario: Criterion 16

- **WHEN** test page with 10 listed ads, (a) open before installation, (b) "Block ads" turned off, page reloaded, turned on again; the popup is closed and opened again
- **THEN** it passes if: The popup offers "Reload page" and does not call the page normal; after the reload 10 of 10 are blocked and the offer is gone
- **Proof:** Video

### Requirement: A site is its registrable domain

"Off for this site" SHALL cover the registrable domain with its subdomains.

#### Scenario: What a site is

- **WHEN** a site is turned off
- **THEN** **A site** is the registrable domain with its subdomains (`24h.com.vn`, not `com.vn`).

#### Scenario: Criterion 7

- **WHEN** "Off for this site" on `a.example.com.vn`
- **THEN** it passes if: Also off on `b.example.com.vn`; still on for `other.com.vn`; kept after a browser restart
- **Proof:** Video

### Requirement: First run

After installation the extension SHALL be on, with ads and pop-ups enabled, and SHALL explain itself once, when the popup is first opened.

#### Scenario: First opening

- **WHEN** the popup is opened for the first time
- **THEN** **First run:** on, with ads and pop-ups enabled. The first opening of the popup explains in two sentences what it does and that nothing leaves the device. No tab opens after installation (proposed). If the first opening is on a page where the extension cannot run, the explanation appears there and counts as the one time (proposed).

#### Scenario: Criterion 9

- **WHEN** Fresh installation
- **THEN** it passes if: On, no tab opens, explanation appears once only
- **Proof:** Video
