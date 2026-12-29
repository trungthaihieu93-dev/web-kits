---

title: Try Shield
description: Build the extension, load it in Chrome or Edge, and what it does not block yet
---

Shield blocks the ads named in EasyList and ABPVN. It is not in a browser
store, so you build it and load the folder yourself.

## Build it

You need [Bun](https://bun.sh) 1.5.0, Node.js 24.22.1 or later in the 24 line,
and Git.

```sh
git clone https://github.com/trungthaihieu93-dev/web-kits.git
cd web-kits
bun install --frozen-lockfile
bun run build
```

The install downloads the dependencies. The build uses no network: the filter
lists are in the repository.

## Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**, at the top right.
3. Choose **Load unpacked** and select the folder
   `apps/shield/.output/chrome-mv3` inside `web-kits`.

## Load it in Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder
   `apps/shield/.output/edge-mv3` inside `web-kits`.

## Use it

Pin Shield from the extensions button of the toolbar. The number on its icon is
the ads blocked on the page, and a click shows the same number with two
switches: **Block ads** and **Shield on everywhere**. After a switch, reload the
page to see the difference.

The browser loads the extension from the folder, so keep the folder. After a new
build, press the reload button of Shield on the extensions page. Your switches
are kept.

## What it does not block or do yet

- Pop-ups, pop-unders and tabs that open by themselves.
- The empty boxes that blocked ads leave, and ads that are only hidden by a
  rule of a list.
- Ads that a site serves as part of its own pages, such as ads in YouTube
  videos.
- Trackers that show no ads.
- 8 list rules that limit what a few sites may load or run, because their
  matches would be counted as blocked ads. The build report names them.
- The list rules the build skips: 15 redirects and 14 regular expressions that
  are too large for the browser.
- There is no switch for one site, no pause, no settings page and no
  Vietnamese.
- It does not notice when the browser limits its access to a site. If you set
  **Site access** of Shield to anything but **On all sites**, nothing may be
  blocked there while the popup says otherwise.
- The browser lets the popup ask for the count 20 times in ten minutes. After
  that the popup says the ads on the page could not be counted, while the icon
  keeps its number.
