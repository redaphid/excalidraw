import clsx from "clsx";
import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  applyDarkModeFilter,
  isInputLike,
  THEME,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import { isFrameLikeElement } from "@excalidraw/element";
import { pointFrom } from "@excalidraw/math";

import type { GlobalPoint } from "@excalidraw/math";

import { useUIAppState } from "../../context/ui-appState";
import { getThemeCanvasBackground } from "../../cssTheme";
import { t } from "../../i18n";
import { gatherDetents } from "../../midi";
import { useApp } from "../App";

import { onEraserTap, SLIDE_KEYS, SLIDE_KNOBS } from "./slideInput";
import {
  advanceAfter,
  glide,
  linkedElementAt,
  moveTo,
  PHONE_MAX_WIDTH,
  roomFor,
  slideAnimation,
  slideRect,
  swipeOf,
  webUrl,
} from "./slides";

import "./SlidePlayer.scss";

import type { AppState } from "../../types";
import type { SlideAction } from "./slideInput";
import type { RailSide, Rect, SlideStep } from "./slides";

export type SlidePlayerProps = {
  /** a new array is a new talk, which opens at `start`: keep the same one
   * between renders */
  steps: readonly SlideStep[];
  /** the step to open on, from 0 */
  start?: number;
  /** moves on by itself after each step's wait */
  autoplay?: boolean;
  /** ms each step waits when autoplaying, over the steps' own */
  waitMs?: number | null;
  /** goes from the last step back to the first */
  loop?: boolean;
  /** the side the buttons sit on, away from the hand; a narrow editor puts
   * them along the bottom */
  railSide?: RailSide;
  /** shown above the slides with where along them this is */
  title?: string | null;
  /** each step as the camera sets off to it */
  onShow?: (step: SlideStep, index: number) => void;
  /** adds a Share button */
  onShare?: () => void;
  /** For a tapped link that names a place in this scene: the frame showing
   * it, which is jumped to when it is a slide, and `visit`, which is called
   * when it is not. Null for any other link, which opens as a page. Also
   * called on hover, so it must do nothing itself. */
  resolveLink?: (
    url: string,
  ) => { frameId: string | null; visit: () => void } | null;
  onExit: () => void;
};

export type SlidePlayerHandle = {
  /** moves `delta` slides on, or back */
  step: (delta: number) => void;
};

/** a slide shows what is in its frame, clipped to it, not the frame */
const PRESENTING: AppState["frameRendering"] = {
  enabled: true,
  clip: true,
  name: false,
  outline: false,
};

/** screen px a tap may miss a linked element by */
const LINK_SLOP_PX = 8;

const ICONS = {
  next: "M9 5l7 7-7 7",
  prev: "M15 5l-7 7 7 7",
  pause: "M9 5v14M15 5v14",
  resume: "M8 5l11 7-11 7z",
  exit: "M6 6l12 12M18 6L6 18",
  share:
    "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
};

