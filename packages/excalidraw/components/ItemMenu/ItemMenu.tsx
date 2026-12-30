import clsx from "clsx";
import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { KEYS } from "@excalidraw/common";

import { t } from "../../i18n";

import { SPOT_SIZE } from "./fan";

import "./ItemMenu.scss";

import type App from "../App";
import type { OpenItemMenu } from "../App.itemMenu";

const LABEL_ROOM = 48;
/** half the widest label, which keeps its middle this far from the sides */
const LABEL_HALF = 96;

const NEXT_KEYS: readonly string[] = [KEYS.ARROW_RIGHT, KEYS.ARROW_DOWN];
const PREVIOUS_KEYS: readonly string[] = [KEYS.ARROW_LEFT, KEYS.ARROW_UP];

/** the buttons round a held item (`AppItemMenu` opens and closes them) */
export const ItemMenu = ({ app }: { app: App }) => {
  const menu = useSyncExternalStore(app.itemMenu.subscribe, app.itemMenu.get);
  return menu && <Fan app={app} menu={menu} />;
};

const Fan = ({ app, menu }: { app: App; menu: OpenItemMenu }) => {
  const root = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  // the browser may click where the opening press lifts: only a press made
  // on the menu counts
  const pressed = useRef(false);

  useLayoutEffect(() => {
    const element = root.current;
    element?.focus({ preventScroll: true });
    return () => {
      const active = app.ownerDocument.activeElement;
      if (
        !active ||
        active === app.ownerDocument.body ||
        element?.contains(active)
      ) {
        app.focusContainer();
      }
    };
  }, [app]);

  useEffect(() => {
    // before the editor sees it, whose Escape would deselect the item
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === KEYS.ESCAPE) {
        event.preventDefault();
        event.stopImmediatePropagation();
        app.itemMenu.close();
      }
    };
    const doc = app.ownerDocument;
    doc.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      doc.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [app]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    // the editor's shortcuts would act behind the menu
    event.stopPropagation();
    const step = NEXT_KEYS.includes(event.key)
      ? 1
      : PREVIOUS_KEYS.includes(event.key)
      ? -1
      : 0;
    if (step) {
      event.preventDefault();
      const count = menu.items.length;
      const from = focused ?? (step === 1 ? -1 : count);
      root.current
        ?.querySelectorAll("button")
        [(from + step + count) % count]?.focus({ preventScroll: true });
    }
  };

  const editor =
    app.excalidrawContainerValue.container!.getBoundingClientRect();
  const xs = menu.spots.map(({ x }) => x - editor.left);
  const ys = menu.spots.map(({ y }) => y - editor.top);
  const above = Math.min(...ys) - SPOT_SIZE / 2 - LABEL_ROOM;
  const labelled = menu.hot ?? focused;

  return (
    <div
      ref={root}
      className="ItemMenu"
      role="menu"
      aria-label={t("itemMenu.title")}
      data-testid="item-menu"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDownCapture={() => {
        pressed.current = true;
      }}
    >
      <div
        className="ItemMenu__backdrop"
        data-testid="item-menu-backdrop"
        onPointerDown={(event) => {
          event.preventDefault();
          app.itemMenu.close();
        }}
      />
      {menu.items.map(({ id, label, icon, danger }, index) => (
        <button
          key={id}
          type="button"
          role="menuitem"
          aria-label={label}
          title={label}
          data-testid={`item-menu-${id}`}
          className={clsx("ItemMenu__item", {
            "ItemMenu__item--danger": danger,
            "ItemMenu__item--hot": menu.hot === index,
          })}
          style={{ left: xs[index], top: ys[index] }}
          onFocus={() => setFocused(index)}
          onBlur={() => setFocused(null)}
          onClick={(event) => {
            if (pressed.current || event.detail === 0) {
              app.itemMenu.pick(index);
            }
          }}
        >
          {icon}
        </button>
      ))}
      {labelled !== null && (
        <div
          className="ItemMenu__label"
          aria-hidden="true"
          style={{
            left: Math.max(
              LABEL_HALF,
              Math.min(
                editor.width - LABEL_HALF,
                (Math.min(...xs) + Math.max(...xs)) / 2,
              ),
            ),
            top: above >= 0 ? above : Math.max(...ys) + SPOT_SIZE / 2 + 12,
          }}
        >
          {menu.items[labelled].label}
        </div>
      )}
    </div>
  );
};
