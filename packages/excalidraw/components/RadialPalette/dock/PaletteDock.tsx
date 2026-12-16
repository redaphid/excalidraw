import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";

import { useUIAppState } from "../../../context/ui-appState";
import { t } from "../../../i18n";
import { useApp } from "../../App";
import { chipIcon, toolLabel } from "../EquippedChip";
import { InkSwatches } from "../InkSwatches";
import { safeAreaInsets } from "../hostChrome";
import { FAN_DOCK_RADIUS as DOCK_RADIUS } from "../cornerFan";

import { type Dock, nearestCorner } from "./corner";

import "./PaletteDock.scss";
import { DIAL_TOOLS, spin, startOf, stopAt } from "./dial";
import { FAN, FAN_BOX, fanCells, fanPath } from "./fan";
import { DETENT_PX } from "./flick";
import {
  type Gesture,
  HOLD_MS,
  hold,
  lift,
  move,
  press,
  type Sample,
} from "./gesture";

import { tick } from "./haptics";

import type { CSSProperties, PointerEvent, ReactNode } from "react";
import type { RadialTraceGroup, ClientPoint } from "../radialPaletteController";
import type { HostInsets } from "../hostChrome";
import type { FanTarget, FanCorner } from "../cornerFan";

const DETENT_DEGREES = 15;

export type RadialDockHost = Readonly<{
  id: string;
  label: string;
  glyph: ReactNode;
  on: boolean;
  glows?: boolean;
  act: () => void;
  leave?: () => void;
}>;

const TOOLS = DIAL_TOOLS.length;

const sampleOf = (event: PointerEvent): Sample => ({
  x: event.clientX,
  y: event.clientY,
  t: event.timeStamp,
});

const cornerPoint = (corner: FanCorner, box: DOMRect) => ({
  x: corner.endsWith("left") ? box.left : box.right,
  y: corner.startsWith("top") ? box.top : box.bottom,
});

const keyOf = (target: FanTarget | null) =>
  !target
    ? ""
    : target.kind === "dock"
    ? "dock"
    : target.kind === "group"
    ? `g${target.group}`
    : `i${target.group}.${target.item}`;

const traceGroups = (hosts: readonly RadialDockHost[]): RadialTraceGroup[] =>
  hosts.length
    ? [
        {
          id: "hosts",
          label: t("radialPalette.menu"),
          items: hosts.map((host) => ({
            id: host.id,
            label: host.label,
            icon: host.glyph,
            pick: host.act,
          })),
        },
      ]
    : [];

const LIT_FAN = { inner: FAN.inner, outer: FAN.outer + FAN.lift };

const TICKS = Array.from(
  { length: 360 / DETENT_DEGREES },
  (_, i) => i * DETENT_DEGREES,
);

type Props = Readonly<{
  dock: Dock;
  button: React.RefObject<HTMLButtonElement | null>;
  onUndock: (at: ClientPoint) => void;
  hosts?: readonly RadialDockHost[];
  insets?: Partial<HostInsets>;
}>;

