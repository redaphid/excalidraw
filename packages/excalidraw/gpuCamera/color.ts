export type Rgba = [number, number, number, number];

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const parseHex = (css: string): Rgba | null => {
  const digits = HEX.exec(css)?.[1];
  if (!digits) {
    return null;
  }
  const pairs =
    digits.length <= 4 ? [...digits].map((d) => d + d) : digits.match(/../g)!;
  const [r, g, b, a = 1] = pairs.map((pair) => parseInt(pair, 16) / 255);
  return [r, g, b, a];
};

/** Reads any CSS color as the browser paints it, remembered by its text. A
 * color it doesn't know is white, as the canvas's background is then. */
export const createColorReader = () => {
  const known = new Map<string, Rgba>();
  const probe = document.createElement("canvas").getContext("2d", {
    willReadFrequently: true,
  });
  const read = (css: string): Rgba => {
    if (!probe) {
      return [1, 1, 1, 1];
    }
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#fff";
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255, a / 255];
  };
  return (css: string): Rgba => {
    let color = known.get(css);
    if (!color) {
      color = parseHex(css) ?? read(css);
      known.set(css, color);
    }
    return color;
  };
};
