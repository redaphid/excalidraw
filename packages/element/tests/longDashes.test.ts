import { API } from "@excalidraw/excalidraw/tests/helpers/api";

import { generateRoughOptions } from "../src/shape";

const line = (strokeStyle: "solid" | "dashed" | "dotted", length: number) =>
  API.createElement({
    type: "line",
    strokeStyle,
    strokeWidth: 1,
    width: length,
    height: 0,
  });

describe("a long stroke's dashes", () => {
  it.each(["dashed", "dotted"] as const)("dashes a %s line", (style) => {
    expect(
      generateRoughOptions(line(style, 70_000)).strokeLineDash,
    ).toHaveLength(2);
  });

  it.each(["dashed", "dotted"] as const)(
    "draws a %s line solid when it is too long to dash",
    (style) => {
      expect(
        generateRoughOptions(line(style, 838_097_658)).strokeLineDash,
      ).toBeUndefined();
    },
  );

  it("never dashes a solid line", () => {
    expect(
      generateRoughOptions(line("solid", 100)).strokeLineDash,
    ).toBeUndefined();
  });
});
