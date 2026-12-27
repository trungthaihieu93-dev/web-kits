## Purpose

Say which windows opened by a page are kept from staying open and which keep working.

## ADDED Requirements

### Requirement: Unwanted windows do not stay open

With the extension on for the site and pop-ups enabled, a tab or window opened **by the page** MUST NOT stay open when one of the rules below is true. The windows of "Wanted windows keep working" are closed by rule 1 only.

#### Scenario: Rule 1

- **WHEN** the page opens a window that a list names
- **THEN** Its address matches a pop-up rule or a blocked host of an enabled list, even after a click.

#### Scenario: Rule 2

- **WHEN** the page opens a window without the user
- **THEN** The user did not click, tap or press a key for it.

#### Scenario: Rule 3

- **WHEN** one click opens more than one window
- **THEN** It is the second or later window from the same click.

#### Scenario: Rule 4

- **WHEN** a click on no visible control opens another site
- **THEN** The click landed on something that is not a visible link, button or form control (empty space, an invisible layer) and the address belongs to another site.

#### Scenario: Rule 4 guesses wrong

- **WHEN** rule 4 blocks a window
- **THEN** Rule 4 is a guess about intent and can be wrong. It is accepted because every blocked window is counted, listed in the popup and can be opened from there. Ad layers inside a page are hidden only when a list names them; the extension does not guess at them. A click that sends the _current_ tab to an ad is not covered in this version.

#### Scenario: Criterion 4

- **WHEN** Test page, one attempt for each of unwanted rules 1 to 4, five times each
- **THEN** it passes if: 20 of 20 windows do not stay open; the popup lists them; "Open anyway" opens the chosen one
- **Proof:** Video

### Requirement: Wanted windows keep working

The extension MUST keep these windows working, unless rule 1 applies.

#### Scenario: A visible link or button

- **WHEN** one window is opened from a visible link or button
- **THEN** One window from a visible link or button, whatever its address.

#### Scenario: Opened through the browser

- **WHEN** the user opens a tab through the browser
- **THEN** Tabs the user opens through the browser: middle click, Ctrl+click, context menu, or from another application.

#### Scenario: Sign-in

- **WHEN** a sign-in window opens
- **THEN** Sign-in windows of Google, Facebook and Microsoft. Google's button uses a pop-up window by default ([Google](https://developers.google.com/identity/gsi/web/reference/js-reference)); Microsoft's library offers pop-up and redirect ([Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-spa-sign-in)).

#### Scenario: Payment and bank

- **WHEN** a payment or bank window opens
- **THEN** Payment and bank windows. PayPal tries a pop-up first ([PayPal](https://developer.paypal.com/sdk/js/reference/)).

#### Scenario: Empty at first

- **WHEN** a window opens empty
- **THEN** A window that opens empty and gets its address later. It is judged when the address is known and never closed while empty.

#### Scenario: Criterion 5

- **WHEN** Test page, one attempt for each "keep working" case, five times each
- **THEN** it passes if: Every window stays open and usable, including one that is empty for 5 seconds
- **Proof:** Video
