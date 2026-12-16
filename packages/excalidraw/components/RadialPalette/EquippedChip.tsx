import { t } from "../../i18n";
import { TOOLS } from "../Tools";
import { DotsHorizontalIcon } from "../icons";

import { CHIP_RADIUS } from "./equipped";

import type { AppState } from "../../types";

type ToolType = AppState["activeTool"]["type"];

export const chipIcon = (tool: ToolType) =>
  tool === "custom" ? DotsHorizontalIcon : TOOLS[tool].icon;

export const toolLabel = (tool: ToolType) =>
  tool === "custom" ? t("radialPalette.menu") : t(`toolBar.${tool}`);

/** Fixed-size rim targets stay thumb-sized when the ring scales down. */
export const RimButton = ({
  at,
  host,
  active,
  label,
  icon,
  onPick,
}: {
  at: { x: number; y: number };
  host?: string;
  active?: boolean;
  label: string;
  icon: React.ReactNode;
  onPick: () => void;
}) => (
  <button
    type="button"
    className="RadialPalette__equipped"
    data-testid={host ? undefined : "radial-palette-equipped"}
    data-host={host}
    aria-label={label}
    aria-pressed={active}
    title={label}
    tabIndex={0}
    style={{
      left: at.x - CHIP_RADIUS,
      top: at.y - CHIP_RADIUS,
      width: CHIP_RADIUS * 2,
      height: CHIP_RADIUS * 2,
    }}
    onPointerDown={(event) => event.stopPropagation()}
    onClick={(event) => {
      event.stopPropagation();
      onPick();
    }}
  >
    <span className="RadialPalette__equipped-icon" aria-hidden="true">
      {icon}
    </span>
  </button>
);
