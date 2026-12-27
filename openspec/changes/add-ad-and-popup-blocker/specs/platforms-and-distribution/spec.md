## Purpose

Say how Edge on Android is tested and what a build must contain before it is handed out.

## ADDED Requirements

### Requirement: Edge on Android is tested

The extension SHALL be tested on Edge for Android once a device is available.

#### Scenario: How it is tested

- **WHEN** a device is available
- **THEN** **How it is tested,** once a device is available. Install Edge Canary on an Android device. Settings → About → tap the version number, then Developer menu → "Extension install by crx" ([issue 732](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/732): Microsoft confirms the method, a developer describes the menu). Inspect it from a computer over USB with `edge://inspect` ([Microsoft](https://learn.microsoft.com/en-us/microsoft-edge/devtools/remote-debugging/)). The key that signs the CRX file is a secret and never enters the repository.

#### Scenario: Known limits

- **WHEN** code is written for Android
- **THEN** **Known limits.** Every API needed here is listed for Android; the `windows` API is not ([API support](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)), so the extension must not depend on it. In sideloaded extensions `runtime.id` is missing ([issue 582](https://github.com/microsoft/MicrosoftEdge-Extensions/issues/582)).

#### Scenario: Criterion 13

- **WHEN** **Waits for a device.** Edge Canary on an Android 11+ device, sideloaded
- **THEN** it passes if: Criteria 2 to 9 pass; popup and settings usable at 360 px; settings open
- **Proof:** Screen recording

### Requirement: License texts ship with the builds

The GPL-3.0 license text and the third-party notices MUST be in both builds before anything is handed to a tester or a store.

#### Scenario: A build is handed out

- **WHEN** a Chrome or Edge build is to be given to a tester or a store
- **THEN** it contains the GPL-3.0 license text and the third-party notices
