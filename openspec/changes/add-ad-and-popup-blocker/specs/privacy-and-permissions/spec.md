## Purpose

Say which permissions the extension requests and what never leaves the device.

## ADDED Requirements

### Requirement: Only these permissions

The built extension MUST request exactly the permissions of the table below.

#### Scenario: The permission table

- **WHEN** the manifest is built
- **THEN** it requests these permissions:

| Permission                            | Reason                                                                                                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access to `http` and `https` sites    | Hide ad boxes and judge new windows on any site. This is the broad one, and the browser says so at installation                                                                             |
| `declarativeNetRequestWithHostAccess` | Block requests without reading them. Chrome advises this form when site access is already held ([Chrome](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest)) |
| `scripting`                           | Add the hiding and pop-up code only where the extension is on, and read when the page of a tab was loaded                                                                                   |
| `storage`                             | Keep settings on the device                                                                                                                                                                 |
| `alarms`                              | End a pause                                                                                                                                                                                 |
| `activeTab`                           | Read how many rules matched on this page when the popup opens ([getMatchedRules](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#method-getMatchedRules))  |

- **Not requested:** `tabs`, `webRequest`, `userScripts`, `notifications`; `webNavigation`, which adds the warning "Read your browsing history" ([permission list](https://developer.chrome.com/docs/extensions/reference/permissions-list)); and `declarativeNetRequestFeedback`, which is ignored in store installs. A permission added later needs its reason in this table.

#### Scenario: Criterion 11

- **WHEN** The built manifest is compared with the permission table
- **THEN** it passes if: Exactly the same permissions
- **Proof:** Command-line video

### Requirement: Nothing leaves the device

The extension MUST NOT make a network request of its own.

#### Scenario: Privacy

- **WHEN** the extension is used
- **THEN** **Privacy:** the extension makes no network request of its own. Addresses of blocked windows stay in memory and are gone when the browser closes. The only site names stored are those the user turned off. A record of when blocking switched, which names them too, stays in memory until the browser closes; on the device are only two times, of installation and of the last switch, the latter with whether ads were blocked from then on, and no site name beside them.

#### Scenario: Criterion 10

- **WHEN** 15 minutes of use, with network recording of the extension itself
- **THEN** it passes if: No request made by the extension; stored data holds only settings, turned-off sites, and the times of installation and last switch, the latter with a yes/no: whether ads were blocked from then on; no site name beside them
- **Proof:** Video of the recording
