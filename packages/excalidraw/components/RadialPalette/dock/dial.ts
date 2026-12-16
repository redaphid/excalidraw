import { RADIAL_TOOLS } from "../radialTools";

import { fanPath } from "./fan";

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

export const HOST_ARC = { inner: 92, outer: 148, from: 40, to: 90 } as const;

type Arc = Readonly<{ inner: number; outer: number; from: number; to: number }>;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export const hostCell = (i: number, count: number, arc: Arc = HOST_ARC) => {
  const width = (arc.to - arc.from) / count;
  return { from: arc.from + i * width, to: arc.from + (i + 1) * width };
};

export const hostSpot = (i: number, count: number, arc: Arc = HOST_ARC) => {
  const cell = hostCell(i, count, arc);
  const angle = radians((cell.from + cell.to) / 2);
  const r = (arc.inner + arc.outer) / 2;
  return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
};

export const hostPath = (i: number, count: number, size: number) =>
  fanPath(hostCell(i, count), size, HOST_ARC);
