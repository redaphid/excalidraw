# Theming the editor with CSS

The fork's `<Excalidraw>` takes a `css` prop: a stylesheet for that editor. It can restyle any part of the UI, and it can set custom properties that the editor reads to paint its canvas and to pick the defaults for new elements. With no `css`, the editor renders exactly as before.

![The same scene in every sample theme](theming/contact-desktop.webp)

## Theme an editor

Pass the CSS as a string. `:scope` is the editor.

```tsx
import { Excalidraw } from "@excalidraw/excalidraw";
import drafting from "./drafting.css?raw";

<Excalidraw css={drafting} theme="light" />;
```

```css
:scope {
  /* the canvas */
  --canvas-background: #ebe4d6;
  --canvas-grid-color: rgba(84, 118, 145, 0.2);
  --canvas-grid-bold-color: rgba(84, 118, 145, 0.48);
  --canvas-grid-style: solid;

  /* new elements */
  --element-stroke-width: thin;
  --element-roughness: 0;
  --element-roundness: sharp;
  --element-font-family: "Liberation Sans";
  --element-end-arrowhead: arrow;

  /* the UI, through the editor's own variables */
  --island-bg-color: #f1ebdf;
  --color-primary: #1b2129;
  --border-radius-lg: 2px;
}

:scope .frame-breadcrumb {
  border-radius: 2px;
}
```

### Sample themes

The package ships 18 sample themes in [`themes/`](../packages/excalidraw/themes). They are meant to be read and adapted: find the one closest to what you want, copy it, and change it. [`themes/index.json`](../packages/excalidraw/themes/index.json) lists them, and each entry gives:

- the name, which is also the file name;
- the title;
- the mode to pass as `theme`;
- a short description of the look;
- the pen's character;
- whether the stylesheet was generated from tokens;
- caveats such as a dark canvas.

Import them through the package:

```js
import index from "@excalidraw/excalidraw/themes/index.json";
// with a text loader for .css, such as Vite's ?raw or a wrangler Text rule
import blueprint from "@excalidraw/excalidraw/themes/blueprint.css";
```

They are data files, outside the JavaScript bundle: importing `Excalidraw` does not import them. To see them, run the playground (`yarn build:playground`, or the screenshot harness below) and pick one from the theme menu at the top right.

The draw MCP server will serve the same files as resources, so an agent can read an example before writing a theme. These URIs are planned and do not exist yet:

| URI                     | Contents                                          |
| ----------------------- | ------------------------------------------------- |
| `theme://index`         | `themes/index.json`                               |
| `theme://<name>/css`    | `themes/<name>.css`                               |
| `theme://<name>/tokens` | `themes/<name>.tokens.json`, for generated themes |

## Generate a theme from tokens

Writing every variable by hand is optional. `@excalidraw/common` exports a generator that turns a theme's design tokens into the full stylesheet. The tokens are a [W3C Design Tokens Format Module 2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/) document, the format design tools such as Tokens Studio and Style Dictionary export, saved as `<name>.tokens.json`:

```ts
import { generateThemeCss } from "@excalidraw/common";

const srgb = (hex: string) => ({
  $value: {
    colorSpace: "srgb",
    components: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
    hex,
  },
});

const { css, warnings } = generateThemeCss({
  $description: "Warm paper, graphite ink, one bronze accent.",
  $extensions: {
    "com.hypnodroid.draw": {
      name: "Drafting",
      stroke: { width: "thin", roundness: "sharp", arrowType: "sharp" },
      surface: { border: "hairline", shadow: "none" },
    },
  },
  color: {
    $type: "color",
    canvas: srgb("#ebe4d6"),
    ink: srgb("#1b2129"),
    accent: srgb("#a8732f"),
    grid: srgb("#547691"),
    palette: {
      oxblood: srgb("#9e3a33"),
      sage: srgb("#5a7a6a"),
      slate: srgb("#4f7088"),
      bronze: { $value: "{color.accent}" },
    },
  },
  font: {
    ui: { $type: "fontFamily", $value: "Liberation Sans" },
    canvas: { $type: "fontFamily", $value: "Liberation Sans" },
    size: { $type: "dimension", $value: { value: 16, unit: "px" } },
  },
  grid: {
    $type: "number",
    minor: { $value: 0.2 },
    major: { $value: 0.48 },
    style: { $type: "strokeStyle", $value: "solid" },
  },
  stroke: { roughness: { $type: "number", $value: 0 } },
  pen: { $type: "number", width: { $value: 0.2 }, taper: { $value: 4 } },
});

<Excalidraw css={css} theme="light" />;
```

It derives panels, hover and selected states, borders, shadows, five-shade palettes, the quick swatches and the dialog keycaps, and stores a dark theme's element colors so dark mode displays them as written. It checks WCAG contrast on every text and surface pair it writes. When a token makes text illegible, it moves the color until it passes and returns a warning.

### The profile

Values with a plain meaning are standard tokens at known paths. Every token is optional.

