import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useUIAppState } from "../../context/ui-appState";
import { t } from "../../i18n";
import { useApp, useExcalidrawContainer } from "../App";

import { tick } from "./dock/haptics";
import { safeAreaInsets } from "./hostChrome";
import { inkAt, inkSweep } from "./inkSweep";

import "./InkSwatches.scss";

import type { Dock } from "./dock/corner";
import type { HostInsets } from "./hostChrome";
import type { ClientPoint } from "./radialPaletteController";

type Props = {
  className: string;
  dockEdge?: Dock["edge"];
  insets?: Partial<HostInsets>;
};

type Sweep = {
  origin: ClientPoint;
  chips: ReturnType<typeof inkSweep>;
  left: number;
  top: number;
};

/** Preview in the dot until lift. Only the final color reaches the editor,
 * so passing through several swatches makes one change to the drawing. */
export const InkSwatches = ({ className, dockEdge, insets }: Props) => {
  const app = useApp();
  const { container } = useExcalidrawContainer();
  const { currentItemStrokeColor, activeTool, width, height } = useUIAppState();
  const trigger = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [hot, setHot] = useState(-1);
  const press = useRef<{
    id: number;
    start: ClientPoint;
    dragged: boolean;
    open: boolean;
  } | null>(null);
  const label = t("labels.changeStroke");
  const win = app.ownerWindow;
  const idle = () =>
    app.state.cursorButton !== "down" &&
    !app.state.newElement &&
    !app.radialPalette.traceSession &&
    !app.radialPalette.session;

  const close = () => {
    press.current = null;
    setSweep(null);
    setHot(-1);
  };

  const choose = (color: string) => {
    close();
    if (idle()) {
      app.radialPalette.pickInk(color);
    }
  };

  const show = () => {
    if (!container || !trigger.current || !idle()) {
      return;
    }
    const button = trigger.current.getBoundingClientRect();
    const origin = {
      x: button.left + button.width / 2,
      y: button.top + button.height / 2,
    };
    const safe = safeAreaInsets(win, container);
    const editor = container.getBoundingClientRect();
    const room = {
      top: editor.top + Math.max(safe.top, insets?.top ?? 0),
      bottom: editor.bottom - Math.max(safe.bottom, insets?.bottom ?? 0),
      left: editor.left + Math.max(safe.left, insets?.left ?? 0),
      right: editor.right - Math.max(safe.right, insets?.right ?? 0),
    };
    const palette = app.radialPalette;
    const chips = inkSweep(
      origin,
      room,
      [...palette.recentColors, ...palette.getThemeColors()],
      dockEdge,
    );
    setSweep({ origin, chips, left: editor.left, top: editor.top });
  };

  useEffect(close, [activeTool.type, width, height, dockEdge]);

  useEffect(() => {
    if (!sweep) {
      return;
    }
    const outside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(trigger.current!) && !path.includes(group.current!)) {
        close();
      }
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        trigger.current?.focus({ preventScroll: true });
      }
    };
    win.addEventListener("pointerdown", outside, true);
    win.addEventListener("focusin", outside, true);
    win.addEventListener("blur", close);
    win.addEventListener("keydown", keys, true);
    return () => {
      win.removeEventListener("pointerdown", outside, true);
      win.removeEventListener("focusin", outside, true);
      win.removeEventListener("blur", close);
      win.removeEventListener("keydown", keys, true);
    };
  }, [win, sweep]);

  const move = (event: React.PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== event.pointerId || !sweep) {
      return -1;
    }
    const point = { x: event.clientX, y: event.clientY };
    if (Math.hypot(point.x - p.start.x, point.y - p.start.y) > 8) {
      p.dragged = true;
    }
    const index = inkAt(sweep.chips, sweep.origin, point);
    if (hot !== index) {
      if (index !== -1) {
        tick(win.navigator);
      }
      setHot(index);
    }
    return index;
  };

  const navigate = (event: React.KeyboardEvent) => {
    if (event.key === " " || event.key === "Enter") {
      event.stopPropagation();
    }
    if (!sweep) {
      return;
    }
    const delta = ["ArrowUp", "ArrowLeft"].includes(event.key)
      ? -1
      : ["ArrowDown", "ArrowRight"].includes(event.key)
      ? 1
      : 0;
    if (!delta) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const n = sweep.chips.length;
    const next = hot === -1 ? (delta === 1 ? 0 : n - 1) : (hot + delta + n) % n;
    group.current
      ?.querySelectorAll("button")
      [next]?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={trigger}
        className={`InkSwatches ${className}`}
        type="button"
        data-testid="radial-ink"
        aria-label={label}
        aria-expanded={!!sweep}
        title={label}
        onKeyDown={navigate}
        onClick={(event) => {
          if (!event.detail) {
            sweep ? close() : show();
          }
        }}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (
            event.button !== 0 ||
            !event.isPrimary ||
            press.current ||
            !idle()
          ) {
            return;
          }
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          press.current = {
            id: event.pointerId,
            start: { x: event.clientX, y: event.clientY },
            dragged: false,
            open: !!sweep,
          };
          if (!sweep) {
            show();
          }
        }}
        onPointerMove={move}
        onPointerUp={(event) => {
          const p = press.current;
          if (!p || p.id !== event.pointerId) {
            return;
          }
          const index = move(event);
          press.current = null;
          const color = sweep?.chips[index]?.color;
          if (color) {
            choose(color);
          } else if (p.dragged || p.open) {
            close();
          }
        }}
        onPointerCancel={close}
        onLostPointerCapture={() => {
          if (press.current) {
            close();
          }
        }}
      >
        <span
          className="InkSwatches__dot"
          style={{
            backgroundColor: sweep?.chips[hot]?.color ?? currentItemStrokeColor,
          }}
        />
      </button>
      {container &&
        sweep &&
        createPortal(
          <div
            className="InkSwatches__fan"
            ref={group}
            data-testid="radial-ink-fan"
            role="group"
            aria-label={label}
            onKeyDown={navigate}
          >
            {sweep.chips.map(({ x, y, color }, i) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={
                  color.toLowerCase() === currentItemStrokeColor.toLowerCase()
                }
                data-preview={hot === i}
                style={{ left: x - sweep.left, top: y - sweep.top }}
                onPointerDown={(event) => event.stopPropagation()}
                onFocus={() => setHot(i)}
                onClick={() => {
                  choose(color);
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                <span
                  className="InkSwatches__dot"
                  style={{ backgroundColor: color }}
                />
              </button>
            ))}
          </div>,
          container,
        )}
    </>
  );
};
