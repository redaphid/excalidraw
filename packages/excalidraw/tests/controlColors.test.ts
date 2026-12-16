import fs from "node:fs";
import path from "node:path";

import { contrastRatio, generateThemeCss } from "@excalidraw/common";

import catalog from "../themes/index.json";

const read = (file: string) =>
  fs.readFileSync(path.resolve(__dirname, file), "utf8");

const THEME_SCSS = read("../css/theme.scss");

/** the custom properties a stylesheet declares, the first of each name */
const declarations = (css: string) => {
  const found = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/(--[\w-]+):\s*([^;{}]+);/g)) {
    if (!found.has(name)) {
      found.set(name, value.trim());
    }
  }
  return found;
};

// the editor's own values, before any `@supports` refinement or dark block
const DEFAULTS = declarations(THEME_SCSS);

const toRgb = (color: string): number[] => {
  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  }
  const rgb = color.match(/^rgba?\(([^)]+)\)$/)?.[1];
  if (!rgb) {
    throw new Error(`not a color: ${color}`);
  }
  return rgb.split(/[\s,/]+/).map(Number);
};

/** an opaque hex: a translucent color shows over `under` */
const opaque = (color: string, under = "#ffffff") => {
  const [r, g, b, a = 1] = toRgb(color);
  const below = toRgb(under);
  return `#${[r, g, b]
    .map((value, i) =>
      Math.round(value * a + below[i] * (1 - a))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

/** a role's value under a theme: the theme's own, else the editor's */
const resolver = (css: string) => {
  const theme = declarations(css);
  const resolve = (name: string): string => {
    const value = theme.get(name) ?? DEFAULTS.get(name);
    if (!value) {
      throw new Error(`${name} is not set`);
    }
    const ref = value.match(/^var\((--[\w-]+)\)$/)?.[1];
    return ref ? resolve(ref) : value;
  };
  return resolve;
};

const controls = (css: string) => {
  const resolve = resolver(css);
  const canvas = resolve("--canvas-background");
  const surface = opaque(
    resolve("--control-surface"),
    canvas === "transparent" ? "#ffffff" : opaque(canvas),
  );
  const selected = opaque(resolve("--control-selected"), surface);
  return {
    themeAccent: opaque(resolve("--color-selection"), surface),
    accent: opaque(resolve("--control-accent"), surface),
    surface,
    selected,
    onSelected: opaque(resolve("--control-on-selected"), selected),
  };
};

const ROLES = [
  "--control-accent",
  "--control-selected",
  "--control-on-selected",
  "--control-surface-raised",
  "--control-surface-hover",
  "--control-surface-active",
  "--control-ink-disabled",
  "--control-highlight",
  "--control-lift",
  "--control-glow",
  "--control-mark-1",
  "--control-mark-2",
  "--control-mark-3",
  "--control-note",
];

describe("the palette controls under every sample theme", () => {
  const themes = catalog.themes.map(({ name, generated }) => ({
    name,
    generated,
    css: read(`../themes/${name}.css`),
  }));

  it.each(themes)("fills $name's selected tool with its accent", ({ css }) => {
    const { themeAccent, selected } = controls(css);
    // the accent itself, or deepened a little so its icon reads
    expect(contrastRatio(selected, themeAccent)).toBeLessThanOrEqual(2.2);
  });

  // focus outlines, the slider's value, the open group, the current colour
  it.each(themes)("rings $name's controls in its accent at 3:1", ({ css }) => {
    const { themeAccent, accent, surface } = controls(css);
    expect(contrastRatio(accent, surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(accent, themeAccent)).toBeLessThanOrEqual(2.2);
  });

  it.each(themes)(
    "sets $name's selected tool apart from the ring at 3:1",
    ({ css }) => {
      const { selected, surface } = controls(css);
      expect(contrastRatio(selected, surface)).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(themes)(
    "draws $name's selected icon at 3:1, and 4.5:1 when generated",
    ({ css, generated }) => {
      const { selected, onSelected } = controls(css);
      expect(contrastRatio(onSelected, selected)).toBeGreaterThanOrEqual(
        generated ? 4.5 : 3,
      );
    },
  );

  it.each(themes.filter(({ generated }) => generated))(
    "gives $name every control role",
    ({ css }) => {
      const theme = declarations(css);
      expect(ROLES.filter((role) => !theme.has(role))).toEqual([]);
    },
  );
});

describe("generateThemeCss's control roles", () => {
  it("deepens a pale accent until the selected icon reads at 4.5:1", () => {
    const { css } = generateThemeCss({
      color: {
        $type: "color",
        canvas: { $value: "#ffffff" },
        ink: { $value: "#1e1e1e" },
        accent: { $value: "#ffd43b" },
      },
    });
    const { selected, onSelected, surface } = controls(css);
    expect(contrastRatio(onSelected, selected)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(selected, surface)).toBeGreaterThanOrEqual(3);
  });
});