| Path | `$type` | Meaning | Default |
| --- | --- | --- | --- |
| `color.canvas` | `color` | the board | `#ffffff` |
| `color.ink` | `color` | UI text and the default element stroke | `#1e1e1e` |
| `color.accent` | `color` | selection and focus | `#6965db` |
| `color.panel`, `color.active` | `color` | panels and the selected state | derived |
| `color.grid` | `color` | grid lines | the ink |
| `color.palette.*` | `color` | element colors in document order (JSON parsers put integer names such as `100` first): the first four are the stroke swatches, and each also gives a background wash | Excalidraw's red, green, blue and orange |
| `color.note.*` | `color` | one to five sticky note papers in document order; the first is the default paper | the first five background washes |
| `color.noteInk` | `color` | sticky note text | the ink |
| `font.ui` | `fontFamily` | the UI font; a list is written as a CSS fallback list | Assistant |
| `font.canvas` | `fontFamily` | the font new text is drawn in: the first family the editor has | the first editor font in `font.ui`, else Excalifont |
| `font.size` | `dimension` | the font size of new text | 20px |
| `grid.minor`, `grid.major` | `number` | grid line opacity, 0 to 1; 0 for both draws no grid | 0.06, 0.14 |
| `grid.style` | `strokeStyle` | `solid`; any other style draws dashed | dashed |
| `stroke.roughness` | `number` | 0 architect, 1 artist, 2 cartoonist | 1 |
| `pen.width`, `pen.thinning`, `pen.taper`, `pen.streamline` | `number` | the freehand pen | the editor's pen |
| `surface.radius` | `dimension` | panel corner radius | 8px |
| `frame.width`, `frame.alpha` | `dimension`, `number` | frame outlines | 1px, 0.2 (0.35 on a dark canvas) |
| `frame.radius` | `dimension` | frame corner radius, in screen pixels | 4px |
| `frame.nameSize` | `dimension` | frame name font size, in screen pixels | 12px |

The choices only this editor has live in `$extensions["com.hypnodroid.draw"]`: `name`, `mode` (light or dark; by default dark when the canvas is dark), `stroke` (`width`, `roundness`, `arrowhead`, `arrowType`, `fill`), `pen.pressure`, `surface` (`border`, `shadow`), `note` (`shadow`: `none`, `soft`, `lifted` or `hard`; `edge`: `none`, `hairline` (1 unit of the note ink at 14%), `ink` (2 units of it) or `accent` (1 unit of the accent); by default they follow `surface.shadow` and `surface.border`, with `long` giving `lifted` and `bold` giving `ink`), `washes` (four palette token names for the background swatches), `backdrop` and `extra` CSS. The spec asks that extensions hold only data that is not crucial to a token's value, so each one has a default. The root `$description` is the theme's description.

Aliases (`{color.accent}`) and `$ref` JSON pointers resolve anywhere, a pointer to a token reads as that token, a group's `$root` token stands for the group, and a token's type comes from its own `$type`, its alias's, or its closest group's, as the spec says. Colors are read in sRGB, with components from 0 to 1. Another color space is read through its `hex` fallback, and the hex strings of drafts before 2025.10 (`#rgb`, `#rrggbb`, `#rrggbbaa`) are accepted. Theme colors are opaque, so alpha is dropped with a warning. `$extends` is not supported: a group that extends another gets a warning, and only its own tokens are read.

A token at one of these paths may leave out `$type`: the profile gives each path its type. So `{ "color": { "canvas": { "$value": "#0b2b2b" } } }` is a theme.

### Layer tokens over a theme

`mergeThemeTokens(base, ...overrides)` returns a new document with each override layered over the base, in order. A token is replaced whole but keeps the `$type` and `$description` of the one it replaces. A bare value is read as `{ "$value": value }`, a dotted key such as `"color.accent"` as a token path (DTCG names cannot contain dots), and `null` removes a token or group. `$extensions` merge field by field.

```ts
import { generateThemeCss, mergeThemeTokens } from "@excalidraw/common";
import terminal from "@excalidraw/excalidraw/themes/terminal.tokens.json";

const { css, mode, warnings } = generateThemeCss(
  mergeThemeTokens(terminal, { "color.accent": "#2dd4bf" }),
);
```

Three colors over an empty base, `mergeThemeTokens({}, { "color.canvas": "#0b2b2b", "color.ink": "#e6fffa", "color.accent": "#2dd4bf" })`, make a whole theme. `mode` is the mode the theme paints in: its `mode` field, else dark on a dark canvas.

### A designer's export

A file without this profile still makes a theme. Each role is found by name when its path is missing: `color.background` or `bg` for the canvas, `text` or `foreground` for the ink, `primary` or `brand` for the accent, a `body` or `sans` font family or a `typography` token for the fonts. The file's other colors, in order and without the canvas and ink, become the palette. Everything else takes the defaults above.

### Warnings

