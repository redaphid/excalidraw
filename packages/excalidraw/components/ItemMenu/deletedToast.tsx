import React, { useEffect } from "react";
import { flushSync } from "react-dom";

import { actionDeleteSelected } from "../../actions";
import { t } from "../../i18n";

import type App from "../App";

const TOAST_MS = 6000;

const Deleted = ({ app }: { app: App }) => {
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
        onClick={() =>
          app.actionManager.executeAction(app.actionManager.actions.undo, "ui")
        }
      >
        {t("buttons.undo")}
      </button>
    </span>
  );
};

/** deletes the selection, and offers to undo that until the next change */
export const deleteWithUndo = (app: App) => {
  // committed now, so the toast does not see the delete's own undo step pass
  flushSync(() => app.actionManager.executeAction(actionDeleteSelected, "ui"));
  app.setToast({ message: <Deleted app={app} />, duration: TOAST_MS });
};
