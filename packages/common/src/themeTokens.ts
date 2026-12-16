/**
 * Turns a theme's design tokens (a W3C DTCG document, read by
 * designTokens.ts) into CSS for `<Excalidraw css={...}>`.
 *
 * Pure and isomorphic: no DOM, no Node built-ins, no editor code, so a
 * server (a Cloudflare Worker, an MCP tool) can generate themes too.
 */
import { applyDarkModeFilter, removeDarkModeFilter } from "./colors";
import { readThemeTokens } from "./designTokens";

import type { ThemeSpec, ThemeTokens, ThemeWarning } from "./designTokens";

type RGB = [number, number, number];

const rgb = (hex: string): RGB =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const toHex = (color: RGB) =>
  `#${color
    .map((value) =>
      Math.round(Math.max(0, Math.min(255, value)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const mix = (a: string, b: string, t: number) => {
  const [from, to] = [rgb(a), rgb(b)];
  return toHex(from.map((value, i) => value + (to[i] - value) * t) as RGB);
};
const rgba = (color: string, alpha: number) =>
  `rgba(${rgb(color).join(", ")}, ${alpha})`;

const luminance = (color: string) => {
  const [r, g, b] = rgb(color).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2 contrast ratio of two hex colors */
export const contrastRatio = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

// a frame outline sits behind the ink; light ink on a dark canvas needs a
// little more of it to stay visible
const FRAME_ALPHA = { light: 0.2, dark: 0.35 } as const;

const SHADOWS: Record<ThemeSpec["surface"]["shadow"], (ink: string) => string> =
  {
    none: (ink) => `0 0 0 1px ${rgba(ink, 0.14)}`,
    soft: (ink) =>
      `0 0 0 1px ${rgba(ink, 0.1)}, 0 10px 28px -14px ${rgba(ink, 0.3)}`,
    long: (ink) =>
      `0 0 0 1px ${rgba(ink, 0.12)}, 26px 30px 44px -20px ${rgba(ink, 0.38)}`,
    hard: (ink) => `0 0 0 2px ${ink}, 5px 5px 0 2px ${ink}`,
  };

/**
 * `--canvas-sticky-note-shadow` and `--canvas-sticky-note-edge`, in scene
 * units. soft is the editor's built-in shadow; hard is the offset block of a
 * brutalist panel. hairline is the panel ring (`SHADOWS.none`) in the note
 * ink, which reads on every paper, so a white note on a pale board keeps an
 * edge; the built-in 8% black does not.
 */
const NOTE_SHADOWS: Record<
  ThemeSpec["note"]["shadow"],
  (ink: string) => string
> = {
  none: () => "none",
  soft: () => "3 3 rgba(0, 0, 0, 0.16)",
  lifted: () => "6 8 10 rgba(0, 0, 0, 0.2)",
  hard: (ink) => `5 5 ${ink}`,
};
const NOTE_EDGES: Record<
  ThemeSpec["note"]["edge"],
  (colors: { ink: string; accent: string }) => string
> = {
  none: () => "none",
  hairline: ({ ink }) => `1 ${rgba(ink, 0.14)}`,
  ink: ({ ink }) => `2 ${ink}`,
  accent: ({ accent }) => `1 ${rgba(accent, 0.9)}`,
};

const STROKE_SHADES = [0.82, 0.62, 0.42, 0.2, 0];
const GENERIC_FONTS = [
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
];
const FILL_WASH = 0.68;
/** a paper moved further than this share of the way warns on the note ink */
const NOTE_PAPER_MOVE_LIMIT = 0.15;

const generate = (
  tokens: ThemeSpec,
): { css: string; warnings: ThemeWarning[]; mode: "light" | "dark" } => {
  const warnings: ThemeWarning[] = [];
  const mode =
    tokens.mode ?? (luminance(tokens.canvas) < 0.18 ? "dark" : "light");
  const dark = mode === "dark";
  // dark mode shows element colors through a filter, so store the inverse
  const store = (color: string) =>
    dark && color !== "transparent" ? removeDarkModeFilter(color) : color;
  const shown = (color: string) => (dark ? applyDarkModeFilter(color) : color);

  /**
   * moves `color` away from `background` until the pair reaches `ratio`;
   * reported against `token` when the tokens caused it, silent (`null`) for
   * colors the generator derived itself
   */
  const legible = (
    token: string | null,
    color: string,
    background: string,
    ratio: number,
    purpose: string,
  ) => {
    const target = luminance(background) > 0.4 ? "#000000" : "#ffffff";
    let result = color;
    for (
      let t = 0.05;
      contrastRatio(result, background) < ratio && t <= 1;
      t += 0.05
    ) {
      result = mix(color, target, t);
    }
    if (result !== color && token) {
      warnings.push({
        token,
        from: color,
        to: result,
        reason: `${purpose}: ${contrastRatio(color, background).toFixed(
          2,
        )}:1 on ${background}, needs ${ratio}:1`,
      });
    }
    return result;
  };

  const { canvas, surface } = tokens;
  const panel = surface.panel ?? mix(canvas, "#ffffff", dark ? 0.04 : 0.35);
  const input = mix(panel, dark ? "#000000" : "#ffffff", 0.35);
  const ink = legible("ink", tokens.ink, panel, 7, "UI text on panels");
  const muted = legible(
    null,
    mix(ink, panel, 0.45),
    panel,
    4.5,
    "secondary text on panels",
  );
  // the hint under the toolbar sits on the canvas, not a panel
  const hint = legible(null, mix(ink, canvas, 0.45), canvas, 4.5, "hint text");
  const hover = mix(panel, ink, 0.06);
  const active = surface.active ?? mix(panel, tokens.accent, dark ? 0.3 : 0.22);
  // the selected tool's icon, and the help dialog's keycaps (same surface)
  const onActive = legible(
    surface.active ? "surface.active" : "accent",
    ink,
    active,
    4.5,
    "text on the selected state",
  );
  const border =
    surface.border === "bold"
      ? ink
      : mix(panel, ink, surface.border === "none" ? 0.08 : 0.16);
  const accent = legible(
    "accent",
    tokens.accent,
    canvas,
    3,
    "selection on the canvas",
  );
  const primary = dark ? accent : ink;
  // icons on a primary fill: the selected sidebar tab, the primary buttons
  const onPrimary = legible(null, panel, primary, 4.5, "icons on primary");

  // a board keeps ink drawn under other themes: a canvas of the opposite
  // lightness to the mode can hide all of it
  const canvasIsDark = luminance(canvas) < 0.18;
  if (canvasIsDark !== dark) {
    warnings.push({
      token: "mode",
      from: mode,
      to: mode,
      reason: dark
        ? "dark mode on a light canvas: ink drawn under other themes displays light and may be invisible"
        : "light mode on a dark canvas: ink drawn under other themes (black by default) may be invisible",
    });
  }

  const elementInk = legible("ink", tokens.ink, canvas, 7, "ink on the canvas");
  const inkShown = shown(store(elementInk));
  // the first four palette colors are the stroke swatches: their lines must
  // show. Only the stroke shades move; fills keep the token's hue.
  const lineColors = tokens.palette.map((color, i) =>
    i < 4
      ? legible(`palette[${i}]`, color, canvas, 3, "lines on the canvas")
      : color,
  );
  const hues = [elementInk, ...tokens.palette];
  const lineHues = [elementInk, ...lineColors];
  if (dark) {
    hues.forEach((color, i) => {
      const displayed = shown(store(color));
      const [a, b] = [rgb(color), rgb(displayed)];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 40) {
        warnings.push({
          token: i ? `palette[${i - 1}]` : "ink",
          from: color,
          to: displayed,
          reason:
            "dark mode's color filter cannot display this color; elements show it as the `to` color",
        });
      }
    });
  }
  const ramp = (color: string, steps: number[]) =>
    steps.map((t) => store(mix(color, canvas, t)));
  const strokeEntries = lineHues.map((hue) => ramp(hue, STROKE_SHADES));
  // shade 1 is the wash under ink labels: paled until the label reads
  const fillWashes: string[] = [];
  const fillEntries = hues.map((hue, i) => {
    let wash = FILL_WASH;
    while (
      wash < 0.95 &&
      contrastRatio(inkShown, shown(store(mix(hue, canvas, wash)))) < 4.5
    ) {
      wash += 0.03;
    }
    if (wash > FILL_WASH && i > 0) {
      warnings.push({
        token: `palette[${i - 1}]`,
        from: mix(hue, canvas, FILL_WASH),
        to: mix(hue, canvas, wash),
        reason: "the background wash was too strong for ink labels",
      });
    }
    fillWashes.push(mix(hue, canvas, wash));
    return ramp(hue, [Math.max(0.86, wash + 0.12), wash, 0.48, 0.24, 0]);
  });
  const washes = (tokens.washes ?? [0, 1, 2, 3]).map(
    (i) => fillEntries[i + 1][1],
  );

  // the note ink sits on its paper, never on the canvas: white type on black
  // cards is fine on a white board
  const noteInk = tokens.note.ink ?? elementInk;
  const noteInkShown = shown(store(noteInk));
  const onPaper = (paper: string) =>
    contrastRatio(noteInkShown, shown(store(paper)));
  // a failing paper fades toward the canvas; when the canvas fails the ink
  // too (an inverse note), it moves away from the ink instead
  const paperTarget =
    onPaper(canvas) >= 4.5
      ? canvas
      : onPaper("#000000") > onPaper("#ffffff")
      ? "#000000"
      : "#ffffff";
  /** the paper, and how far toward `paperTarget` it had to move */
  const notePaper = (paper: string, token: string | null) => {
    let moved = 0;
    while (moved < 1 && onPaper(mix(paper, paperTarget, moved)) < 4.5) {
      moved = Math.min(1, moved + 0.03);
    }
    const result = mix(paper, paperTarget, moved);
    if (moved > 0 && token) {
      warnings.push({
        token,
        from: paper,
        to: result,
        reason: `note ink on the paper: ${onPaper(paper).toFixed(
          2,
        )}:1, needs 4.5:1`,
      });
    }
    return { paper: result, moved };
  };
  if (dark) {
    tokens.note.papers.forEach((paper, i) => {
      const displayed = shown(store(paper));
      const [a, b] = [rgb(paper), rgb(displayed)];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 40) {
        warnings.push({
          token: `note[${i}]`,
          from: paper,
          to: displayed,
          reason:
            "dark mode's color filter cannot display this color; notes show it as the `to` color",
        });
      }
    });
  }
  // washes are the papers only without `color.note`; else they pad the picks
  const washPapers = fillWashes
    .slice(1, 6)
    .map((wash) =>
      notePaper(
        wash,
        tokens.note.ink && !tokens.note.papers.length ? "noteInk" : null,
      ),
    );
  const papers = tokens.note.papers.length
    ? tokens.note.papers.map((paper, i) => notePaper(paper, `note[${i}]`))
    : washPapers;
  // a paper moved far has lost its color: say so on the ink, the token that
  // usually caused it, so notes never fade into the canvas silently
  const paled = papers.filter(({ moved }) => moved > NOTE_PAPER_MOVE_LIMIT);
  if (paled.length) {
    const most = Math.max(...paled.map(({ moved }) => moved));
    warnings.push({
      token: "noteInk",
      from: noteInk,
      to: noteInk,
      reason: `${paled.length} of ${
        papers.length
      } note papers moved ${Math.round(
        most * 100,
      )}% toward ${paperTarget} for this ink to reach 4.5:1${
        most === 1 ? ", all the way: those notes lost their color" : ""
      }; change the ink or the papers`,
    });
  }
  // a theme's own papers, then its washes, so every pick slot has a color
  const paperPicks = [
    ...new Set([...papers, ...washPapers].map(({ paper }) => paper)),
  ]
    .slice(0, 5)
    .map(store);

  // the palette's controls: the accent, the selected tool filled with it
  // under an icon that reads at 4.5:1, a fill lit from above, and marks
  // in the theme's own line colors
  const controlAccent = legible(null, accent, panel, 3, "controls' accent");
  // the icon takes the panel color, so moving the fill away from it serves
  // both the icon and the fill's step out of the ring
  const onSelected = panel;
  const selected = legible(
    null,
    controlAccent,
    onSelected,
    4.5,
    "the selected tool's icon",
  );
  const flat = surface.shadow === "hard" || surface.border === "bold";
  const controls = {
    "--control-accent": controlAccent,
    "--control-selected": selected,
    "--control-on-selected": onSelected,
    "--control-surface-raised": mix(panel, "#ffffff", dark ? 0.1 : 0.55),
    "--control-surface-hover": mix(hover, controlAccent, 0.08),
    "--control-surface-active": mix(panel, controlAccent, dark ? 0.28 : 0.18),
    "--control-ink-disabled": mix(ink, panel, 0.6),
    "--control-highlight": flat
      ? "transparent"
      : rgba("#ffffff", dark ? 0.1 : 0.65),
    "--control-lift": dark
      ? "0 1px 3px rgba(0, 0, 0, 0.5)"
      : `0 1px 2px ${rgba(ink, 0.2)}`,
    "--control-glow": rgba(selected, 0.45),
    "--control-mark-1": lineColors[0] ?? controlAccent,
    "--control-mark-2": lineColors[1] ?? controlAccent,
    "--control-mark-3": lineColors[2] ?? controlAccent,
    "--control-note": papers[0].paper,
  };

  const list = (entries: string[][]) =>
    entries.map((entry) => entry.join(" ")).join(",\n    ");
  const shadow =
    surface.border === "bold" && surface.shadow !== "hard"
      ? `0 0 0 2px ${ink}`
      : SHADOWS[surface.shadow](ink);
  const radius = `${surface.radius}px`;
  const { pen } = tokens;
  const optional = (name: string, value: number | undefined) =>
    value === undefined ? "" : `\n  ${name}: ${value};`;

  const css = `/* ${tokens.name}. mode: ${mode} */