Each warning is `{ token, from, to, reason }`, and `token` is the DTCG path behind it: `color.ink` for ink the generator darkened, `color.palette.sage` for a wash it paled, `color.note.butter` for a note paper it paled so the note ink reads on it (and `color.noteInk` when papers moved more than 15%), `color.background` for a role it found by name, `$extensions["com.hypnodroid.draw"].mode` for a mode that disagrees with the canvas. Values it cannot read fall back to the default and say why. A token under one of the profile's groups (`color`, `font`, `grid`, `stroke`, `pen`, `surface`, `frame`) that no role reads and no alias points at is reported as ignored, with the closest profile path when one is near: `color.acent` asks whether you meant `color.accent`.

The generator is pure: no DOM, no Node built-ins, no editor code. A server, a Cloudflare Worker or an MCP tool can import it from `@excalidraw/common` without the editor. `THEME_TOKENS_SCHEMA` is the profile's JSON Schema, for validating tokens an agent wrote; the package ships it as `themes/tokens.schema.json`. The sample themes marked `generated` in `themes/index.json` are generated from `themes/<name>.tokens.json` (`yarn theme:gen <name>`).

## How the css prop is applied

The editor renders the CSS in a `<style>` element inside its root, wrapped in `@scope`. The root and each of the editor's portals (modals render into `document.body`) carry `data-excalidraw-id`, and each is a scope root:

```css
@scope ([data-excalidraw-id="…"]) {
  /* your css */
}
```

So:

- `:scope` matches the editor root and each portal root. Set custom properties there.
- Plain selectors such as `.frame-breadcrumb` match inside this editor only. A second editor on the page is not affected.
- The library writes its component rules as `.excalidraw .frame-breadcrumb`. Inside `@scope`, a bare `.frame-breadcrumb` is less specific and loses. Write `:scope .frame-breadcrumb`: it ties, and the theme wins because it comes later.
- A selector that starts above the editor, such as `body .excalidraw`, matches nothing.
- `@import` and `@font-face` are not allowed inside `@scope`. Load fonts in the host page.
- In a browser without `@scope` support, the editor inserts the CSS unscoped and replaces `:scope` with the root's attribute selector.

The editor's own stylesheet sets its variables on `.excalidraw` and, for dark mode, on `.excalidraw.theme--dark`. The second selector is more specific than `:scope`, so a theme that must hold in dark mode sets its variables on both:

```css
:scope,
:scope.theme--dark {
  --island-bg-color: #0c3160;
}
```

## What the editor reads, and when

Most of the editor is DOM, and the `css` prop styles it like any stylesheet. The canvases are painted in JavaScript, so the editor reads a fixed set of custom properties from its root with `getComputedStyle`:

- when it mounts,
- when the scene finishes loading,
- when the `css` prop changes,
- when the theme switches between light and dark.

It parses them once into a plain object and keeps that object until a read finds a different value. The renderers use the object. Nothing is read per frame, per element, or on scroll or zoom. A theme invalidates no element bitmap except a sticky note's, and only when the note's shadow or edge changes.

Two groups of properties are read:

- **Canvas colors** repaint the canvases: the canvas mode, background, grid, selection, handles, frames, and the shadow and edge of sticky notes.
- **New-element defaults** are written to `appState` (`currentItemStrokeWidthKey`, `currentItemRoughness`, and the rest). The toolbar and the properties panel start on them, and new elements take them. Elements already in the scene keep their own style.

New-element defaults are written when they differ from the last read. A light and dark toggle that changes nothing keeps the picks the user made since. When the scene loads, the defaults fill only what its `appState` did not save, so a returning user keeps their last stroke width, roughness and the rest. Quick swatches are filled per list: a list the user customized stays, a list they never touched takes the theme's.

A value the editor can't parse is ignored, and the built-in value stays.

## Custom properties

### Canvas