const RailButton = ({
  icon,
  label,
  hint = label,
  ...rest
}: {
  icon: keyof typeof ICONS;
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className={`excalidraw-button slide-player__${icon}`}
    aria-label={label}
    title={hint}
    {...rest}
  >
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
      <path d={ICONS[icon]} />
    </svg>
  </button>
);

/**
 * Plays frames as slides. Render it as a child of `<Excalidraw>` while a
 * presentation runs, with `viewModeEnabled` and `zenModeEnabled` set.
 */
export const SlidePlayer = React.forwardRef<
  SlidePlayerHandle,
  SlidePlayerProps
>(
  (
    {
      steps,
      start = 0,
      autoplay = false,
      waitMs = null,
      loop = false,
      railSide = "left",
      title,
      onShow,
      onShare,
      resolveLink,
      onExit,
    },
    ref,
  ) => {
    const app = useApp();
    const appState = useUIAppState();
    const { width, height } = appState;
    const phone = width <= PHONE_MAX_WIDTH;

    const [index, setIndex] = useState(start);
    const [paused, setPaused] = useState(false);
    /** every slide on screen at once; the next move goes back to one */
    const [overview, setOverview] = useState(false);
    /** where the slide shows; the rest of the editor is covered */
    const [hole, setHole] = useState<(Rect & { transition?: string }) | null>(
      null,
    );
    const [onLink, setOnLink] = useState(false);

    const [talk, setTalk] = useState(steps);
    if (talk !== steps) {
      setTalk(steps);
      setIndex(start);
      setPaused(false);
      setOverview(false);
    }

    /** what the camera last went to: a resize fits it again in place */
    const fittedTo = useRef<{
      steps: typeof steps;
      at: number | "overview";
    } | null>(null);
    const msLeft = useRef<number | null>(null);
    const press = useRef<{ x: number; y: number } | null>(null);
    /** the click that ends a swipe, or two fingers, is not a tap */
    const noTap = useRef(false);

    const step: SlideStep | undefined = steps[index];
    const last = steps.length - 1;
    const atEnd = index === last && !loop;
    const pausable =
      autoplay && !!step && advanceAfter(step, waitMs) !== null && !atEnd;

    const jump = (to: number) => {
      setOverview(false);
      setIndex(to);
    };
    const go = useCallback(
      (delta: number) => {
        setOverview(false);
        setIndex((i) => moveTo(i, delta, steps.length, loop));
      },
      [steps.length, loop],
    );
    useImperativeHandle(ref, () => ({ step: go }), [go]);

    const act = (action: SlideAction) => {
      switch (action) {
        case "next":
          return go(1);
        case "prev":
          return go(-1);
        case "first":
          return jump(0);
        case "last":
          return jump(last);
        case "overview":
          return setOverview((was) => !was);
        case "exit":
          return onExit();
        case "toggle":
          return pausable ? setPaused((was) => !was) : go(1);
      }
    };
    /** for listeners that outlive a render */
    const latest = useRef({ act, go, onShow });
    latest.current = { act, go, onShow };

    useEffect(() => {
      const { frameRendering: before, zenModeEnabled } = app.state;
      app.api.updateFrameRendering(PRESENTING);
      return () => {
        app.api.updateFrameRendering(
          // zen mode left during the talk no longer hides them
          zenModeEnabled && !app.state.zenModeEnabled
            ? { ...before, name: true, outline: true }
            : before,
        );
      };
    }, [app]);

    // leaving zen mode shows the frames' names and outlines
    const { name, outline } = appState.frameRendering;
    useLayoutEffect(() => {
      if (name || outline) {
        app.api.updateFrameRendering({ name: false, outline: false });
      }
    }, [app, name, outline]);

    useEffect(() => {
      if (!step) {
        return;
      }
      const ids = new Set(
        overview ? steps.map((s) => s.frameId) : [step.frameId],
      );
      const frames = app.scene
        .getNonDeletedElements()
        .filter(isFrameLikeElement)
        .filter((frame) => ids.has(frame.id));
      if (!frames.length) {
        return;
      }
      const room = roomFor(railSide, phone);
      const at = overview ? "overview" : index;
      const arrived =
        fittedTo.current?.steps !== steps || fittedTo.current.at !== at;
      fittedTo.current = { steps, at };
      // through the api, where a host may have put its own camera
      app.api.setViewport({
        target: overview ? frames : frames[0],
        fit: "contain",
        animation: arrived && slideAnimation(step),
        offsets: room,
      });
      if (overview) {
        return setHole(null);
      }
      setHole({
        ...slideRect(frames[0], room, app.state),
        transition: arrived ? glide(step) : undefined,
      });
      if (arrived) {
        latest.current.onShow?.(step, index);
      }
    }, [app, step, steps, index, overview, railSide, phone, width, height]);

    useEffect(() => {
      msLeft.current = null;
    }, [steps, index]);

    useEffect(() => {
      if (!pausable || paused || !step) {
        return;
      }
      const after = msLeft.current ?? advanceAfter(step, waitMs)!;
      const started = performance.now();
      const timer = setTimeout(() => go(1), after);
      return () => {
        clearTimeout(timer);
        msLeft.current = Math.max(after - (performance.now() - started), 0);
      };
    }, [pausable, paused, step, waitMs, go]);

    useEffect(() => {
      const win = app.ownerWindow;
      const onKeyDown = (event: KeyboardEvent) => {
        const action = SLIDE_KEYS[event.key];
        const { target } = event;
        if (
          !action ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          isInputLike(target) ||
          (target as HTMLElement | null)?.isContentEditable ||
          // Space presses the button in focus
          (event.key === " " &&
            (target as HTMLElement | null)?.tagName === "BUTTON")
        ) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        latest.current.act(action);
      };
      win.addEventListener("keydown", onKeyDown, true);
      const stopEraser = onEraserTap(win, () => latest.current.go(-1));
      const releaseKnobs = app.midi.takeOver(
        SLIDE_KNOBS.map(({ channel, cc, detents, press }) => {
          let carry = 0;
          return {
            channel,
            cc,
            onTurn: (clicks) => {
              const turned = gatherDetents(carry, clicks, detents);
              carry = turned.carry;
              if (turned.moves) {
                latest.current.go(turned.moves);
              }
            },
            onPress: () => latest.current.act(press),
          };
        }),
      );
      return () => {
        win.removeEventListener("keydown", onKeyDown, true);
        stopEraser();
        releaseKnobs();
      };
    }, [app]);

    /** what a tap on the link at a point does, or null when none shows
     * there */
    const linkAt = (clientX: number, clientY: number): (() => void) | null => {
      const { state, ownerWindow } = app;
      const x = clientX - state.offsetLeft;
      const y = clientY - state.offsetTop;
      if (
        hole &&
        (x < hole.x ||
          x > hole.x + hole.width ||
          y < hole.y ||
          y > hole.y + hole.height)
      ) {
        return null;
      }
      const point = viewportCoordsToSceneCoords({ clientX, clientY }, state);
      const link = linkedElementAt(
        app.scene.getNonDeletedElements(),
        app.scene.getNonDeletedElementsMap(),
        pointFrom<GlobalPoint>(point.x, point.y),
        LINK_SLOP_PX / state.zoom.value,
      )?.link;
      const url = link ? webUrl(link, ownerWindow.location.href) : null;
      if (!url) {
        return null;
      }
      const place = resolveLink?.(url.href);
      if (place) {
        const slide = steps.findIndex((s) => s.frameId === place.frameId);
        return slide < 0 ? place.visit : () => jump(slide);
      }
      return url.origin === ownerWindow.location.origin
        ? () => ownerWindow.location.assign(url.href)
        : () => ownerWindow.open(url.href, "_blank", "noopener");
    };

    const count = `${index + 1} / ${steps.length}`;
    const finger = app.ownerWindow.matchMedia?.("(pointer: coarse)").matches;
    const hint =
      paused && pausable
        ? t("slidePlayer.paused", { key: finger ? "▶" : "Space" })
        : atEnd
        ? t("slidePlayer.ended", { key: finger ? "✕" : "Esc" })
        : null;

    return (
      <>
        {hole && (
          <div
            className="slide-player__hole"
            style={
              {
                left: hole.x,
                top: hole.y,
                width: hole.width,
                height: hole.height,
                transition: hole.transition,
                "--slide-player-paper":
                  getThemeCanvasBackground(appState, app.cssTheme.canvas) ??
                  applyDarkModeFilter(
                    appState.viewBackgroundColor,
                    appState.theme === THEME.DARK,
                  ),
              } as React.CSSProperties
            }
          />
        )}
        {/* the buttons and the arrow keys do what a tap here does */}
        <div
          className="slide-player__stage"
          data-link={onLink || undefined}
          aria-hidden="true"
          onPointerMove={(event) => {
            if (event.pointerType !== "touch") {
              setOnLink(!!linkAt(event.clientX, event.clientY));
            }
          }}
          onPointerLeave={() => setOnLink(false)}
          onPointerDown={(event) => {
            // a second finger makes the stroke neither a swipe nor a tap
            noTap.current = !event.isPrimary;
            press.current =
              event.isPrimary && event.button === 0
                ? { x: event.clientX, y: event.clientY }
                : null;
          }}
          onPointerUp={(event) => {
            const from = press.current;
            press.current = null;
            const delta =
              from && swipeOf(event.clientX - from.x, event.clientY - from.y);
            if (delta) {
              noTap.current = true;
              go(delta);
            }
          }}
          onClick={(event) => {
            if (noTap.current) {
              return;
            }
            const follow = linkAt(event.clientX, event.clientY);
            if (follow) {
              return follow();
            }
            go(event.clientX - app.state.offsetLeft < width / 3 ? -1 : 1);
          }}
        />
        {title && (
          <p className="slide-player__title Island">
            <span>{title}</span>
            <span>{count}</span>
          </p>
        )}
        {hint && (
          <p
            className={clsx("slide-player__hint Island", {
              "slide-player__hint--phone": phone,
            })}
          >
            {hint}
          </p>
        )}
        <nav
          className={`slide-player__rail slide-player__rail--${
            phone ? "row" : railSide
          } Island`}
          aria-label={t("slidePlayer.label")}
        >
          <RailButton
            icon="next"
            label={t("slidePlayer.next")}
            hint={t("slidePlayer.nextHint")}
            disabled={atEnd}
            onClick={() => go(1)}
          />
          <span className="slide-player__counter">{count}</span>
          <RailButton
            icon="prev"
            label={t("slidePlayer.previous")}
            hint={t("slidePlayer.previousHint")}
            disabled={index === 0 && !loop}
            onClick={() => go(-1)}
          />
          {pausable && (
            <RailButton
              icon={paused ? "resume" : "pause"}
              label={t(paused ? "slidePlayer.resume" : "slidePlayer.pause")}
              hint={t(
                paused ? "slidePlayer.resumeHint" : "slidePlayer.pauseHint",
              )}
              onClick={() => setPaused(!paused)}
            />
          )}
          {onShare && (
            <RailButton
              icon="share"
              label={t("slidePlayer.share")}
              hint={t("slidePlayer.shareHint")}
              onClick={onShare}
            />
          )}
          <RailButton
            icon="exit"
            label={t("slidePlayer.exit")}
            hint={t("slidePlayer.exitHint")}
            onClick={onExit}
          />
        </nav>
      </>
    );
  },
);

SlidePlayer.displayName = "SlidePlayer";
