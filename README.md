# sibipro/excalidraw

Inkfinity consumes the five tarballs attached to [Sibi’s GitHub releases](https://github.com/sibipro/excalidraw/releases). The default branch, `main`, continues the classic-toolbar 1.16 line with Sibi’s gradient support. The `master` branch preserves the radial-only editor history.

Merge changes and version bumps into `main`. Run `node scripts/semver/next.js --sha=HEAD` to inspect the release plan and `node scripts/semver/bump.js X.Y.Z` to update the five manifests together. The release workflow checks the packed consumer before attaching the tarballs. Inkfinity pins the common, element and editor tarball URLs together in Biggie’s pnpm catalog.

## Upstream reference

The following documentation describes the redaphid fork and its registry.

This is a fork of [Excalidraw](https://github.com/excalidraw/excalidraw) for [draw](https://draw.hypnodroid.com), a pen-first whiteboard that zooms far past upstream's 30x. It is upstream `master` at [`5a406e518`](https://github.com/excalidraw/excalidraw/commit/5a406e51875157bece389b9bc92d41ff241d5f3d) plus the fork's commits on this repo's `master`. It is not an upstream release. Its packages are published to GitHub Packages as `@redaphid/excalidraw` and four siblings, versioned with semver from 1.0.0 (see [Install](#install)). Nothing is published to npmjs.

**[Try it](https://redaphid.github.io/excalidraw/)**: the fork's editor on a static page, with `authoringUnits="screen"`. The drawing stays in your browser's localStorage: there is no collaboration, sharing, AI or analytics, and the only requests are for the page's own scripts, styles and fonts. It redeploys on every push to `master` ([`playground/`](playground), [`playground.yml`](.github/workflows/playground.yml)); `pnpm build:playground` builds it locally.

**[Benchmark it](https://redaphid.github.io/excalidraw/?bench)**: the same page with `?bench` loads three generated boards instead of your drawing and, on **run**, scripts a pan, a wheel zoom, a two-finger pinch and a pen stroke on each. It reports the median, 95th-percentile and mean time between animation frames per gesture, with the device pixel ratio and user agent, and **copy JSON** puts the report on the clipboard. `?bench=auto` starts on load, `&only=mixed/pan,deep/zoom` picks gestures, and `&counters` adds draw-call and work counts per frame (these slow the frames, so time without them). It never touches the saved drawing ([`playground/bench/`](playground/bench)).

The fork changes six things:

- **Deep zoom.** The editor zooms from 0.1x to 1,000,000x, and the wheel and trackpad zoom by the same ratio per tick at any depth.
- **Rendering at depth.** Freehand strokes and text stay sharp at any zoom, including during animated camera moves, and zooming does not stall on rebuilding per-element bitmaps.
- **Zoom-relative authoring.** An opt-in mode where new work is sized in screen pixels, so a pen stroke or a rectangle made at 10,000x looks the same on screen as one made at 1x.
- **Pen size.** A continuous pen-size slider replaces the three freehand presets, and the presets that remain are thinner.
- **Frame navigation.** An opt-in frames drawer, breadcrumb, arrow-key stepping between frames and bookmark keys.
- **Themes.** A `css` prop restyles one editor: its UI, its canvas (background, grid, selection, frames) and the stroke character of new elements, from a stylesheet or from JSON tokens through `generateThemeCss`. See [docs/theming.md](docs/theming.md).

[draw](https://draw.hypnodroid.com) builds portals on this deep zoom. A portal is a shape that shows a frame from the same board or from another board. Zoom into a portal and the camera passes into its frame with no reload, then through any portals inside that frame. Zoom out and it comes back the same way.

For everything else, see [upstream's README](https://github.com/excalidraw/excalidraw/blob/master/README.md) (or [the copy at the fork point](https://github.com/excalidraw/excalidraw/blob/5a406e51875157bece389b9bc92d41ff241d5f3d/README.md)).

| Wheel zoom from 0.83x to 1,000,000x and back | Drawing at 1,000,000x |
| --- | --- |
| ![ctrl+wheel zoom through seven nested boxes, each ten times smaller than the last, from 83% to 100,000,000% and back](docs/media/wheel-dive.gif) | ![a rectangle, an arrow, a pen stroke and a text drawn at 1,000,000x, then zoomed out and back in](docs/media/draw-at-depth.gif) |
| **`setViewport` flight from 1x to 10,000x** | **Pen-size flyout** |
| ![an animated setViewport from Frame A at 1x to Frame B, ten thousand times smaller and about 23,000 units away, and back](docs/media/setviewport-flight.gif) | ![picking the pen opens a flyout with a pen-size slider; three strokes at 0.077, 0.56 and 2.6](docs/media/pen-size-flyout.gif) |
| **Zooming through four nested portals in draw** |  |
| ![wheel zoom through four portals in draw: from the hub into a frame on the same board, across to a second board, into its other frame, across to a third board, then back out to the hub](docs/media/portal-dive.gif) |  |

## Install

GitHub Packages needs a token for every install, public packages included. Add an `.npmrc` beside your `package.json` and set `NODE_AUTH_TOKEN` to a personal access token (classic) with the `read:packages` scope:

```ini
@redaphid:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

Then depend on the fork under upstream's name, so your imports stay `@excalidraw/excalidraw`:

```json
"@excalidraw/excalidraw": "npm:@redaphid/excalidraw@^1.0.0"
```

[docs/releasing.md](docs/releasing.md) covers the other four packages and how releases are cut.

### Install from a release tarball

Each release also attaches one tarball per package, which installs from its URL with no token. From `0.19.0-draw.7` on, the `@excalidraw/excalidraw` tarball bundles `@excalidraw/common`, `element`, `math` and `fractional-indexing`, so it installs from its URL alone, with no package-manager overrides ([`eb9bcc33`](https://github.com/redaphid/excalidraw/commit/eb9bcc33)). From `0.19.0-draw.17` on, the `math` and `element` tarballs bundle their `@excalidraw/*` siblings the same way (`math` bundles `common`; `element` bundles `common`, `math` and `fractional-indexing`), so every tarball installs from its URL alone, including under pnpm's `blockExoticSubdeps`. From `0.19.0-draw.18` on, `common` bundles `math` too, since it imports it, so the standalone `common` tarball also loads in Node. The GIFs above were recorded from a page that installs `0.19.0-draw.10` with pnpm this way:

```json
"@excalidraw/excalidraw": "https://github.com/redaphid/excalidraw/releases/download/v0.19.0-draw.N/excalidraw-excalidraw-0.19.0-draw.N.tgz"
```

Replace the version with a `vX.Y.Z` release from [Releases](https://github.com/redaphid/excalidraw/releases), such as `v1.0.0/excalidraw-excalidraw-1.0.0.tgz`. Releases before 1.0.0 were numbered `0.19.0-draw.N` so they sorted above upstream's npm `0.18.1` ([`a5e5b09f`](https://github.com/redaphid/excalidraw/commit/a5e5b09f)), and they stay downloadable.

**Element format.** A release reads and writes upstream `master`'s element format, not npm `0.18.1`'s (freedraw `strokeOptions`, arrow bindings as `{ elementId, fixedPoint, mode }`, sticky notes). A `0.18.1` client misreads these elements, so every client sharing a scene has to move to the fork together. Elements made with `authoringUnits="screen"` away from 1x also carry an optional `authoringScale` field (see below).

## What the fork adds

Each item links the commit that made it. The commit messages hold the reasoning and any measurements.

### Zoom

- **`MAX_ZOOM` is 1,000,000** instead of 30 ([`954cf663`](https://github.com/redaphid/excalidraw/commit/954cf663)). Tests cover the clamp through the zoom-in action and a zoom set through `updateScene` ([`ed0b2fb7`](https://github.com/redaphid/excalidraw/commit/ed0b2fb7)).

  ```ts
  api.updateScene({ appState: { zoom: { value: 100_000 } } });
  ```

- **`MIN_ZOOM` is 1/1,000,000** instead of 0.1, the mirror of `MAX_ZOOM`, so zooming out goes as far as zooming in. A zoom is rounded to six decimals, as upstream, or six significant figures, whichever keeps more digits, so every zoom from 0.1 up rounds as before and one near a millionth keeps its precision. The zoom readout shows two significant figures under 1% (0.0001% at the floor). Zoomed out past 10%, the grid nests: its cells grow by whole grid steps so no cell is drawn under 2 px, the size upstream draws at 10%.
- **The wheel and trackpad zoom multiplicatively.** Each event scales the zoom by `exp(-delta / 100)`, so a pinch moves the same amount at 100% and at 1,000,000%. Upstream added a fixed step, which barely moved the zoom deep in ([`f74f90dd`](https://github.com/redaphid/excalidraw/commit/f74f90dd)).

### `setViewport` flights

An animated `setViewport` to a far-away target zooms out, pans across, and zooms back in, following van Wijk and Nuij's path (the one `d3.interpolateZoom` uses), instead of streaking across the scene at the current zoom ([`71673b5f`](https://github.com/redaphid/excalidraw/commit/71673b5f)).

```ts
api.setViewport({ target: frame, fit: "contain", animation: true });
api.setViewport({
  target: frame,
  animation: { path: "flight", duration: 3000 },
});
api.setViewport({ target: frame, animation: { path: "direct" } });
```

- With no `path`, a move flies when it covers more than about two views of pan or about 17x of zoom. Shorter moves keep upstream's straight blend and its 500 ms default.
- A flight's default duration grows with its length, clamped to 400 to 2,500 ms. An explicit `duration` wins.
- A flight follows the optimal path's zoom-out, which is about 0.0024x between two 1x views 400 views apart. It never zooms out past `MIN_ZOOM` (a millionth): a longer move pans across at that zoom instead, and both ends land exactly on the target ([`88ef60a5`](https://github.com/redaphid/excalidraw/commit/88ef60a5)).
- Shapes stay sharp on the way in: a cached bitmap is redrawn once it would be shown at more than twice the size it was drawn at ([`88ef60a5`](https://github.com/redaphid/excalidraw/commit/88ef60a5)).

### Zoom-relative authoring: `authoringUnits`

```tsx
<Excalidraw authoringUnits="screen" />
```

`"scene"` (the default) is upstream's behavior. With `"screen"`, the sizes the user authors are measured in screen pixels and divided by the zoom when an element is written: stroke widths, font sizes, default element sizes, the corner radius, nudge and paste offsets, and the grid step. Tool tolerances follow the screen too: eraser reach, binding distance, drag thresholds. Existing elements keep their scene sizes, so they zoom with the rest of the board ([`cf286ffb`](https://github.com/redaphid/excalidraw/commit/cf286ffb)).

New elements made this way store `authoringScale` (`1 / zoom` at creation), so their arrowheads, dashes, rough.js wobble, label padding and binding gaps match their 1x size on screen. The field is omitted when it is 1, so scene authoring writes upstream's elements unchanged ([`e4d19428`](https://github.com/redaphid/excalidraw/commit/e4d19428)).

The full design, with every zoom-dependent size and the alternatives that were rejected, is in [docs/zoom-relative-authoring.md](docs/zoom-relative-authoring.md).

### Pen size

- **`freedrawStrokeWidth`** sets the pen's width in `authoringUnits` and hides the pen-size control ([`cf286ffb`](https://github.com/redaphid/excalidraw/commit/cf286ffb), which replaced draw.2's `freedrawScreenStrokeWidth` from [`479a1657`](https://github.com/redaphid/excalidraw/commit/479a1657)).

  ```tsx
  <Excalidraw authoringUnits="screen" freedrawStrokeWidth={0.5} />
  ```

- **Pen-size slider.** Picking the pen opens a flyout with a continuous, log-mapped slider from 0.05 to 4 (in `authoringUnits`) and a preview dot. The properties panel shows the same slider in place of the freedraw presets, and the phone toolbar has it too. The width is kept in `appState.currentItemFreedrawStrokeWidth` for the session ([`b1e00196`](https://github.com/redaphid/excalidraw/commit/b1e00196), [`21ffa58f`](https://github.com/redaphid/excalidraw/commit/21ffa58f), [`f74f7369`](https://github.com/redaphid/excalidraw/commit/f74f7369), [`214ae1e5`](https://github.com/redaphid/excalidraw/commit/214ae1e5)).
- **Thinner presets.** The freedraw presets are a quarter of upstream's: 0.125 / 0.25 / 0.5 instead of 0.5 / 1 / 2. Strokes saved at the old widths keep them ([`2642fd98`](https://github.com/redaphid/excalidraw/commit/2642fd98)).

### Rendering

- Freehand strokes, and text above 1x, draw straight onto the canvas instead of through a per-element bitmap rebuilt on every zoom change ([`6a1b2217`](https://github.com/redaphid/excalidraw/commit/6a1b2217)). Once the zoom has held still for 150 ms they get bitmaps in idle time, so pans at that zoom draw from bitmaps ([`d5146312`](https://github.com/redaphid/excalidraw/commit/d5146312)).
- Where the browser has idle callbacks, elements within half a view of each edge get their shapes and bitmaps in idle time too, so a pan draws elements entering the view from bitmaps already built. An idle slice starts no new build after 8 ms ([`62e83f46`](https://github.com/redaphid/excalidraw/commit/62e83f46)).
- Each freehand stroke's `Path2D` is cached and reused across frames ([`7489a610`](https://github.com/redaphid/excalidraw/commit/7489a610)), and its SVG path is cached across exports ([`06c5f394`](https://github.com/redaphid/excalidraw/commit/06c5f394)).
- Freehand path coordinates keep full precision instead of being cut to two decimals, which turned strokes drawn deep in a zoom into staircases or dots ([`426f6f60`](https://github.com/redaphid/excalidraw/commit/426f6f60)).
- perfect-freehand 1.2.0 is vendored with two changes so strokes a fraction of a unit wide keep their shape. Unpatched, the vendored copy matches the npm build's output ([`f95e168a`](https://github.com/redaphid/excalidraw/commit/f95e168a)).
- Text whose font is far under a pixel, which Chrome measures and draws as nothing, is measured and drawn at a readable size and scaled back down ([`33c0e91c`](https://github.com/redaphid/excalidraw/commit/33c0e91c)). Text whose font is over 1,024px, which Firefox draws at about 2,000px and Chrome at most at 10,000px, is measured, drawn and edited at a font of 1,024px or less and scaled back up.
- An element's cache bitmap padding scales with its details, so a shape drawn at depth no longer allocates a bitmap many times its on-screen size ([`d12a81bf`](https://github.com/redaphid/excalidraw/commit/d12a81bf)).
- Viewport culling and frame export test where a stroke paints, not its centre line, so a thick stroke crossing an edge is not dropped ([`ffcd1e95`](https://github.com/redaphid/excalidraw/commit/ffcd1e95)).
- Culling asks a packed R-tree which elements touch the view instead of measuring every element each frame ([`1d9be26e`](https://github.com/redaphid/excalidraw/commit/1d9be26e)). The index keys elements by object and `version`, so a host must change elements through `mutateElement` or a new array passed to `excalidrawAPI.updateScene({ elements })`. An element whose fields a host writes in place by any other route, even with a `version` bump, keeps its old box in the index until the next scene change, and can be culled wrongly until then. The index is rebuilt in idle time once edits have paused for a second, in tasks that stop after 4 ms, so a rebuild never holds up input for long.

### Frame navigation: `frameNavigation`

```tsx
<Excalidraw frameNavigation={{ bookmarks, onBookmarkChange }} />
```

Opt-in; without the prop the editor behaves as upstream. With it:

- **Frames drawer.** A Frames tab in the default sidebar (`M`, or `toggleSidebar({ name: "default", tab: FRAMES_SIDEBAR_TAB })`) lists the host's live bookmarks, then every frame as a tree with a thumbnail. A frame nests under the smallest frame around it, siblings in reading order. A click flies there; Enter goes into a frame's first child, Escape out to its parent.
- **Breadcrumb.** The bottom status stack shows the frames from the outermost down to the one the view is in.
- **Keys.** With nothing selected, the arrow keys glide to the frame an arrow links in that direction, else the nearest one that way. Alt+1-9 (⌥ on a Mac) fly to the first nine bookmarks. The help dialog and the command palette list them.
- **Bookmarks stay with the host.** `bookmarks` is a list of frame ids; the drawer shows stars only when `onBookmarkChange(frameId, bookmarked)` is passed. The object can be inlined: the editor compares it by its bookmarks and by the callback's identity, so keep the callback stable as with any other callback prop.
- **Focus.** The keys reach the editor only while focus is inside it, as all of Excalidraw's shortcuts do, unless the host sets `handleKeyboardGlobally`. Closing the drawer hands focus back to the editor.

The model is `packages/excalidraw/frameNavigation.ts`; the playground keeps its bookmarks in localStorage.

### Export

`exportToCanvas` takes `restoreElements: false` to skip copying every element when they come straight from a scene that has already restored them. The default is unchanged ([`65dc6116`](https://github.com/redaphid/excalidraw/commit/65dc6116)).

```ts
const canvas = await exportToCanvas({
  elements,
  appState,
  files,
  restoreElements: false,
});
```

## Releasing

Merge the feature, then a bump PR, and the bump PR's merge releases. After a `feat`, `fix`, `perf`, `revert` or breaking change, the `Auto release` run on `master` says which version to bump to:

```sh
node scripts/semver/bump.js 1.11.0   # merge this in a pull request; the merge releases it
```

A `vX.Y.Z` tag publishes the five packages (`common`, `fractional-indexing`, `math`, `element`, `excalidraw`) to GitHub Packages at that version and attaches their tarballs to a GitHub release. [docs/releasing.md](docs/releasing.md) has the details. The `v0.19.0-draw.N` releases before 1.0.0 stay available for URL installs.

## Keeping up with upstream

`master` is the fork's branch: changes and releases land there. To take upstream changes, merge them in with a merge commit. Never rebase the fork onto upstream: the release tags and the consumers pinned to them point at these commits.

```sh
git remote add upstream git@github.com:excalidraw/excalidraw.git   # once
git fetch upstream
git switch master
git merge upstream/master
```

This README replaces upstream's, so a merge that touches upstream's `README.md` conflicts here. Keep this file and follow the link above for upstream's.

## How the GIFs were made

Recorded from the `0.19.0-draw.10` release tarball mounted in a minimal Vite and React page with `authoringUnits="screen"`, in headless Chromium through Playwright's `recordVideo` at 800 x 500, then converted with ffmpeg (palette per clip, 12 to 15 fps, 600 to 640 px wide; the pen clip is cropped to the top-left 600 x 430). The scenes are built with `convertToExcalidrawElements` and driven with ctrl+wheel events, mouse drags and `setViewport` calls. The zoom readout in each GIF is the editor's own.

## License

MIT, as upstream. See [LICENSE](LICENSE).