| Property | Value | Default |
| --- | --- | --- |
| `--canvas-mode` | `light` or `dark`: the mode the canvas paints element colors in (see [Dark themes](#dark-themes)) | the editor's `theme` |
| `--canvas-background` | any CSS color, or `transparent` to show the root's own `background` | the scene's `viewBackgroundColor` |
| `--canvas-grid-color` | any CSS color | no grid, or `#e5e5e5` when only the bold color is set |
| `--canvas-grid-bold-color` | any CSS color, for every `gridStep`th line | no grid, or `#dddddd` when only the minor color is set |
| `--canvas-grid-style` | `dashed` or `solid` minor lines | `dashed` |
| `--canvas-backdrop` | `url("data:…") [<size>]`: an image tiled under the grid in scene coordinates (see [A backdrop that zooms with the board](#a-backdrop-that-zooms-with-the-board)); `size` is one tile in scene units at zoom 1 | no backdrop; `size` is one bold grid cell, `gridSize × gridStep` |
| `--canvas-backdrop-export` | `on` or `off`: whether PNG and SVG exports draw the backdrop | `off` |
| `--color-selection` | any CSS color: selection outlines, handles, lasso | `#6965db` |
| `--canvas-handle-fill` | any CSS color: inside of the resize handles | `#ffffff` |
| `--canvas-frame-color` | any CSS color | `rgba(30, 30, 30, 0.2)`, `rgba(211, 211, 211, 0.35)` in dark mode |
| `--canvas-frame-width` | outline width in screen pixels | `1` |
| `--canvas-frame-radius` | corner radius in screen pixels, 0 for square | `8` |
| `--canvas-frame-name-color` | any CSS color (frame names are DOM) | `#999999` |
| `--canvas-frame-name-size` | name font size in screen pixels; names are set in `--ui-font` | `14` |
| `--canvas-sticky-note-shadow` | `none`, or `<x> <y> [<blur>] <color>`: the offset in scene units at detail scale 1 (each at most 16 either way), an optional blur radius as in `box-shadow` (the larger offset plus the blur is held to 20, the room around a note's cached bitmap; a larger blur shrinks to fit) and any CSS color | `3 3 rgba(0, 0, 0, 0.16)` |
| `--canvas-sticky-note-edge` | `none`, or `<width> <color>`: the line just inside a note's outline, in scene units (above 0, at most 8) | `0.5 rgba(0, 0, 0, 0.08)` |

`--canvas-background` replaces only the default white background that nobody picked. When the user picks a canvas background, white included, the editor paints that one. The pick is recorded in `appState.viewBackgroundColorPicked`, which is saved, exported and undone with `viewBackgroundColor`. A host that persists `viewBackgroundColor` by hand must persist this flag beside it, or a picked white turns back into the theme's canvas on reload. A scene that sets white without the flag, such as a file from upstream Excalidraw, shows the theme's canvas. Exports never use theme colors: an exported sticky note has the built-in shadow and edge, as an exported frame has the built-in hairline outline. An exported frame name takes the theme's name size, in the built-in color. The one exception is a backdrop the theme marks `--canvas-backdrop-export: on`, drawn over the exported background.

### Frames on a host's own layer

`frameRendering.enabled` shows and hides every frame: outline, name and clipping. The editor toggles it from Preferences, Show frames, from the command palette and with Shift+Alt+F. It is not saved to local storage: a host that wants it per device sets `initialData.appState.frameRendering`, reads it back from `onChange`, and can set it at any time with `updateScene` or `excalidrawAPI.updateFrameRendering`.

A host that draws frames itself, such as on a zoom layer of its own, calls `renderFrameOverlay(context, { frames, appState, canvasTheme, dpr, pinnedIds })` from `@excalidraw/excalidraw`. It strokes the outlines and draws the names in screen space at the current zoom, so the line width, radius and name size stay constant in screen pixels, and it hides crowded names by the rules the editor's own labels follow. It honors `frameRendering.enabled`, `.outline` and `.name`. `canvasTheme` is `readCssTheme(getComputedStyle(container)).canvas`; without it the built-in frame style applies.

Theme colors are painted as written in both light and dark mode. The dark-mode filter does not apply to them.

### New elements

| Property | Values | Sets |
| --- | --- | --- |
| `--element-stroke-color` | hex color | `currentItemStrokeColor` |
| `--element-background-color` | hex color or `transparent` | `currentItemBackgroundColor` |
| `--element-fill-style` | `hachure`, `cross-hatch`, `solid`, `zigzag` | `currentItemFillStyle` |
| `--element-stroke-width` | `thin` (1), `medium` (2), `bold` (4) | `currentItemStrokeWidthKey` |
| `--element-stroke-style` | `solid`, `dashed`, `dotted` | `currentItemStrokeStyle` |
| `--element-roughness` | `0` (architect), `1` (artist), `2` (cartoonist) | `currentItemRoughness` |
| `--element-roundness` | `round`, `sharp` | `currentItemRoundness` |
| `--element-font-family` | a font name from `FONT_FAMILY` or its number | `currentItemFontFamily` |
| `--element-font-size` | a positive number | `currentItemFontSize` |
| `--element-start-arrowhead`, `--element-end-arrowhead` | an `Arrowhead` name, or `none` | `currentItemStartArrowhead`, `currentItemEndArrowhead` |
| `--element-arrow-type` | `sharp`, `round`, `elbow` | `currentItemArrowType` |
| `--element-freedraw-variability` | `variable` (pressure and taper) or `constant` (an even line) | `currentItemStrokeVariability` |
| `--element-freedraw-width` | a positive number, the pen size | `currentItemFreedrawStrokeWidth` |
| `--element-freedraw-thinning` | `-1` to `1`: how much pressure narrows a `variable` stroke (default `0.6`) | `strokeOptions.thinning` on new strokes |
| `--element-freedraw-taper` | a positive number: how far each end of a `variable` stroke tapers, in stroke widths | `strokeOptions.taper` on new strokes |
| `--element-freedraw-streamline` | `0` to `1`: how much the pen smooths its input. `0` keeps every wobble, like a pixel pencil | `strokeOptions.streamline` on new strokes |
| `--sticky-note-background-color` | hex color, not `transparent` | `currentItemStickynoteBackgroundColor`, the paper of new notes |
| `--sticky-note-stroke-color` | hex color | `currentItemStickynoteStrokeColor`, the text of new notes |

Element colors are stored in the scene, so they must be hex.

Thinning and taper are stored on each new freedraw stroke, so a stroke keeps its look in any theme. A stroke without them renders as before, and loading a scene adds neither.

The font names are `Excalifont`, `Virgil`, `Nunito`, `Lilita One`, `Comic Shanns`, `Liberation Sans`, `Cascadia`, `Assistant` and `Helvetica`. The editor bundles all of them except `Helvetica`, which is the system font, so the UI can use them in `--ui-font` too.

### Color picker

| Property | Value |
| --- | --- |
| `--color-picks-stroke`, `--color-picks-background` | up to five hex colors: the quick swatches in the properties panel |
| `--color-picks-sticky-note-background`, `--color-picks-sticky-note-stroke` | up to five hex colors, none `transparent`: the quick swatches for a selected sticky note |
| `--color-palette-stroke`, `--color-palette-background` | comma-separated entries, each one hex color or five shades from lightest to darkest: the picker's palette grid |

The picks are written to `appState.colorTopPicks`, so a user's own pins replace them in the same way. The hex input still accepts any color.

When the picker opens with nothing selected, it shows shade 4 of each stroke entry and shade 1 of each background entry. Put the ink at index 4 and a pale wash at index 1.

### UI

The UI reads the editor's existing variables, defined in [`packages/excalidraw/css/theme.scss`](../packages/excalidraw/css/theme.scss). These carry most of a theme:

| Variable | Used for |
| --- | --- |
| `--ui-font` | every UI label |
| `--island-bg-color`, `--popup-bg-color`, `--sidebar-bg-color` | panels, toolbars, popovers, sidebars |
| `--text-primary-color`, `--color-on-surface`, `--icon-fill-color` | text and icons |
| `--color-primary` and its `-darker`, `-darkest`, `-hover`, `-light` variants | the brand color: active tool, sliders, links |
| `--color-surface-primary-container`, `--color-on-primary-container` | the selected tool and option |
| `--button-hover-bg`, `--button-active-bg`, `--color-surface-high` | button states |
| `--default-border-color`, `--dialog-border-color`, `--input-border-color` | borders |
| `--border-radius-md`, `--border-radius-lg` | corners |
| `--shadow-island`, `--modal-shadow`, `--sidebar-shadow` | panel and dialog edges |
| `--overlay-bg-color` | the backdrop behind dialogs |
| `--keybinding-color`, `--color-gray-60` | secondary text |
| `--color-slider-track`, `--color-slider-thumb` | the opacity and pen-size sliders |

Anything else is a selector away: the `css` prop is a stylesheet, so `:scope .frame-breadcrumb`, `:scope .Island` or `:scope .ToolIcon__icon` can be restyled directly.

### Palette controls

The radial palette, its puck, the equipped-tool chip, the corner fans and a host's dock read only `--control-*` roles. Each has a default in `theme.scss` derived from the variables every theme sets, so a hand-written theme gets them; `generateThemeCss` writes contrast-checked values for a generated one. Set a role to change one state without touching the rest.

| Variable | Used for | Default |
| --- | --- | --- |
| `--control-accent` | rings, slider values, the open group | `--color-selection` |
| `--control-selected`, `--control-on-selected` | the selected tool, pen or style, and its icon | the accent, and the surface color |
| `--control-surface`, `--control-surface-raised` | the fill, lit from the raised color at the top | the panel, and the panel mixed toward white |
| `--control-surface-hover`, `--control-surface-active` | hover, and the open group or highlighted slice | the hover and panel colors with a touch of the accent |
| `--control-highlight`, `--control-lift`, `--control-glow` | the lit top edge, the shadow under raised parts, the glow under the selected tool | white, black, the accent |
| `--control-ink`, `--control-ink-disabled`, `--control-text` | icons, disabled icons, labels | the icon and text colors |
| `--control-mark-1` to `-3`, `--control-note` | marks that tell kinds apart, a sticky note glyph | Excalidraw's green, orange and blue, its yellow note |

The generator deepens the selected fill until its icon reads at 4.5:1 on it, and sets the highlight to `transparent` for a theme with a hard shadow or a bold border. In a hand-written theme whose accent is under 3:1 on the panel, set `--control-accent` to a deeper shade of it. The rings and the selected fill follow it, and the icon on the fill takes the surface color.

`--color-primary-light` is also the background of the help dialog's keycaps, whose text inherits `--text-primary-color`. A theme that makes it a strong selection color sets `:scope .HelpDialog__key { color: … }` too.

## Dark themes

A theme declares the mode its canvas paints in. Set `--canvas-mode` on both selectors, like the UI variables:

```css
:scope,
:scope.theme--dark {
  --canvas-mode: dark;
}
```

The canvas then paints in that mode whatever the `theme` prop says, so a light theme under a dark host keeps black ink black on its paper. The text editor, the color swatches, the eye dropper and the tool cursors follow the canvas mode too. Exports start in the canvas mode: the export dialog's dark mode switch is on for a dark theme and off for a light one. When the user flips that switch, their choice holds for the rest of the session. Without `--canvas-mode`, the canvas follows the `theme` prop, as it does with no `css`. `generateThemeCss` writes the line, and every sample theme declares it.

In dark mode the editor displays element colors through a filter: it inverts lightness and keeps hue. So a scene looks right in both modes, and a theme's element colors follow the same rule:

- Write `--element-*` and palette colors as the light-mode color. Black ink displays as near-white.
- The filter can't display saturated light colors. Displayed white tops out at `#ededed`. A stored color that displays as bright yellow does not exist, and cyan comes out a muted teal. Magenta, orange and violet survive.
- Canvas and UI colors are not filtered. A neon grid on a dark canvas is fine.

`removeDarkModeFilter` from `@excalidraw/common` turns a color you want to see in dark mode into the color to store.

Give a dark canvas `--canvas-mode: dark`. In light mode on a dark canvas, element colors display as written, but ink drawn under any other theme (black by default) is invisible, and on a shared board that is other people's work. `generateThemeCss` warns about it. The sample Terminal theme stays in dark mode: its element greens show at `#6fc76f`, the brightest dark mode displays, and its UI text keeps full-value phosphor.

## Recipes

### Graph paper

Draw both grid levels solid, with the minor lines faint:

```css
:scope {
  --canvas-grid-style: solid;
  --canvas-grid-color: rgba(84, 118, 145, 0.2);
  --canvas-grid-bold-color: rgba(84, 118, 145, 0.48);
}
```

The bold line falls on every `gridStep`th line (5 by default).

The theme alone paints the grid. The editor draws it whenever the theme sets either grid color, with grid mode on or off, and draws none when the theme sets neither. Grid mode (the "Snap to grid" toggle, Ctrl+') only snaps. A theme without a grid leaves both colors unset or makes them transparent.

### A drafting pen

```css
:scope {
  --element-stroke-width: thin;
  --element-roughness: 0;
  --element-roundness: sharp;
  --element-arrow-type: sharp;
  --element-end-arrowhead: arrow;
  --element-freedraw-variability: variable;
  --element-freedraw-width: 0.2;
  --element-freedraw-thinning: 0.2;
  --element-freedraw-taper: 4;
}
```

A low `thinning` keeps the line even under pressure, and a short taper finishes each stroke like an ink pen lifting. A pencil wants the opposite: `thinning: 0.75` and `taper: 6`. A marker is `constant` with a large width.

### A gradient behind the canvas

Make the canvas transparent and give the root a background. The browser composites the canvas over it, so it costs nothing per frame:

```css
:scope {
  --canvas-background: transparent;
  background: linear-gradient(105deg, #f1e3c8, #dfe3e2);
}
```

### A backdrop that zooms with the board

Paper grain, a dot grid, registration marks: anything that should move with the content and stay sharp at any zoom is a backdrop, an SVG the canvas repeats in scene coordinates under the grid. Write it as a `data:` URL in double or single quotes (percent-encode the markup, at least the quote that wraps the URL) and, after it, the size of one tile in scene units at zoom 1:

```css
:scope {
  --canvas-backdrop: url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%20100%20100%27%3E%3Ccircle%20cx%3D%2750%27%20cy%3D%2750%27%20r%3D%271%27%20fill%3D%27%23547691%27%2F%3E%3C%2Fsvg%3E")
    100;
  --canvas-backdrop-export: on;
}
```

The tile nests with the grid: its period is the size times whole powers of `gridStep`, chosen so one tile is between `size` and `size × gridStep` screen pixels, and its corners land on grid lines at every level. A size that is a multiple of the grid size (20 by default) keeps dots on grid intersections from 1x to 1,000,000x. The renderer rasterizes the tile once per on-screen size and fills the canvas with it as a pattern, so a pan costs one fill and the lines in the tile stay one device pixel wide. A raster is at most 2048 device pixels on a side, and a tile larger on screen is that raster scaled up, so the cached rasters stay within 32 MB at any size; `vector-effect="non-scaling-stroke"` keeps a stroke at its pixel width in every tile size. Only `data:` URLs are read: a remote image would taint the canvas and break the eyedropper and exports. Keep the drawing clear of the tile's edges, or the seam between tiles shows.

Exports leave the backdrop out unless the theme sets `--canvas-backdrop-export: on`; then a PNG draws the same pattern at zoom 1 and an SVG carries it as a `<pattern>`. A theme with a CSS background behind a transparent canvas (the recipe above) keeps that for screen-fixed color such as a gradient, and adds a backdrop for anything that belongs to the board.

The generator writes both from the `backdrop` extension: a string is the CSS background, and `{ "image": "<svg …>…</svg>", "size": 100, "export": true }` is a tile, with the markup encoded for you, quotes and apostrophes included. Sketchbook (paper fibres), Blueprint (registration crosses) and Brutalist (concrete speckle) ship with one.

## What a theme can't change

- **Line caps and joins.** Shapes and lines are drawn with round caps and joins, baked into each element's cached bitmap. At a 1 px stroke the difference is under a pixel. Changing it would mean keying the bitmap cache on the theme.
- **New fonts on the canvas.** Elements use the bundled fonts listed above. Registering a new canvas font is a separate feature.
- **New arrowhead shapes.** The theme picks among the existing `Arrowhead` values.
- **Freedraw caps and glow.** A theme sets the pen's width, pressure response and taper. Stroke ends stay round, and there is no glow or blur.
- **Exports.** PNG and SVG exports use the scene's colors, never the theme's. A backdrop is the exception, and only when the theme turns `--canvas-backdrop-export` on.

## Performance

A theme adds no work per frame. The custom properties are read only at the moments listed above, and the renderers get the parsed object by reference.

[`scripts/theme-screenshots/bench.mjs`](../scripts/theme-screenshots/bench.mjs) pans and zooms a 2,000-element scene under a 4x CPU throttle and counts `getComputedStyle` calls and canvas creations, with and without a theme. During pan and zoom the editor makes no `getComputedStyle` calls. Before this change it made one per render to read `--color-selection`.

```sh
node scripts/theme-screenshots/bench.mjs --theme architect-parchment
node scripts/theme-screenshots/bench.mjs --root ../a-checkout-of-master
```

The CSS itself can still be slow. `backdrop-filter` over the canvas re-blurs on every repaint, and a large animated gradient repaints the screen. The sample Glass theme gets its frosted look from translucency and a bright edge, not from a blur.

## Sample themes

The playground ships these themes. Each is one CSS file that sets the canvas, the stroke character of new elements, the swatches and the UI. Cel was made from a reference render by an agent following only the theming skill, in five rounds of shoot, read and fix. The screenshots come from `scripts/theme-screenshots`.

### Drafting family

**Architect Parchment** ([`architect-parchment.css`](../packages/excalidraw/themes/architect-parchment.css), generated from [`architect-parchment.tokens.json`](../packages/excalidraw/themes/architect-parchment.tokens.json), light mode). Flat warm drafting paper, a graph-paper grid (blue-gray majors, fine minors), thin graphite ink, pale sage and blue-gray washes, one bronze accent. No textures and no soft shadows: restraint carries it.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Architect Parchment: the sample scene with a selection](theming/architect-parchment-desktop-selected.webp) | ![Architect Parchment: handwriting at 2.5x](theming/architect-parchment-desktop-penzoom.webp) |

**CAD Debug** ([`cad-debug.css`](../packages/excalidraw/themes/cad-debug.css), light mode). A CAD viewport: blue-gray ground, white construction grid, graphite edges and the bright debug palette. Solid warm fills mean added material, dashed cool or red outlines mean voids.

| Scene | Pen at 2.5x |
| --- | --- |
| ![CAD Debug: the sample scene with a selection](theming/cad-debug-desktop-selected.webp) | ![CAD Debug: handwriting at 2.5x](theming/cad-debug-desktop-penzoom.webp) |

**Cel** ([`cel.css`](../packages/excalidraw/themes/cel.css), generated from [`cel.tokens.json`](../packages/excalidraw/themes/cel.tokens.json), light mode). Flat cel illustration on warm grey board: one even slate outline around every shape, rounded forms, muted apricot, sage and slate-blue fills, no shading.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Cel: the sample scene with a selection](theming/cel-desktop-selected.webp) | ![Cel: handwriting at 2.5x](theming/cel-desktop-penzoom.webp) |

**Locked Profile** ([`locked-profile.css`](../packages/excalidraw/themes/locked-profile.css), light mode). The quietest plate: graphite on cool white, no grid at all, hairline ink, one bronze accent for anything live. Panels are almost not there.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Locked Profile: the sample scene with a selection](theming/locked-profile-desktop-selected.webp) | ![Locked Profile: handwriting at 2.5x](theming/locked-profile-desktop-penzoom.webp) |

**Raking Light** ([`raking-light.css`](../packages/excalidraw/themes/raking-light.css), light mode). Low warm key light from the left, cool fill from the right: the paper is a single quiet gradient and the panels cast one long shadow away from the light. Medium graphite outlines, sage and bronze bodies.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Raking Light: the sample scene with a selection](theming/raking-light-desktop-selected.webp) | ![Raking Light: handwriting at 2.5x](theming/raking-light-desktop-penzoom.webp) |

**Westworld Night** ([`westworld-night.css`](../packages/excalidraw/themes/westworld-night.css), generated from [`westworld-night.tokens.json`](../packages/excalidraw/themes/westworld-night.tokens.json), dark mode). White-on-black stencil: near-black ground, a barely-there grid, crisp bone linework and labels, hollow graphite fills, bronze for anything live. Machined, unhurried.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Westworld Night: the sample scene with a selection](theming/westworld-night-desktop-selected.webp) | ![Westworld Night: handwriting at 2.5x](theming/westworld-night-desktop-penzoom.webp) |

### Wide set

**Blueprint** ([`blueprint.css`](../packages/excalidraw/themes/blueprint.css), dark mode). Cyanotype: deep cobalt paper, a white construction grid, chalk-white linework and monospace annotations.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Blueprint: the sample scene with a selection](theming/blueprint-desktop-selected.webp) | ![Blueprint: handwriting at 2.5x](theming/blueprint-desktop-penzoom.webp) |

