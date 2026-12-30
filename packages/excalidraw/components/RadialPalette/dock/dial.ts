/**
 * The dial's stops: the ring's tools and the eraser, then the host's
 * actions. A spin steps through them and wraps.
 */

import { RADIAL_TOOLS } from "../radialTools";

import type { AppState } from "../../../types";
type ToolType = AppState["activeTool"]["type"];
export const DIAL_TOOLS = [...RADIAL_TOOLS, "eraser"] as const;
export const startOf = (tool: ToolType, tools = DIAL_TOOLS): number =>
  Math.max(
    0,
    tools.findIndex((each) => each === tool),
  );

export type Stop =
  | Readonly<{ kind: "tool"; index: number }>
  | Readonly<{ kind: "host"; host: number }>;

export const spin = (
  at: number,
  delta: number,
  items: number,
  hosts: number,
): number => {
  const stops = items + hosts;
  if (stops <= 0) {
    return at;
  }
  return (((at + delta) % stops) + stops) % stops;
};

export const stopAt = (at: number, items: number): Stop =>
  at < items ? { kind: "tool", index: at } : { kind: "host", host: at - items };
