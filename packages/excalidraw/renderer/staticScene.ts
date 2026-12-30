import {
  applyDarkModeFilter,
  COLOR_WHITE,
  FRAME_STYLE,
  isShallowEqual,
  THEME,
  throttleRAF,
} from "@excalidraw/common";
import { createPlaceholderEmbeddableLabel } from "@excalidraw/element";
import { getBoundTextElement } from "@excalidraw/element";
import {
  isEmbeddableElement,
  isIframeLikeElement,
  isTextElement,
} from "@excalidraw/element";
import {
  elementOverlapsWithFrame,
  getTargetFrame,
  shouldApplyFrameClip,
} from "@excalidraw/element";

import {
  cacheSettledBitmaps,
  getRenderElementWithPositionOverride,
  getSettledBitmapCount,
  resolveElementRenderState,
  elementWithCanvasCache,
  endBitmapBuildBudget,
  renderElement,
  startBitmapBuildBudget,
} from "@excalidraw/element";

import { getElementAbsoluteCoords } from "@excalidraw/element";

import type { ElementRenderState } from "@excalidraw/element";

import type {
  ElementsMap,
  ExcalidrawElement,
  ExcalidrawFrameLikeElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import {
  getLinkHandleFromCoords,
  LINK_BADGE,
  linkKindOf,
  showsLinkBadge,
} from "../components/hyperlink/helpers";
import { getThemeCanvasBackground } from "../cssTheme";

import { getBackdrop, strokeBackdrop } from "./backdrop";
import { registerContextCache } from "./contextCaches";
import { strokeGrid } from "./grid";
import {
  bootstrapCanvas,
  getNormalizedCanvasDimensions,
  snapScrollToDevicePixels,
} from "./helpers";

import type {
  StaticCanvasRenderConfig,
  StaticSceneRenderConfig,
} from "../scene/types";
import type { LinkBadgeLook } from "../components/hyperlink/helpers";
import type { AppState, StaticCanvasAppState } from "../types";

export const frameClip = (
  frame: ExcalidrawFrameLikeElement,
  context: CanvasRenderingContext2D,
  renderConfig: StaticCanvasRenderConfig,
  appState: StaticCanvasAppState,
) => {
  context.translate(frame.x + appState.scrollX, frame.y + appState.scrollY);
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(
      0,
      0,
      frame.width,
      frame.height,
      (renderConfig.canvasTheme?.frameRadius ?? FRAME_STYLE.radius) /
        appState.zoom.value,
    );
  } else {
    context.rect(0, 0, frame.width, frame.height);
  }
  context.clip();
  context.translate(
    -(frame.x + appState.scrollX),
    -(frame.y + appState.scrollY),
  );
};

/** CSS px of glow around a link badge's disc. */
const LINK_BADGE_GLOW = 6;

/**
 * Each link badge look painted once, at the screen's density and in screen
 * px, so a frame of linked cards costs one `drawImage` per card and zooming
 * paints nothing new.
 */
const linkBadges = new Map<string, HTMLCanvasElement>();