**Brutalist** ([`brutalist.css`](../packages/excalidraw/themes/brutalist.css), generated from [`brutalist.tokens.json`](../packages/excalidraw/themes/brutalist.tokens.json), light mode). Raw and loud: hard black borders, offset block shadows, monospace, acid accents, no softness anywhere.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Brutalist: the sample scene with a selection](theming/brutalist-desktop-selected.webp) | ![Brutalist: handwriting at 2.5x](theming/brutalist-desktop-penzoom.webp) |

**E-ink** ([`e-ink.css`](../packages/excalidraw/themes/e-ink.css), light mode). For e-paper tablets: pure black on white, no gray fills behind text, no shadows and no motion, so the panel never ghosts.

| Scene | Pen at 2.5x |
| --- | --- |
| ![E-ink: the sample scene with a selection](theming/e-ink-desktop-selected.webp) | ![E-ink: handwriting at 2.5x](theming/e-ink-desktop-penzoom.webp) |

**Game Boy** ([`gameboy.css`](../packages/excalidraw/themes/gameboy.css), light mode). Four shades of green and nothing else: DMG palette, chunky borders, monospace.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Game Boy: the sample scene with a selection](theming/gameboy-desktop-selected.webp) | ![Game Boy: handwriting at 2.5x](theming/gameboy-desktop-penzoom.webp) |