/*
${tokens.description.replace(/(.{1,72})(\s|$)/g, " * $1\n").trimEnd()}
 *
 * Generated from theme tokens; edit the tokens, not this file.
 */
:scope,
:scope.theme--dark {
  --canvas-mode: ${mode};
  --canvas-background: ${
    typeof tokens.backdrop === "string" ? "transparent" : canvas
  };
  --canvas-grid-color: ${rgba(tokens.grid.color, tokens.grid.minor)};
  --canvas-grid-bold-color: ${rgba(tokens.grid.color, tokens.grid.major)};
  --canvas-grid-style: ${tokens.grid.style};${
    typeof tokens.backdrop === "object"
      ? `
  --canvas-backdrop: url("${tokens.backdrop.image}")${
          tokens.backdrop.size === undefined ? "" : ` ${tokens.backdrop.size}`
        };
  --canvas-backdrop-export: ${tokens.backdrop.export ? "on" : "off"};`
      : ""
  }
  --canvas-handle-fill: ${panel};
  --canvas-frame-color: ${rgba(
    elementInk,
    tokens.frame.alpha ?? FRAME_ALPHA[mode],
  )};
  --canvas-frame-width: ${tokens.frame.width};
  --canvas-frame-radius: ${tokens.frame.radius};
  --canvas-frame-name-color: ${muted};
  --canvas-frame-name-size: ${tokens.frame.nameSize};
  --canvas-sticky-note-shadow: ${NOTE_SHADOWS[tokens.note.shadow](
    noteInkShown,
  )};
  --canvas-sticky-note-edge: ${NOTE_EDGES[tokens.note.edge]({
    ink: noteInkShown,
    accent,
  })};
  --color-selection: ${accent};

  --element-stroke-color: ${store(elementInk)};
  --element-background-color: transparent;
  --element-fill-style: ${tokens.stroke.fill};
  --element-stroke-width: ${tokens.stroke.width};
  --element-roughness: ${tokens.stroke.roughness};
  --element-roundness: ${tokens.stroke.roundness};
  --element-arrow-type: ${tokens.stroke.arrowType};
  --element-start-arrowhead: none;
  --element-end-arrowhead: ${tokens.stroke.arrowhead};
  --element-font-family: "${tokens.type.canvas}";
  --element-font-size: ${tokens.type.size};
  --element-freedraw-variability: ${pen.pressure ? "variable" : "constant"};
  --element-freedraw-width: ${pen.width};${optional(
    "--element-freedraw-thinning",
    pen.thinning,
  )}${optional("--element-freedraw-taper", pen.taper)}${optional(
    "--element-freedraw-streamline",
    pen.streamline,
  )}
  --color-picks-stroke: ${strokeEntries
    .slice(0, 5)
    .map((entry) => entry[4])
    .join(" ")};
  --color-picks-background: transparent ${washes.join(" ")};
  --color-palette-stroke: ${list(strokeEntries)};
  --color-palette-background: transparent,
    ${list(fillEntries.slice(1))};

  --sticky-note-background-color: ${paperPicks[0]};
  --sticky-note-stroke-color: ${store(noteInk)};
  --color-picks-sticky-note-background: ${paperPicks.join(" ")};
  --color-picks-sticky-note-stroke: ${[
    store(noteInk),
    ...strokeEntries.slice(1, 5).map((entry) => entry[4]),
  ].join(" ")};

  --ui-font: ${tokens.type.ui
    .map((family) => (GENERIC_FONTS.includes(family) ? family : `"${family}"`))
    .join(", ")}, system-ui, sans-serif;
  --text-primary-color: ${ink};
  --color-on-surface: ${ink};
  --icon-fill-color: ${ink};
  --popup-text-color: ${ink};
  --keybinding-color: ${muted};
  --color-gray-60: ${muted};
  --input-label-color: ${muted};

  --island-bg-color: ${panel};
  --island-bg-color-alt: ${panel};
  --popup-bg-color: ${panel};
  --sidebar-bg-color: ${panel};
  --default-bg-color: ${panel};
  --popup-secondary-bg-color: ${hover};
  --input-bg-color: ${input};
  --input-border-color: ${border};
  --input-hover-bg-color: ${hover};

  --color-surface-lowest: ${input};
  --color-surface-low: ${hover};
  --color-surface-mid: ${hover};
  --color-surface-high: ${hover};
  --color-surface-primary-container: ${active};
  --color-on-primary-container: ${onActive};

  --color-primary: ${primary};
  --color-primary-darker: ${primary};
  --color-primary-darkest: ${primary};
  --color-primary-hover: ${primary};
  --color-primary-light: ${active};
  --color-primary-light-darker: ${active};
  --color-icon-white: ${onPrimary};
  --color-brand-hover: ${primary};
  --color-brand-active: ${primary};
  --select-highlight-color: ${accent};
  --focus-highlight-color: ${accent};

  --button-hover-bg: ${hover};
  --button-active-bg: ${active};
  --button-active-border: ${primary};
  --button-gray-1: ${hover};
  --button-gray-2: ${hover};
  --button-gray-3: ${active};
  --default-border-color: ${border};
  --dialog-border-color: ${border};
  --sidebar-border-color: ${border};
  --color-border-outline: ${muted};
  --color-border-outline-variant: ${border};

  --border-radius-md: ${radius};
  --border-radius-lg: ${radius};
  --shadow-island: ${shadow};
  --shadow-island-stronger: ${shadow};
  --modal-shadow: ${shadow};
  --sidebar-shadow: ${shadow};
  --library-dropdown-shadow: ${shadow};
  --overlay-bg-color: ${rgba(canvas, 0.72)};
  --color-slider-track: ${border};
  --color-slider-thumb: ${primary};

${Object.entries(controls)
  .map(([name, value]) => `  ${name}: ${value};`)
  .join("\n")}
}