const linkBadgeBitmap = (
  look: LinkBadgeLook,
  accent: string,
  paper: string,
  dpr: number,
) => {
  const key = `${look}|${accent}|${paper}|${dpr}`;
  const cached = linkBadges.get(key);
  if (cached) {
    return cached;
  }
  const mark = look === "pip" ? LINK_BADGE.PIP : LINK_BADGE.MARK;
  const side = mark + LINK_BADGE_GLOW * 2;
  const bitmap = document.createElement("canvas");
  bitmap.width = bitmap.height = Math.ceil(side * dpr);
  const context = bitmap.getContext("2d")!;
  context.scale(dpr, dpr);
  context.translate(side / 2, side / 2);
  // The canvas silently ignores an invalid color; seed sane ones first.
  context.fillStyle = COLOR_WHITE;
  context.strokeStyle = "#6965db";
  context.shadowColor = "#6965db";
  context.shadowColor = accent;
  context.shadowBlur = LINK_BADGE_GLOW;
  context.beginPath();
  context.arc(0, 0, mark / 2 - 1, 0, Math.PI * 2);
  if (look === "pip") {
    context.fillStyle = accent;
    context.fill();
  } else {
    context.fillStyle = paper;
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = accent;
    context.lineWidth = 2;
    context.stroke();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    if (look === "web") {
      context.moveTo(-4, 4);
      context.lineTo(4, -4);
      context.moveTo(-1, -4);
      context.lineTo(4, -4);
      context.lineTo(4, 1);
      context.stroke();
    } else {
      context.arc(0, 0, 5, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = accent;
      context.beginPath();
      context.arc(0, 0, 2, 0, Math.PI * 2);
      context.fill();
    }
  }
  if (linkBadges.size >= 32) {
    linkBadges.clear();
  }
  linkBadges.set(key, bitmap);
  return bitmap;
};

registerContextCache("link badges", () => linkBadges.clear());

// the element package cannot reach this registry, so the renderer that
// draws its bitmaps registers them
registerContextCache("element bitmaps", (elements) => {
  for (const element of elements) {
    elementWithCanvasCache.delete(element);
  }
});

const renderLinkIcon = (
  element: NonDeletedExcalidrawElement,
  context: CanvasRenderingContext2D,
  appState: StaticCanvasAppState,
  elementsMap: ElementsMap,
  renderState: ElementRenderState,
  renderConfig: StaticCanvasRenderConfig,
) => {
  if (!element.link || appState.selectedElementIds[element.id]) {
    return;
  }
  const [x1, y1, x2, y2] = getElementAbsoluteCoords(element, elementsMap);
  const bounds: [number, number, number, number] = [
    x1 + renderState.offset.x,
    y1 + renderState.offset.y,
    x2 + renderState.offset.x,
    y2 + renderState.offset.y,
  ];
  const zoom = appState.zoom.value;
  const [x, y, size] = getLinkHandleFromCoords(bounds, element.angle, appState);
  const isDark = renderConfig.theme === THEME.DARK;
  const accent =
    renderConfig.canvasTheme?.selectionColor ??
    (isDark ? "#b4b0ff" : "#6965db");
  const paper =
    getThemeCanvasBackground(appState, renderConfig.canvasTheme) ??
    applyDarkModeFilter(
      appState.viewBackgroundColor === "transparent"
        ? COLOR_WHITE
        : appState.viewBackgroundColor || COLOR_WHITE,
      isDark,
    );
  const dpr = window.devicePixelRatio || 1;
  const bitmap = linkBadgeBitmap(
    showsLinkBadge(bounds, zoom) ? linkKindOf(element.link) : "pip",
    accent,
    paper,
    dpr,
  );
  const side = bitmap.width / dpr / zoom;
  context.save();
  context.globalAlpha = renderState.opacity;
  context.drawImage(
    bitmap,
    appState.scrollX + x + size / 2 - side / 2,
    appState.scrollY + y + size / 2 - side / 2,
    side,
    side,
  );
  context.restore();
};

export const getStaticSceneAppState = (
  appState: AppState,
): StaticCanvasAppState => {
  const relevantAppStateProps = {
    zoom: appState.zoom,
    scrollX: appState.scrollX,
    scrollY: appState.scrollY,
    width: appState.width,
    height: appState.height,
    viewModeEnabled: appState.viewModeEnabled,
    openDialog: appState.openDialog,
    hoveredElementIds: appState.hoveredElementIds,
    offsetLeft: appState.offsetLeft,
    offsetTop: appState.offsetTop,
    shouldCacheIgnoreZoom: appState.shouldCacheIgnoreZoom,
    viewBackgroundColor: appState.viewBackgroundColor,
    viewBackgroundColorPicked: appState.viewBackgroundColorPicked,
    exportScale: appState.exportScale,
    selectedElementsAreBeingDragged: appState.selectedElementsAreBeingDragged,
    gridSize: appState.gridSize,
    gridStep: appState.gridStep,
    frameRendering: appState.frameRendering,
    selectedElementIds: appState.selectedElementIds,
    frameToHighlight: appState.frameToHighlight,
    editingGroupId: appState.editingGroupId,
    currentHoveredFontFamily: appState.currentHoveredFontFamily,
    croppingElementId: appState.croppingElementId,
  };

  return relevantAppStateProps;
};
/**
 * Paints elements as the static scene does: the painted ones in order, then
 * the iframe-like ones over all of them, then pending flowchart nodes.
 */
export const renderSceneElements = ({
  context,
  rc,
  elements: visibleElements,
  elementsMap,
  allElementsMap,
  appState,
  renderConfig,
}: {
  context: CanvasRenderingContext2D;
  rc: StaticSceneRenderConfig["rc"];
  elements: readonly NonDeletedExcalidrawElement[];
  elementsMap: StaticSceneRenderConfig["elementsMap"];
  allElementsMap: StaticSceneRenderConfig["allElementsMap"];
  appState: StaticCanvasAppState;
  renderConfig: StaticCanvasRenderConfig;
}) => {
  const { isExporting } = renderConfig;

  const inFrameGroupsMap = new Map<string, boolean>();

  const getRenderState = (element: ExcalidrawElement) =>
    resolveElementRenderState(
      element,
      elementsMap,
      renderConfig,
      allElementsMap,
    );

  const clipElementToFrame = (
    element: NonDeletedExcalidrawElement,
    renderState: ElementRenderState,
  ) => {
    if (
      !(element.frameId || appState.frameToHighlight?.id) ||
      !appState.frameRendering.enabled ||
      !appState.frameRendering.clip
    ) {
      return;
    }
    const targetFrame = getTargetFrame(element, elementsMap, appState);
    if (!targetFrame) {
      return;
    }
    const frameState = getRenderState(targetFrame);
    const frame = getRenderElementWithPositionOverride(
      targetFrame,
      frameState.offset,
    );
    const isTranslated = (state: ElementRenderState) =>
      state.offset.x !== 0 || state.offset.y !== 0;
    if (
      (element.frameId === frame.id &&
        (isTranslated(renderState) || isTranslated(frameState))) ||
      shouldApplyFrameClip(
        getRenderElementWithPositionOverride(element, renderState.offset),
        frame,
        appState,
        elementsMap,
        inFrameGroupsMap,
      )
    ) {
      frameClip(frame, context, renderConfig, appState);
    }
  };

  // Paint visible elements
  visibleElements
    .filter((el) => !isIframeLikeElement(el))
    .forEach((element) => {
      try {
        if (
          isTextElement(element) &&
          element.containerId &&
          elementsMap.has(element.containerId)
        ) {
          // will be rendered with the container
          return;
        }

        const renderState = getRenderState(element);
        context.save();
        try {
          const boundTextElement = getBoundTextElement(element, elementsMap);
          clipElementToFrame(element, renderState);
          renderElement(
            element,
            elementsMap,
            allElementsMap,
            rc,
            context,
            renderConfig,
            appState,
            renderState,
          );

          if (boundTextElement) {
            renderElement(
              boundTextElement,
              elementsMap,
              allElementsMap,
              rc,
              context,
              renderConfig,
              appState,
            );
          }
        } finally {
          context.restore();
        }

        if (!isExporting && renderConfig.renderLinks !== false) {
          renderLinkIcon(
            element,
            context,
            appState,
            elementsMap,
            renderState,
            renderConfig,
          );
        }
      } catch (error: any) {
        console.error(
          error,
          element.id,
          element.x,
          element.y,
          element.width,
          element.height,
        );
      }
    });

  // render embeddables on top
  visibleElements
    .filter((el) => isIframeLikeElement(el))
    .forEach((element) => {
      try {
        const renderState = getRenderState(element);
        context.save();
        try {
          clipElementToFrame(element, renderState);
          renderElement(
            element,
            elementsMap,
            allElementsMap,
            rc,
            context,
            renderConfig,
            appState,
            renderState,
          );

          if (
            isIframeLikeElement(element) &&
            (isExporting ||
              (isEmbeddableElement(element) &&
                renderConfig.embedsValidationStatus.get(element.id) !==
                  true)) &&
            element.width &&
            element.height
          ) {
            const label = {
              ...createPlaceholderEmbeddableLabel(element),
              // Synthetic visual: resolve overrides and frame opacity through
              // its owner, without creating another animation target.
              id: element.id,
              frameId: element.frameId,
            };
            renderElement(
              label,
              elementsMap,
              allElementsMap,
              rc,
              context,
              renderConfig,
              appState,
            );
          }
          if (!isExporting && renderConfig.renderLinks !== false) {
            renderLinkIcon(
              element,
              context,
              appState,
              elementsMap,
              renderState,
              renderConfig,
            );
          }
        } finally {
          context.restore();
        }
      } catch (error: any) {
        console.error(error);
      }
    });

  // render pending nodes for flowcharts
  renderConfig.pendingFlowchartNodes?.forEach((element) => {
    try {
      renderElement(
        element,
        elementsMap,
        allElementsMap,
        rc,
        context,
        renderConfig,
        appState,
      );
    } catch (error) {
      console.error(error);
    }
  });
};

type PaintedUnderNewElement = {
  config: StaticSceneRenderConfig;
  newElementId: string;
  sceneIds: string[];
  sceneVersions: number[];
  settledBitmapCount: number;
  loadedImageCount: number;
};

const paintedUnderNewElement = new WeakMap<
  HTMLCanvasElement,
  PaintedUnderNewElement
>();

const countLoadedImages = (
  imageCache: StaticCanvasRenderConfig["imageCache"],
) => {
  let count = 0;
  for (const { image } of imageCache.values()) {
    if (!(image instanceof Promise)) {
      count++;
    }
  }
  return count;
};

const recordPaintUnderNewElement = (config: StaticSceneRenderConfig) => {
  const { newElement } = config.appState;
  if (!newElement || config.renderConfig.isExporting) {
    paintedUnderNewElement.delete(config.canvas);
    return;
  }
  const sceneIds: string[] = [];
  const sceneVersions: number[] = [];
  for (const element of config.allElementsMap.values()) {
    sceneIds.push(element.id);
    sceneVersions.push(element.version);
  }
  paintedUnderNewElement.set(config.canvas, {
    config,
    newElementId: newElement.id,
    sceneIds,
    sceneVersions,
    settledBitmapCount: getSettledBitmapCount(),
    loadedImageCount: countLoadedImages(config.renderConfig.imageCache),
  });
};

const elementsToPaintOver = (
  painted: PaintedUnderNewElement | undefined,
  next: StaticSceneRenderConfig,
): NonDeletedExcalidrawElement[] | null => {
  const frameHighlightClipsPaint =
    next.appState.selectedElementsAreBeingDragged;
  if (
    !painted ||
    next.appState.newElement ||
    next.renderConfig.isExporting ||
    next.scale !== painted.config.scale ||
    next.backgroundCanvas !== painted.config.backgroundCanvas ||
    painted.settledBitmapCount !== getSettledBitmapCount() ||
    painted.loadedImageCount !==
      countLoadedImages(next.renderConfig.imageCache) ||
    painted.config.renderConfig.pendingFlowchartNodes?.length ||
    !isShallowEqual(
      getStaticSceneAppState(painted.config.appState as AppState),
      getStaticSceneAppState(next.appState as AppState),
      {
        frameToHighlight: (a, b) => a === b || !frameHighlightClipsPaint,
      },
    ) ||
    !isShallowEqual(painted.config.renderConfig, next.renderConfig, {
      settledBitmapCount: () => true,
    })
  ) {
    return null;
  }

  const { sceneIds, sceneVersions, newElementId } = painted;
  if (next.allElementsMap.size !== sceneIds.length) {
    return null;
  }
  let index = 0;
  for (const element of next.allElementsMap.values()) {
    if (
      element.id !== sceneIds[index] ||
      (element.version !== sceneVersions[index] && element.id !== newElementId)
    ) {
      return null;
    }
    index++;
  }

  const paintedElements = painted.config.visibleElements;
  const over: NonDeletedExcalidrawElement[] = [];
  let matched = 0;
  for (const element of next.visibleElements) {
    if (matched < paintedElements.length && !isIframeLikeElement(element)) {
      if (element.id !== paintedElements[matched].id) {
        return null;
      }
      matched++;
    } else {
      over.push(element);
    }
  }
  return matched === paintedElements.length &&
    !paintedElements.some(isIframeLikeElement)
    ? over
    : null;
};

const paintStaticScene = (config: StaticSceneRenderConfig) => {
  const {
    canvas,
    backgroundCanvas,
    rc,
    elementsMap,
    allElementsMap,
    visibleElements,
    scale,
    appState: unsnappedAppState,
    renderConfig,
    onPainted,
  } = config;
  if (canvas === null) {
    return;
  }

  const { renderGrid = true, isExporting } = renderConfig;
  // export draws vectors, not cached bitmaps — nothing to keep on the grid
  const appState = isExporting
    ? unsnappedAppState
    : snapScrollToDevicePixels(unsnappedAppState, scale);

  const paintOver = elementsToPaintOver(
    paintedUnderNewElement.get(canvas),
    config,
  );
  recordPaintUnderNewElement(config);

  if (paintOver) {
    const context = canvas.getContext("2d")!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.scale(scale, scale);
    context.scale(appState.zoom.value, appState.zoom.value);
    renderSceneElements({
      context,
      rc,
      elements: paintOver,
      elementsMap,
      allElementsMap,
      appState,
      renderConfig,
    });
    cacheSettledBitmaps(
      canvas,
      visibleElements,
      elementsMap,
      allElementsMap,
      renderConfig,
      appState,
    );
    onPainted?.(unsnappedAppState);
    return;
  }

  const [normalizedWidth, normalizedHeight] = getNormalizedCanvasDimensions(
    canvas,
    scale,
  );

  const backgroundContext = bootstrapCanvas({
    canvas: backgroundCanvas ?? canvas,
    scale,
    normalizedWidth,
    normalizedHeight,
    theme: renderConfig.theme,
    isExporting,
    viewBackgroundColor: appState.viewBackgroundColor,
    themeBackgroundColor: getThemeCanvasBackground(
      appState,
      renderConfig.canvasTheme,
    ),
  });
  const context = backgroundCanvas
    ? bootstrapCanvas({
        canvas,
        scale,
        normalizedWidth,
        normalizedHeight,
        viewBackgroundColor: "transparent",
      })
    : backgroundContext;

  // the backdrop belongs to the background: an export without one has neither
  const backdrop =
    typeof appState.viewBackgroundColor === "string"
      ? getBackdrop(renderConfig.canvasTheme, appState)
      : null;
  if (backdrop) {
    strokeBackdrop(backgroundContext, backdrop, appState, scale);
  }

  // Apply zoom
  context.scale(appState.zoom.value, appState.zoom.value);
  if (backgroundContext !== context) {
    backgroundContext.scale(appState.zoom.value, appState.zoom.value);
  }

  // Grid
  if (renderGrid) {
    strokeGrid(
      backgroundContext,
      renderConfig.gridSize ?? appState.gridSize,
      appState.gridStep,
      appState.scrollX,
      appState.scrollY,
      appState.zoom,
      renderConfig.theme,
      normalizedWidth / appState.zoom.value,
      normalizedHeight / appState.zoom.value,
      scale,
      renderConfig.canvasTheme,
    );
  }

  const groupsToBeAddedToFrame = new Set<string>();

  visibleElements.forEach((element) => {
    if (
      element.groupIds.length > 0 &&
      appState.frameToHighlight &&
      appState.selectedElementIds[element.id] &&
      (elementOverlapsWithFrame(
        element,
        appState.frameToHighlight,
        elementsMap,
      ) ||
        element.groupIds.find((groupId) => groupsToBeAddedToFrame.has(groupId)))
    ) {
      element.groupIds.forEach((groupId) =>
        groupsToBeAddedToFrame.add(groupId),
      );
    }
  });

  renderSceneElements({
    context,
    rc,
    elements: visibleElements,
    elementsMap,
    allElementsMap,
    appState,
    renderConfig,
  });

  cacheSettledBitmaps(
    canvas,
    visibleElements,
    elementsMap,
    allElementsMap,
    renderConfig,
    appState,
  );

  onPainted?.(unsnappedAppState);
};

const _renderStaticScene = (config: StaticSceneRenderConfig) => {
  if (config.renderConfig.isExporting) {
    paintStaticScene(config);
    return;
  }
  startBitmapBuildBudget();
  try {
    paintStaticScene(config);
  } finally {
    endBitmapBuildBudget();
  }
};

/** throttled to animation framerate */
export const renderStaticSceneThrottled = throttleRAF(
  (config: StaticSceneRenderConfig) => {
    _renderStaticScene(config);
  },
);

/**
 * Static scene is the non-ui canvas where we render elements.
 */
export const renderStaticScene = (
  renderConfig: StaticSceneRenderConfig,
  throttle?: boolean,
) => {
  if (throttle) {
    renderStaticSceneThrottled(renderConfig);
    return;
  }

  _renderStaticScene(renderConfig);
};