**Glass** ([`glass.css`](../packages/excalidraw/themes/glass.css), light mode). Frosted panels over a pale aurora. The frost is translucency and a bright edge, not backdrop-filter, so the canvas never pays for a blur.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Glass: the sample scene with a selection](theming/glass-desktop-selected.webp) | ![Glass: handwriting at 2.5x](theming/glass-desktop-penzoom.webp) |

**High Contrast** ([`high-contrast.css`](../packages/excalidraw/themes/high-contrast.css), dark mode). For low vision: black ground, white text and 2px white edges, yellow for focus and selection, bold strokes and larger text.

| Scene | Pen at 2.5x |
| --- | --- |
| ![High Contrast: the sample scene with a selection](theming/high-contrast-desktop-selected.webp) | ![High Contrast: handwriting at 2.5x](theming/high-contrast-desktop-penzoom.webp) |

**Risograph** ([`risograph.css`](../packages/excalidraw/themes/risograph.css), light mode). Two-drum riso print: blue and fluorescent pink on warm stock, panels printed slightly off register.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Risograph: the sample scene with a selection](theming/risograph-desktop-selected.webp) | ![Risograph: handwriting at 2.5x](theming/risograph-desktop-penzoom.webp) |

**Sketchbook** ([`sketchbook.css`](../packages/excalidraw/themes/sketchbook.css), light mode). A cream sketchbook page with faint ruled lines, soft graphite, colored pencils and hachure. Loose and hand-drawn on purpose.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Sketchbook: the sample scene with a selection](theming/sketchbook-desktop-selected.webp) | ![Sketchbook: handwriting at 2.5x](theming/sketchbook-desktop-penzoom.webp) |

