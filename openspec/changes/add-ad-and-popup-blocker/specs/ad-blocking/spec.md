## Purpose

Say what happens to listed ads, their empty boxes and the time a page takes to load.

## ADDED Requirements

### Requirement: Listed ads are blocked

With the extension on for the site and ads enabled, the extension SHALL stop listed ads from loading and SHALL leave ordinary requests alone.

#### Scenario: Test pages

- **WHEN** a criterion is checked
- **THEN** "Test pages" are small pages in the repository that imitate each case, so results do not depend on changing websites. Unless noted, each criterion holds on Chrome and Edge on a computer. Proof is a video of the running browser unless another is named.

#### Scenario: Criterion 2

- **WHEN** On, test page with 10 listed ad requests and 10 ordinary ones
- **THEN** it passes if: 10 ad requests blocked, 10 ordinary ones load, popup says 10 ad requests; with 2 pop-ups blocked as well (from slice 5 on), the icon says 12
- **Proof:** Video

### Requirement: Empty ad boxes are hidden

With the extension on for the site and ads enabled, the extension SHALL hide the boxes of listed ads without changing other content.

#### Scenario: Where nothing is hidden

- **WHEN** the extension is off everywhere, ads are off, the pause runs, or the page's site is off
- **THEN** a page loaded then has nothing hidden, in it or in its frames

#### Scenario: A page of a site that is off

- **WHEN** a page of a site that is off has a frame from a site that is on
- **THEN** nothing is blocked or hidden, in that frame or any other

#### Scenario: A frame of a site that is off

- **WHEN** a frame of a site that is off is on a page of a site that is on
- **THEN** its ads are blocked and its empty boxes stay: an accepted limit, which criterion 3 does not cover (proposed)

#### Scenario: A page loaded ahead

- **WHEN** the browser prerenders a page while another is on screen
- **THEN** what is hidden in it goes by its own site, not by the page on screen

#### Scenario: Exceptions of the lists

- **WHEN** a list excepts a selector on a site, or turns hiding off on a page
- **THEN** the exception wins over every rule it covers, on that page and in its frames

#### Scenario: Rules that cannot be used

- **WHEN** the build meets a hiding rule in the extended syntax of another blocker, one that sets a style, or a selector a browser does not take
- **THEN** it is skipped and counted by type, and every other rule still holds

#### Scenario: Criterion 3

- **WHEN** On, test page with listed ad boxes
- **THEN** it passes if: Boxes take no space, other content is unchanged
- **Proof:** Video

### Requirement: Page load stays fast

The extension SHALL add at most 100 ms to the median load time of the ordinary ad-box test page (proposed). A heavy page is measured as a stress test and does not decide pass or fail by itself.

Which page decides was made clear on 2026-12-30, after the first measurements.

#### Scenario: Criterion 12

- **WHEN** the ordinary ad-box test page is loaded 20 times with and 20 times without the extension, alternating, on a quiet computer, and the same is done on the heavy page
- **THEN** it passes if: on the ordinary page the median load time grows by at most 100 ms (proposed)
- **AND** growth above 100 ms on the heavy page is shown, and the owner decides before the merge
- **AND** a run counts only if two sets of 20 loads without the extension have medians at most 30 ms apart (proposed)
- **Proof:** Table of measurements, with the CPU load

### Requirement: Public pages are observed

The extension SHALL be tried on public pages, extension on and then off, as a dated observation.

#### Scenario: Criterion 14

- **WHEN** Public pages below, extension on, then off
- **THEN** it passes if: Ads: fewer visible ads than when off and the page stays readable. Work: the sign-in or payment window opens and stays
- **Proof:** Video and a dated result table

#### Scenario: The starting set of public pages

- **WHEN** criterion 14 is checked
- **THEN** these pages are used:

**Public pages for criterion 14** (the starting set; sites change, so this is a dated observation and does not block a merge):

- Ads: [adblock-tester.com](https://adblock-tester.com/), [canyoublockit.com](https://canyoublockit.com/), vnexpress.net, tuoitre.vn, thanhnien.vn, dantri.com.vn, 24h.com.vn, kenh14.vn.
- Pop-ups: [webbrowsertools.com/popup-blocker](https://webbrowsertools.com/popup-blocker/) and the pop-under test of canyoublockit.com.
- Sign-in: stackoverflow.com and canva.com with Google, Facebook or Microsoft. Stop at the provider's window; no account is used.
- Payment and bank: [checkout.stripe.dev](https://checkout.stripe.dev/), [VNPAY sandbox](https://sandbox.vnpayment.vn/apis/), techcombank.com. No real payment or bank login.