:scope .HintViewer {
  --color-gray-40: ${hint};
}

:scope .HelpDialog__key {
  color: ${onActive};
}

:scope [data-radix-popper-content-wrapper] .Island {
  background: ${panel};
}
${
  typeof tokens.backdrop === "string"
    ? `
:scope {
  background: ${tokens.backdrop};
}
`
    : ""
}${tokens.extra ? `\n${tokens.extra.trim()}\n` : ""}`;

  return { css, warnings, mode };
};

/**
 * Turns a design tokens document (DTCG 2025.10) into a stylesheet for the
 * `css` prop. Derives panels, states, borders, shadows, shade ramps, swatches
 * and palettes, and moves any color that would make text or ink illegible
 * until it passes WCAG contrast. Each warning names the token path behind
 * it: a color it moved, a value it could not read, a role it filled or a
 * token it ignored. `mode` is the mode it painted in.
 */
export const generateThemeCss = (
  tokens: ThemeTokens,
): { css: string; warnings: ThemeWarning[]; mode: "light" | "dark" } => {
  const { spec, paths, warnings } = readThemeTokens(tokens);
  const generated = generate(spec);
  return {
    css: generated.css,
    mode: generated.mode,
    warnings: [
      ...warnings,
      ...generated.warnings.map((warning) => ({
        ...warning,
        token: paths[warning.token] ?? warning.token,
      })),
    ],
  };
};
