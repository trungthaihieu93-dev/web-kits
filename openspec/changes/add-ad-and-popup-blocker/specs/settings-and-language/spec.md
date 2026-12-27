## Purpose

Say what the settings page holds, which languages are used and how it works on a phone.

## ADDED Requirements

### Requirement: Settings page

The extension SHALL have a settings page.

#### Scenario: Contents and states

- **WHEN** the settings page is open
- **THEN** **Settings page:** the same three switches, sites that are off (remove one, empty state), each list with version, date, source and license, a notice when lists are older than 30 days (proposed), privacy statement, extension version. States: normal, empty, problem.

### Requirement: Two languages

The popup and settings SHALL be in Vietnamese or English, following the browser, and in English for any other browser language (proposed).

#### Scenario: Language of the browser

- **WHEN** the browser has a language
- **THEN** **Language:** Vietnamese and English, following the browser. Any other browser language shows English (proposed).

#### Scenario: Criterion 15

- **WHEN** Browser set to Vietnamese, then English, then a third language
- **THEN** it passes if: Every text in the popup and settings is Vietnamese, then English, then English; none is missing or cut off
- **Proof:** Video

### Requirement: Usable on a phone

On a phone, everything SHALL work at 360 px width by touch.

#### Scenario: On a phone

- **WHEN** the extension is used on a phone
- **THEN** **On a phone** everything works at 360 px width by touch. Settings open as an ordinary tab, because the standard call does nothing on Edge for Android ([issue 578](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/578)) and the browser offers no link to them ([981](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/981)).
