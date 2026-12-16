import { t } from "../../i18n";
import { TOOLS } from "../Tools";
import { DotsHorizontalIcon } from "../icons";

import { CHIP_RADIUS } from "./equipped";

import type { AppState, RadialDockHost } from "../../types";

type ToolType = AppState["activeTool"]["type"];

export const chipIcon = (tool: ToolType) =>
  tool === "custom" ? DotsHorizontalIcon : TOOLS[tool].icon;

export const toolLabel = (tool: ToolType) =>
  tool === "custom" ? t("radialPalette.menu") : t(`toolBar.${tool}`);

/** Fixed-size rim targets stay thumb-sized when the ring scales down. */
export const PaletteAction = (
  props: {
    onPick: () => void;
  } & (
    | { at?: { x: number; y: number }; host: RadialDockHost }
    | {
        at: { x: number; y: number };
        host?: never;
        label: string;
        icon: React.ReactNode;
      }
  ),
) => {
  const { at, host, onPick } = props;
  const label = host ? host.label : props.label;
  return (
    <button
      type="button"
      className={
        host
          ? at
            ? "RadialPalette__host"
            : "palette-dock__host"
          : "RadialPalette__equipped"
      }
      data-testid={host ? undefined : "radial-palette-equipped"}
      data-host={host?.id}
      tabIndex={0}
      aria-label={label}
      aria-pressed={host?.on}
      title={label}
      style={
        at
          ? {
              left: at.x - CHIP_RADIUS,
              top: at.y - CHIP_RADIUS,
              width: CHIP_RADIUS * 2,
              height: CHIP_RADIUS * 2,
            }
          : undefined
      }
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onPick();
      }}
    >
      <span className="RadialPalette__equipped-icon" aria-hidden="true">
        {host ? host.glyph : props.icon}
      </span>
    </button>
  );
};
