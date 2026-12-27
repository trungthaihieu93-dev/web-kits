# Privacy

## No network request from the extension

**Rule.** The extension makes no network request of its own: no telemetry, no
remote code, fonts or images, and no list download in the background.

**Why.** It runs on every site the user visits. "Nothing leaves the device" has
to be true.

**Checked by.** Review. `apps/shield/wxt.config.ts` turns off the module
preload polyfill, which would call `fetch()`.
