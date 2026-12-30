---

title: Try Shield
description: Build the extension, load it in Chrome or Edge, and what it does not block yet
---

Shield blocks the ads named in EasyList and ABPVN and hides the boxes they
leave. It is not in a browser store, so you build it and load the folder
yourself.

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
the ad requests blocked on the page, and a click shows the same number with these
controls:

- **Block on** a site. A site is its registrable domain with its subdomains, so
  turning off `a.example.com.vn` also turns off `b.example.com.vn` and leaves
  `other.com.vn` blocked. An IP address or `localhost` is a site of its own.
- **Block ads**. It covers the boxes too.
- **Shield on everywhere**.
- **Pause for 30 minutes**. Blocking stops on every site and starts again by
  itself, also after the browser was closed in between.

Boxes are hidden by the hiding rules of the same two lists, wherever ads are
blocked: not with **Block ads** or Shield off, not during a pause, and not on a
page of a site that is off or in its frames. A frame from a site that is off,
on a page of another site, keeps its boxes. A list can also say that hiding is
off on a site, or for one kind of box there, and Shield follows it.

A change shows on a page once it is loaded again. Until then the popup offers
**Reload page**, also when you open it again, and it goes when you switch the
choice back. It offers the same for a page that was open before you installed
Shield. It cannot always tell: after a restart of the browser or of Shield, or
after you turned Shield off and on in the list of extensions, it may offer no
reload for an older page, or offer a reload the page does not need.
Shield never reloads a page by itself. Sites that are off stay
off until you open one and choose **Turn on for this site**. Where a site that
is off covers a name of its own, such as `app.localhost` under `localhost`,
the popup there names the wider site, and turning it on turns that one on.

The browser loads the extension from the folder, so keep the folder. After a new
build, press the reload button of Shield on the extensions page. Your switches,
your sites and a pause are kept.

## If the browser limits Shield

If you set **Site access** of Shield to anything but **On all sites**, the popup
says on the sites it may not reach that it is limited there, and how to change
that. With **On click**, the browser may answer your first click on
the icon itself and ask you to reload the page. After that reload Shield can
block on that tab for as long as you stay on the site, and the popup still says
that the browser limits it.

## What you may see on a site

- Some sites ask you to turn the blocker off.
- Some move their ads to addresses the lists do not know, so those ads show.
- Some videos need a click to start.
- A box can show for a moment before it is hidden.
- A box that no rule of the lists names stays. A rule can also hide something
  you wanted; turning Shield off for the site brings it back.

## What it does not block or do yet

- Pop-ups, pop-unders and tabs that open by themselves.
- Boxes that only a rule Shield cannot use would hide. Some hiding rules of the
  lists are not applied, such as those written in the extended syntax of other
  blockers. The report of the build names them by kind and counts them.
- Ads that a site serves as part of its own pages, such as ads in YouTube
  videos.
- Trackers that show no ads.
- 8 list rules that limit what a few sites may load or run, because their
  matches would be counted as blocked ads. The build report names them.
- The list rules the build skips: 15 redirects and 14 regular expressions that
  are too large for the browser.
- There is no settings page, so there is no list of the sites you turned off,
  and no Vietnamese.
- The browser lets the popup ask for the count 20 times in ten minutes. After
  that the popup says the ads on the page could not be counted, while the icon
  keeps its number.
