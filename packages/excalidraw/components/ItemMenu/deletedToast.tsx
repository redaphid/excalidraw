import React, { useEffect } from "react";
import { flushSync } from "react-dom";

import { actionDeleteSelected } from "../../actions";
import { t } from "../../i18n";

import type { HistoryDelta } from "../../history";
import type App from "../App";

const TOAST_MS = 6000;

const Deleted = ({ app, step }: { app: App; step: HistoryDelta }) => {
  // a later change is what Undo would take back, so the offer goes with it
  useEffect(
    () =>
      app.history.onHistoryChangedEmitter.on(() =>
        // after the change has set its own state, which carries the toast
        app.ownerWindow.queueMicrotask(() => app.setToast(null)),
      ),
    [app],
  );
  return (
    <span className="ItemMenu__deleted">
      {t("itemMenu.deleted")}
      <button
        type="button"
        data-testid="item-menu-undo"
        onClick={() => {
          if (app.history.undoStack.at(-1) === step) {
            app.actionManager.executeAction(
              app.actionManager.actions.undo,
              "ui",
            );
          }
        }}
      >
        {t("buttons.undo")}
      </button>
    </span>
  );
};

/** deletes the selection, and offers to undo that until the next change */
export const deleteWithUndo = (app: App) => {
  const before = app.history.undoStack.at(-1);
  // committed now, so the delete's own step is on the stack
  flushSync(() => app.actionManager.executeAction(actionDeleteSelected, "ui"));
  const step = app.history.undoStack.at(-1);
  if (step && step !== before && !step.elements.isEmpty()) {
    app.setToast({
      message: <Deleted app={app} step={step} />,
      duration: TOAST_MS,
    });
  }
};
