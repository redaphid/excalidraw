import { FRAME_STYLE, THEME, frameNameHalo } from "@excalidraw/common";

import type { Theme } from "@excalidraw/element/types";

import type { CanvasTheme } from "./cssTheme";

/** the editor's UI font, for a theme that does not name one */
const DEFAULT_NAME_FONT_FAMILY =
  "Assistant, system-ui, BlinkMacSystemFont, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif";

/** How frames look on screen: the theme's values over the built-in style.
 * Widths, radii and sizes are in screen pixels. `paper` is what the canvas is
 * painted with under the names. */
export const getFrameStyle = (
  canvasTheme: CanvasTheme | undefined,
  theme: Theme,
  paper?: string,
) => {
  const nameColor =
    canvasTheme?.frameNameColor ??
    (theme === THEME.DARK
      ? FRAME_STYLE.nameColorDarkTheme
      : FRAME_STYLE.nameColorLightTheme);
  return {
    color:
      canvasTheme?.frameColor ??
      (theme === THEME.DARK
        ? FRAME_STYLE.outlineColorDarkTheme
        : FRAME_STYLE.outlineColor),
    /** the editor draws wireframe-to-code frames in its own mint */
    magicColor:
      theme === THEME.LIGHT
        ? FRAME_STYLE.magicStrokeColor
        : FRAME_STYLE.magicStrokeColorDarkTheme,
    width: canvasTheme?.frameWidth ?? FRAME_STYLE.outlineWidth,
    radius: canvasTheme?.frameRadius ?? FRAME_STYLE.radius,
    corner: canvasTheme?.frameCorner ?? FRAME_STYLE.cornerLength,
    nameColor,
    nameHalo: frameNameHalo(nameColor, paper, canvasTheme?.frameNameHalo),
    nameSize: canvasTheme?.frameNameSize ?? FRAME_STYLE.nameFontSize,
    nameFontFamily:
      canvasTheme?.frameNameFontFamily ?? DEFAULT_NAME_FONT_FAMILY,
  };
};