**Swiss** ([`swiss.css`](../packages/excalidraw/themes/swiss.css), light mode). International typographic style: white space, Helvetica, a strict faint grid, black hairlines and one red.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Swiss: the sample scene with a selection](theming/swiss-desktop-selected.webp) | ![Swiss: handwriting at 2.5x](theming/swiss-desktop-penzoom.webp) |

**Synthwave** ([`synthwave.css`](../packages/excalidraw/themes/synthwave.css), dark mode). 1986 at midnight: violet night, magenta and cyan neon grid, glowing panel edges, rounded type.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Synthwave: the sample scene with a selection](theming/synthwave-desktop-selected.webp) | ![Synthwave: handwriting at 2.5x](theming/synthwave-desktop-penzoom.webp) |

**Terminal** ([`terminal.css`](../packages/excalidraw/themes/terminal.css), generated from [`terminal.tokens.json`](../packages/excalidraw/themes/terminal.tokens.json), dark mode). Green phosphor on black: monospace everything, square corners, a dim glow on UI text and nothing else lit. Element greens display at #6fc76f, the brightest dark mode allows.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Terminal: the sample scene with a selection](theming/terminal-desktop-selected.webp) | ![Terminal: handwriting at 2.5x](theming/terminal-desktop-penzoom.webp) |

**Windows 95** ([`win95.css`](../packages/excalidraw/themes/win95.css), light mode). Teal desktop, silver beveled chrome, navy title bars and 1-pixel black ink, like it is 1995.

| Scene | Pen at 2.5x |
| --- | --- |
| ![Windows 95: the sample scene with a selection](theming/win95-desktop-selected.webp) | ![Windows 95: handwriting at 2.5x](theming/win95-desktop-penzoom.webp) |

## Screenshots

[`scripts/theme-screenshots/shoot.mjs`](../scripts/theme-screenshots/shoot.mjs) drives the playground with Playwright and shoots every theme at desktop, tablet and phone sizes, in six states, including pen strokes drawn with real pressure:

```sh
node scripts/theme-screenshots/shoot.mjs --out theme-screenshots/shots --video --contact selected
node scripts/theme-screenshots/shoot.mjs --themes swiss --viewports phone --states menu
```

It uses the browsers already installed under `ms-playwright`. It downloads nothing.