export const PaletteDock = ({
  dock,
  button,
  onUndock,
  hosts = [],
  insets = {},
}: Props) => {
  const app = useApp();
  const win = app.ownerWindow;
  const state = useUIAppState();
  const corner = nearestCorner(dock, state);
  const [pull, setPull] = useState(0);

  const [turn, setTurn] = useState(0);
  const [drift, setDrift] = useState(0);
  const gesture = useRef<Gesture | null>(null);
  const pointer = useRef<number | null>(null);
  const coasting = useRef<number[]>([]);

  const dial = useRef<number | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const palette = app.radialPalette.api;

  const holding = useRef<number | null>(null);
  const traced = useRef("");
  const [tracing, setTracing] = useState(false);

  const stopHolding = () => {
    if (holding.current !== null) {
      win.clearTimeout(holding.current);
    }
    holding.current = null;
  };

  // Read once as a gesture claims the dial. A saved position can now face
  // a shorter screen, or a different host header, after folding the device.
  const fanRoom = (node: HTMLButtonElement) => {
    const { offsetLeft, offsetTop, width, height } = app.state;
    const safe = safeAreaInsets(win, node);
    const origin = cornerPoint(corner, node.getBoundingClientRect());
    const x = origin.x - offsetLeft;
    const y = origin.y - offsetTop;
    const across = corner.endsWith("left")
      ? width - x - Math.max(safe.right, insets.right ?? 0)
      : x - Math.max(safe.left, insets.left ?? 0);
    const along = corner.startsWith("top")
      ? height - y - Math.max(safe.bottom, insets.bottom ?? 0)
      : y - Math.max(safe.top, insets.top ?? 0);
    return { origin, outer: Math.min(across, along) - 2 };
  };
  const [fanScale, setFanScale] = useState(1);

  const startTrace = () => {
    holding.current = null;
    const held = gesture.current;
    if (!held || held.mode !== "pending" || !button.current) {
      return;
    }
    gesture.current = hold(held);
    palette.trace.start({
      corner,
      ...fanRoom(button.current),
      inner: DOCK_RADIUS,
      extras: traceGroups(hosts),
    });
    traced.current = keyOf(palette.trace.target());
    setTracing(true);
    tick(win.navigator);
  };

  const endTrace = (pick: boolean) => {
    setTracing(false);
    traced.current = "";
    if (pick) {
      palette.trace.lift();
      return;
    }
    palette.trace.cancel();
  };

  useEffect(
    () => () => {
      if (holding.current !== null) {
        win.clearTimeout(holding.current);
      }
      palette.trace.cancel();
    },
    [palette, win],
  );
  const stops = TOOLS + hosts.length;

  const open = () => {
    const { width, height, offsetLeft, offsetTop } = app.state;
    palette.open({
      at: { x: offsetLeft + width / 2, y: offsetTop + height / 2 },
    });
  };

  const startSpin = () => {
    if (palette.state().open) {
      palette.close();
    }
    if (button.current) {
      setFanScale(
        Math.min(1, Math.max(0, fanRoom(button.current).outer) / FAN_BOX),
      );
    }
    dial.current = startOf(app.state.activeTool.type);
    setAt(dial.current);
  };

  const endSpin = () => {
    dial.current = null;
    setAt(null);
  };

  const detent = (delta: number) => {
    if (dial.current === null) {
      startSpin();
    }
    const to = spin(dial.current!, delta, TOOLS, hosts.length);
    dial.current = to;
    setAt(to);
    tick(win.navigator);
    setTurn((was) => was + delta);
  };

  const choose = () => {
    const from = dial.current;
    endSpin();
    if (from === null) {
      return;
    }
    const stop = stopAt(from, TOOLS);
    if (stop.kind === "host") {
      return hosts[stop.host]?.act();
    }
    const tool = DIAL_TOOLS[stop.index];
    if (!tool) {
      return;
    }
    for (const host of hosts) {
      host.leave?.();
    }
    app.radialPalette.pickTool(tool);
  };

  const stopCoast = () => {
    if (!coasting.current.length) {
      return false;
    }
    for (const timer of coasting.current) {
      win.clearTimeout(timer);
    }
    coasting.current = [];
    choosing.current();
    return true;
  };

  const choosing = useRef(choose);
  choosing.current = choose;

  const stopping = useRef(stopCoast);
  stopping.current = stopCoast;

  const stoppedBy = useRef<Event | null>(null);

  useEffect(() => {
    const onDown = (event: Event) => {
      if (stopping.current()) {
        stoppedBy.current = event;
      }
    };
    win.addEventListener("pointerdown", onDown, { capture: true });
    return () => {
      win.removeEventListener("pointerdown", onDown, { capture: true });
      for (const timer of coasting.current) {
        win.clearTimeout(timer);
      }
      coasting.current = [];
    };
  }, [win]);

  const onPointerDown = (
    event: PointerEvent<HTMLButtonElement>,
    source: "dial" | "grip",
  ) => {
    if (
      pointer.current !== null ||
      event.button !== 0 ||
      event.nativeEvent === stoppedBy.current
    ) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointer.current = event.pointerId;
    gesture.current = press(dock, sampleOf(event), source);
    stopHolding();
    if (source === "dial") {
      holding.current = win.setTimeout(startTrace, HOLD_MS);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!gesture.current || pointer.current !== event.pointerId) {
      return;
    }
    const moved = move(gesture.current, sampleOf(event));
    if (moved.gesture.mode !== "pending") {
      stopHolding();
    }
    if (moved.gesture.mode === "trace") {
      if (gesture.current.mode === "pending") {
        startTrace();
      }
      const key = keyOf(
        palette.trace.move({ x: event.clientX, y: event.clientY }),
      );
      if (key !== traced.current) {
        tick(win.navigator);
      }
      traced.current = key;
      return;
    }
    gesture.current = moved.gesture;
    if (moved.open) {
      startSpin();
    }
    if (moved.step) {
      detent(moved.step);
    }
    setPull(moved.pull);
    const travel = moved.gesture.samples.at(-1)?.travel ?? 0;
    setDrift(
      moved.gesture.mode === "spin"
        ? travel / DETENT_PX - moved.gesture.steps
        : 0,
    );
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (!gesture.current || pointer.current !== event.pointerId) {
      return;
    }
    stopHolding();
    onPointerMove(event);
    pointer.current = null;
    const held = gesture.current;
    gesture.current = null;
    setPull(0);
    setDrift(0);
    const lifted = lift(held, sampleOf(event));
    if (lifted.kind === "trace") {
      return endTrace(true);
    }
    if (lifted.kind === "tap") {
      return palette.state().open ? palette.close() : open();
    }
    if (lifted.kind === "choose") {
      return choose();
    }
    if (lifted.kind === "close") {
      return endSpin();
    }
    if (lifted.kind === "undock") {
      endSpin();
      return onUndock(sampleOf(event));
    }
    if (lifted.kind === "coast") {
      const way = Math.sign(lifted.delta);
      coasting.current = lifted.ticks.map((at) =>
        win.setTimeout(() => detent(way), at),
      );
      coasting.current.push(
        win.setTimeout(() => {
          coasting.current = [];
          choosing.current();
        }, (lifted.ticks.at(-1) ?? 0) + 60),
      );
    }
  };

  const cancel = () => {
    pointer.current = null;
    stopHolding();
    if (gesture.current?.mode === "trace") {
      endTrace(false);
    }
    if (gesture.current?.mode === "spin") {
      endSpin();
    }
    gesture.current = null;
    setPull(0);
    setDrift(0);
  };

  const onPointerCancel = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointer.current === event.pointerId) {
      cancel();
    }
  };
  const cancelling = useRef(cancel);
  cancelling.current = cancel;
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pointer.current !== null) {
        event.preventDefault();
        event.stopPropagation();
        cancelling.current();
      }
    };
    win.addEventListener("keydown", onEscape, true);
    return () => win.removeEventListener("keydown", onEscape, true);
  }, [win]);

  const pointerHandlers = {
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture: onPointerCancel,
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.stopPropagation();
      }
    },
  };

  const [end, side] = corner.split("-");
  const stop = at === null ? null : stopAt(at, TOOLS);
  const lit = stop?.kind === "host" ? hosts[stop.host] : undefined;
  const litTool = stop?.kind === "tool" ? DIAL_TOOLS[stop.index] : undefined;
  const cells = at === null ? [] : fanCells(at, drift, stops);

  const shown = (i: number) => {
    const where = stopAt(i, TOOLS);
    const host = where.kind === "host" ? hosts[where.host] : undefined;
    if (host) {
      return { id: host.id, glyph: host.glyph, label: host.label };
    }
    const tool = where.kind === "tool" ? DIAL_TOOLS[where.index] : undefined;
    return tool
      ? {
          id: tool,
          glyph: chipIcon(tool),
          label: t(`toolBar.${tool}` as const),
        }
      : { id: "", glyph: null, label: "" };
  };
  const glowing = hosts.some((host) => host.on && host.glows);
  return (
    <div
      className={clsx("palette-dock", {
        pulling: pull,
        "extra-hosts": hosts.length > 2,
        glowing,
        "on-host": lit,
        tracing,
        spinning: at !== null,
      })}
      data-edge={dock.edge}
      data-side={side}
      data-end={end}
      data-testid="palette-dock"
      style={
        {
          "--dock-top": `${insets.top ?? 0}px`,
          "--dock-bottom": `${insets.bottom ?? 0}px`,
          "--dock-left": `${insets.left ?? 0}px`,
          "--dock-right": `${insets.right ?? 0}px`,
          "--dock-pull": `${pull}px`,
          "--dock-turn": `${-(turn + drift) * DETENT_DEGREES}deg`,
          "--fan-scale": fanScale,
          "--dock-at": `${dock.at}px`,
        } as CSSProperties
      }
    >
      <div className="palette-dock__wheel">
        <button
          ref={button}
          type="button"
          className="palette-dock__dial"
          aria-label={`${t("radialPalette.dock")} · ${toolLabel(
            state.activeTool.type,
          )}`}
          aria-expanded={palette.state().open}
          title={t("radialPalette.dock")}
          {...pointerHandlers}
          onPointerDown={(event) => onPointerDown(event, "dial")}
          onClick={(event) => {
            if (event.detail === 0) {
              return palette.state().open ? palette.close() : open();
            }
          }}
        >
          <svg
            className="palette-dock__ticks"
            viewBox="0 0 64 64"
            aria-hidden="true"
          >
            <g>
              {TICKS.map((angle) => (
                <line
                  key={angle}
                  className={angle === 0 ? "notch" : undefined}
                  transform={`rotate(${angle} 32 32)`}
                  x1={angle % 45 === 0 ? 55 : 58}
                  x2={61}
                  y1={32}
                  y2={32}
                />
              ))}
            </g>
          </svg>
          <span
            className="palette-dock__tool"
            data-tool={lit ? lit.id : litTool ?? state.activeTool.type}
            aria-hidden="true"
          >
            {lit ? lit.glyph : chipIcon(litTool ?? state.activeTool.type)}
          </span>
        </button>
        {cells.length > 0 && (
          <div
            className="palette-dock__fan"
            data-testid="palette-dock-fan"
            aria-hidden="true"
          >
            <svg
              className="palette-dock__fan-cells"
              viewBox={`0 0 ${FAN_BOX} ${FAN_BOX}`}
            >
              {cells.map((cell) => (
                <path
                  key={cell.offset}
                  className={cell.lit ? "lit" : undefined}
                  d={fanPath(cell, FAN_BOX, cell.lit ? LIT_FAN : FAN)}
                />
              ))}
            </svg>
            {cells.map((cell) => {
              if (cell.mid < FAN.cell / 4 || cell.mid > 90 - FAN.cell / 4) {
                return null;
              }
              const item = shown(cell.stop);
              return (
                <span
                  key={cell.offset}
                  className={clsx("palette-dock__cell", { lit: cell.lit })}
                  data-stop={item.id}
                  style={
                    {
                      "--fx": `${cell.spot.x}px`,
                      "--fy": `${cell.spot.y}px`,
                    } as CSSProperties
                  }
                >
                  <span className="palette-dock__cell-glyph">{item.glyph}</span>
                  {cell.lit && (
                    <span className="palette-dock__cell-label">
                      {item.label}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        )}
        {hosts.length > 0 && (
          <div className="palette-dock__hosts" data-testid="palette-dock-hosts">
            {hosts.map((host) => (
              <button
                key={host.id}
                type="button"
                className={clsx("palette-dock__host", {
                  on: host.on,
                  lit: lit === host,
                })}
                data-host={host.id}
                aria-label={host.label}
                aria-pressed={host.on}
                title={host.label}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={host.act}
              >
                {host.glyph}
              </button>
            ))}
          </div>
        )}
        <button
          className="palette-dock__grip"
          data-testid="palette-dock-grip"
          type="button"
          aria-label={t("radialPalette.grip")}
          title={t("radialPalette.grip")}
          {...pointerHandlers}
          onPointerDown={(event) => onPointerDown(event, "grip")}
          onClick={(event) => {
            if (event.detail === 0) {
              const rect = event.currentTarget.getBoundingClientRect();
              onUndock({
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              });
            }
          }}
        >
          <svg viewBox="0 0 16 24" width="16" height="24" aria-hidden="true">
            <path
              d="M5 6v.1M11 6v.1M5 12v.1M11 12v.1M5 18v.1M11 18v.1"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <InkSwatches
          className="palette-dock__ink"
          dockEdge={dock.edge}
          insets={insets}
        />
      </div>
    </div>
  );
};
