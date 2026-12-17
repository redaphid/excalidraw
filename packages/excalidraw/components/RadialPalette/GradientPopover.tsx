import { Popover } from "radix-ui";
import React from "react";

import { useUIAppState } from "../../context/ui-appState";
import { t } from "../../i18n";
import { useApp, useExcalidrawContainer } from "../App";
import { Island } from "../Island";
import { CloseIcon } from "../icons";

import { safeAreaInsets } from "./hostChrome";

import "./GradientPopover.scss";

/** The palette gives way to the controls at its hub. A press outside
 * goes straight through to the canvas, including the start of a pan. */
export const GradientPopover = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const app = useApp();
  const { container } = useExcalidrawContainer();
  const { offsetLeft, offsetTop, width, height } = useUIAppState();
  const at = app.radialPalette.gradientAt;
  const padding = safeAreaInsets(app.ownerWindow, container, 8);
  const close = () => app.setAppState({ openPopup: null });
  const finish = () => {
    close();
    container?.focus();
  };

  return (
    <Popover.Root open onOpenChange={close} modal={false}>
      <Popover.Anchor
        style={{
          position: "absolute",
          left: Math.min(
            width - padding.right,
            Math.max(padding.left, at ? at.x - offsetLeft : width / 2),
          ),
          top: Math.min(
            height - padding.bottom,
            Math.max(padding.top, at ? at.y - offsetTop : height / 2),
          ),
          pointerEvents: "none",
        }}
      />
      <Popover.Portal container={container}>
        <Popover.Content
          aria-label={t("labels.gradient")}
          className="gradient-popover"
          side={width < 520 ? "bottom" : "right"}
          sideOffset={12}
          collisionBoundary={container ?? undefined}
          collisionPadding={padding}
          sticky="always"
          onCloseAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            finish();
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Island className="selected-shape-actions" padding={3}>
            <div className="gradient-popover__heading">
              {t("labels.gradient")}
              <button
                type="button"
                className="standalone"
                aria-label={t("buttons.close")}
                onClick={finish}
              >
                {CloseIcon}
              </button>
            </div>
            {children}
          </Island>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};
