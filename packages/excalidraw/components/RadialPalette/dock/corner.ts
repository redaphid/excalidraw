/**
 * Where the edge dial sits: the edge, how far along it, and the way it
 * spins. A dock is kept as `edge:start|end:px`, measured from the end it
 * is nearer, so a resize or a fold keeps it by the same corner.
 */

import { FAN_DOCK_RADIUS } from "../cornerFan";

import type { FanCorner } from "../cornerFan";
type Edge = "left" | "right" | "top" | "bottom";
export type Dock = Readonly<{ edge: Edge; at: number; spin: 1 | -1 }>;
const SNAP_PX = 120;
type Point = Readonly<{ x: number; y: number }>;
type Screen = Readonly<{ width: number; height: number }>;
const edgeLength = (edge: Edge, screen: Screen) =>
  edge === "left" || edge === "right" ? screen.height : screen.width;
const clampAt = (edge: Edge, screen: Screen, at: number): number =>
  Math.min(
    Math.max(0, at),
    Math.max(0, edgeLength(edge, screen) - FAN_DOCK_RADIUS),
  );

export const dockNear = (
  at: Point,
  screen: Screen,
  reach = SNAP_PX,
): Dock | null => {
  const dists: readonly { edge: Edge; dist: number; along: number }[] = [
    { edge: "left", dist: at.x, along: at.y },
    { edge: "right", dist: screen.width - at.x, along: at.y },
    { edge: "top", dist: at.y, along: at.x },
    { edge: "bottom", dist: screen.height - at.y, along: at.x },
  ];
  const near = dists
    .filter((d) => d.dist <= reach)
    .sort((a, b) => a.dist - b.dist)[0];
  if (!near) {
    return null;
  }
  const along = clampAt(near.edge, screen, near.along);
  return {
    edge: near.edge,
    at: along,
    spin: along < edgeLength(near.edge, screen) / 2 ? 1 : -1,
  };
};

export const dockKey = (dock: Dock, screen: Screen): string =>
  dock.spin === 1
    ? `${dock.edge}:start:${dock.at}`
    : `${dock.edge}:end:${Math.max(
        0,
        edgeLength(dock.edge, screen) - FAN_DOCK_RADIUS - dock.at,
      )}`;

export const dockFrom = (
  stored: string | null,
  screen: Screen,
): Dock | null => {
  if (!stored) {
    return null;
  }
  const [edge, at, by] = stored.split(":");
  if (
    (edge === "left" ||
      edge === "right" ||
      edge === "top" ||
      edge === "bottom") &&
    (at === "start" || at === "end")
  ) {
    const n = Number(by);
    if (by === undefined || !Number.isFinite(n)) {
      return null;
    }
    const along =
      at === "start" ? n : edgeLength(edge, screen) - FAN_DOCK_RADIUS - n;
    return {
      edge,
      at: clampAt(edge, screen, along),
      spin: at === "start" ? 1 : -1,
    };
  }
  return null;
};
export const dockSigns = (dock: Dock) => {
  const axis =
    dock.edge === "left" || dock.edge === "right"
      ? ("y" as const)
      : ("x" as const);
  const pull =
    dock.edge === "left"
      ? { x: 1, y: 0 }
      : dock.edge === "right"
      ? { x: -1, y: 0 }
      : dock.edge === "top"
      ? { x: 0, y: 1 }
      : { x: 0, y: -1 };
  return { axis, spin: dock.spin, pull };
};

export const nearestCorner = (dock: Dock, screen: Screen): FanCorner => {
  const first = dock.at < edgeLength(dock.edge, screen) / 2;
  switch (dock.edge) {
    case "left":
      return first ? "top-left" : "bottom-left";
    case "right":
      return first ? "top-right" : "bottom-right";
    case "top":
      return first ? "top-left" : "top-right";
    case "bottom":
      return first ? "bottom-left" : "bottom-right";
  }
};

const storageKey = "excalidraw-radial-dock";
export const loadDock = (win: Window) => {
  try {
    return win.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
};
export const saveDock = (win: Window, key: string | null) => {
  try {
    if (key === null) {
      return win.localStorage.removeItem(storageKey);
    }
    win.localStorage.setItem(storageKey, key);
  } catch {}
};
