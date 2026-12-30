import React from "react";

import { isSelectionLikeTool } from "@excalidraw/common";

import {
  getCommonBounds,
  isFrameLikeElement,
  isIframeLikeElement,
  isImageElement,
  isLinearElement,
  isTextElement,
} from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import {
  actionBringToFront,
  actionChangeStrokeColor,
  actionDeleteSelected,
  actionDuplicateSelection,
  actionGroup,
  actionToggleCropEditor,
  actionToggleElementLock,
  actionToggleLinearEditor,
  actionUngroup,
} from "../../actions";
import {
  actionPinFrame,
  actionSelectAllElementsInFrame,
  actionUnpinFrame,
} from "../../actions/actionFrame";
import { t } from "../../i18n";
import {
  DotsHorizontalIcon,
  PinIcon,
  lineEditorIcon,
  pencilIcon,
  selectAllIcon,
} from "../icons";

import { deleteWithUndo } from "./deletedToast";

import type { Action } from "../../actions/types";
import type { TranslationKeys } from "../../i18n";
import type App from "../App";
import type { Point } from "./fan";

/** one button of the menu a held item opens */
export type ItemMenuItem = Readonly<{
  id: string;
  label: string;
  icon: React.ReactNode;
  /** drawn as a warning, and picked by a slide only after a longer rest,
   * with the tip still on it as it lifts */
  danger?: boolean;
  /** runs once the menu has closed, the item still selected */
  onPick: () => void;
  /** what it starts goes on needing the item selected; without it, a menu
   * opened with a drawing tool out leaves nothing selected */
  keepsSelection?: boolean;
}>;

/** the most buttons the menu holds: more would not fit round a finger */
export const MAX_ITEMS = 6;

type Kind =
  | "shape"
  | "text"
  | "linear"
  | "image"
  | "embed"
  | "frame"
  | "many"
  | "locked";

type Slot =
  | "delete"
  | "duplicate"
  | "ink"
  | "front"
  | "lock"
  | "more"
  | "editText"
  | "editPoints"
  | "crop"
  | "inside"
  | "pin"
  | "group";

/** Delete is always at one end of the fan and More at the other */
const SLOTS: Record<Kind, readonly Slot[]> = {
  shape: ["delete", "duplicate", "ink", "front", "lock", "more"],
  text: ["delete", "duplicate", "ink", "editText", "lock", "more"],
  linear: ["delete", "duplicate", "ink", "editPoints", "lock", "more"],
  image: ["delete", "duplicate", "crop", "front", "lock", "more"],
  embed: ["delete", "duplicate", "front", "lock", "more"],
  frame: ["delete", "duplicate", "inside", "pin", "lock", "more"],
  many: ["delete", "duplicate", "ink", "group", "lock", "more"],
  locked: ["lock", "more"],
};

const kindOf = (elements: readonly NonDeletedExcalidrawElement[]): Kind => {
  const [element] = elements;
  if (elements.some(({ locked }) => locked)) {
    return "locked";
  }
  if (elements.length > 1) {
    return "many";
  }
  if (isTextElement(element)) {
    return "text";
  }
  if (isLinearElement(element)) {
    return "linear";
  }
  if (isImageElement(element)) {
    return "image";
  }
  if (isIframeLikeElement(element)) {
    return "embed";
  }
  return isFrameLikeElement(element) ? "frame" : "shape";
};

/** the menu of the selected elements, held at `at` */
export const itemMenuItems = (app: App, at: Point): readonly ItemMenuItem[] => {
  const elements = app.scene.getSelectedElements(app.state);
  if (!elements.length) {
    return [];
  }

  const run = (action: Action, value: unknown = null) =>
    app.actionManager.executeAction(action, "ui", value);

  /** for what goes on after the menu, on the item it leaves selected */
  const withSelectionTool = (then: () => void) => () => {
    if (!isSelectionLikeTool(app.state.activeTool.type)) {
      app.setActiveTool(
        { type: app.state.preferredSelectionTool.type },
        { keepSelection: true },
      );
    }
    then();
  };

  const item = (
    id: Slot,
    action: Action,
    rest: Partial<ItemMenuItem> = {},
  ): ItemMenuItem => {
    const { label, icon } = action;
    return {
      id,
      label: t(
        (typeof label === "function"
          ? label(elements, app.state, app)
          : label) as TranslationKeys,
      ),
      icon: typeof icon === "function" ? icon(app.state, elements) : icon,
      onPick: () => run(action),
      ...rest,
    };
  };

  const offered = (action: Action) =>
    action.predicate?.(elements, app.state, app.props, app) ?? true;

  const make: Record<Slot, () => ItemMenuItem | null> = {
    delete: () =>
      item("delete", actionDeleteSelected, {
        danger: true,
        onPick: () => deleteWithUndo(app),
      }),
    duplicate: () => item("duplicate", actionDuplicateSelection),
    ink: () => {
      const color = app.state.currentItemStrokeColor;
      return item("ink", actionChangeStrokeColor, {
        label: t("itemMenu.ink"),
        icon: (
          <span className="ItemMenu__ink" style={{ backgroundColor: color }} />
        ),
        onPick: () => run(actionChangeStrokeColor, { color }),
      });
    },
    front: () => item("front", actionBringToFront),
    // offered even where the context menu hides it, on a locked item inside
    // a frame: nothing else there unlocks just that item
    lock: () => item("lock", actionToggleElementLock),
    more: () => ({
      id: "more",
      label: t("itemMenu.more"),
      icon: DotsHorizontalIcon,
      keepsSelection: true,
      onPick: () =>
        app.openContextMenu({
          clientX: at.x,
          clientY: at.y,
          forSelection: true,
        }),
    }),
    editText: () => {
      const [textElement] = elements;
      if (!isTextElement(textElement)) {
        return null;
      }
      const [x1, y1, x2, y2] = getCommonBounds(elements);
      return {
        id: "editText",
        label: t("itemMenu.editText"),
        icon: pencilIcon,
        keepsSelection: true,
        onPick: withSelectionTool(() =>
          app.text.startTextEditing({
            sceneX: (x1 + x2) / 2,
            sceneY: (y1 + y2) / 2,
            textElement,
          }),
        ),
      };
    },
    editPoints: () =>
      offered(actionToggleLinearEditor)
        ? item("editPoints", actionToggleLinearEditor, {
            icon: lineEditorIcon,
            keepsSelection: true,
            onPick: withSelectionTool(() => run(actionToggleLinearEditor)),
          })
        : item("front", actionBringToFront),
    crop: () =>
      offered(actionToggleCropEditor)
        ? item("crop", actionToggleCropEditor, {
            keepsSelection: true,
            onPick: withSelectionTool(() => run(actionToggleCropEditor)),
          })
        : null,
    inside: () =>
      item("inside", actionSelectAllElementsInFrame, {
        icon: selectAllIcon,
        keepsSelection: true,
        onPick: withSelectionTool(() => run(actionSelectAllElementsInFrame)),
      }),
    pin: () => {
      const action = [actionPinFrame, actionUnpinFrame].find(offered);
      return action ? item("pin", action, { icon: PinIcon }) : null;
    },
    group: () => {
      const action = [actionGroup, actionUngroup].find(offered);
      return action ? item("group", action) : null;
    },
  };

  const items = SLOTS[kindOf(elements)]
    .map((slot) => make[slot]())
    .filter((made): made is ItemMenuItem => made !== null);
  return (app.props.itemMenu?.(elements, items) ?? items).slice(0, MAX_ITEMS);
};
