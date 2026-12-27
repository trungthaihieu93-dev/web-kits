# Design

How the repository is laid out and how what it builds should look. The rules
are in [`.principles/`](../.principles/README.md); behavior is specified in
[`openspec/`](../openspec).

## Layout

`apps/shield` is a WXT extension (Manifest V3) that shows a React popup. It
takes its components from `packages/ui`, which exports TypeScript and CSS
source with no build step of its own, so whatever uses it has to be built by
Vite. Turbo runs the build and type check across the workspaces.

## Pages

| Page                         | Holds                                                                   |
| ---------------------------- | ----------------------------------------------------------------------- |
| [extension.md](extension.md) | Approved design of the popup and settings page of Shield. Not built yet |
