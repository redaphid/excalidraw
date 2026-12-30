import type { ExcalidrawElement } from "@excalidraw/element/types";

import { SNAPSHOT_KEY } from "./plan";

import type { Viewport } from "../viewportFlight";
import type { Rgba } from "./color";
import type { GridRows } from "./gridRows";
import type { Size } from "./plan";
import type { Rect } from "./tile";

// Draws the scene from textures, each stretched and moved to where its pixels
// belong under the camera the user is steering: the scene's paint and grid,
// tiles drawn in the background, then what the editor last drew, feathered
// into them. A zoom frame is a few dozen textured quads, whatever is on the
// scene.

const VERTEX = `#version 300 es
uniform vec4 u_rect;
uniform vec2 u_resolution;
out vec2 v_uv;

const vec2 CORNERS[4] = vec2[4](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(1, 1));

void main() {
  vec2 corner = CORNERS[gl_VertexID];
  v_uv = corner;
  vec2 px = u_rect.xy + corner * u_rect.zw;
  vec2 clip = px / u_resolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0, 1);
}`;

// Under every layer goes the scene's paint, its theme's backdrop tile and
// the editor's grid, drawn here
// at the camera the user is steering, so it never stretches or waits for a
// tile. Every texture arrives in the colours it is shown in: the editor paints
// its canvases, and the tiles it exports, dark or light itself. Textures are
// premultiplied; tiles are clear but for their elements, and where a layer is
// clear the backdrop shows, as it does under the static canvas when a
// theme leaves it transparent. Each layer covers what lies under it.
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_texture;
uniform bool u_textured;
uniform vec3 u_background;
uniform bool u_pattern;
/** The theme's backdrop tile, repeated every u_patternSpacing device px from u_patternOffset. */
uniform sampler2D u_patternTile;
uniform vec2 u_patternOffset;
uniform float u_patternSpacing;
uniform bool u_grid;
/**
 * A texel per device pixel across and down: faint cover, bold cover, dash.
 * A row longer than a texture can be wide wraps onto the next.
 */
uniform sampler2D u_gridX;
uniform sampler2D u_gridY;
uniform vec4 u_gridColor;
uniform vec4 u_gridBold;
uniform vec2 u_resolution;
uniform float u_alpha;
/** Device px over which the quad's edges fade out; 0 for hard edges. */
uniform float u_feather;
uniform vec2 u_size;
in vec2 v_uv;
out vec4 color;

vec3 over(vec3 under, vec4 paint, float cover) {
  return mix(under, paint.rgb, paint.a * cover);
}

vec4 row(sampler2D rows, int i) {
  int wide = textureSize(rows, 0).x;
  return texelFetch(rows, ivec2(i % wide, i / wide), 0);
}

// The editor fills the backdrop tile over its paint, then strokes every
// grid line down the canvas, then every line across it.
vec3 backdrop() {
  vec3 rgb = u_background;
  if (u_pattern) {
    vec2 px = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
    vec4 tile = texture(u_patternTile, (px - u_patternOffset) / u_patternSpacing);
    rgb = tile.rgb + rgb * (1.0 - tile.a);
  }
  if (!u_grid) return rgb;
  vec4 x = row(u_gridX, int(gl_FragCoord.x));
  vec4 y = row(u_gridY, int(u_resolution.y - gl_FragCoord.y));
  rgb = over(rgb, u_gridColor, x.r * y.b);
  rgb = over(rgb, u_gridBold, x.g);
  rgb = over(rgb, u_gridColor, y.r * x.b);
  return over(rgb, u_gridBold, y.g);
}

void main() {
  vec3 under = backdrop();
  if (!u_textured) {
    color = vec4(under, 1.0);
    return;
  }
  vec4 texel = texture(u_texture, v_uv);
  vec3 rgb = texel.rgb + under * (1.0 - texel.a);
  vec2 edge = min(v_uv, 1.0 - v_uv) * u_size;
  float fade = u_feather > 0.0
    ? smoothstep(0.0, u_feather, min(edge.x, edge.y))
    : 1.0;
  color = vec4(rgb, u_alpha * fade);
}`;

/** A texture drawn at a rect in CSS px. */
export type Layer = { key: string; rect: Rect; alpha: number; feather: number };

// Frames' outlines, stroked here at the camera rather than drawn into tiles:
// a tile is drawn at its level's density, up to half the screen's and
// coarser around the view, so an outline in one stretched thick and soft
// through a pan. One instance per frame, its box in scene units, kept on the
// GPU while the scene is the same; each fragment's distance from the rounded
// rectangle gives the stroke's cover, a hairline on screen at any zoom as the
// static canvas strokes it. Scene coordinates are split into a float and the
// rest of the double, so a far-off frame is placed to the device pixel.
const OUTLINE_VERTEX = `#version 300 es
layout(location = 0) in vec4 a_box;
layout(location = 1) in vec2 a_rest;
layout(location = 2) in float a_magic;
uniform vec2 u_scroll;
uniform vec2 u_scrollRest;
/** Device px per scene unit. */
uniform float u_scale;
uniform vec2 u_resolution;
/** Device px the stroke reaches past the outline. */
uniform float u_reach;
out vec2 v_center;
out vec2 v_half;
out float v_magic;

const vec2 CORNERS[4] = vec2[4](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(1, 1));

void main() {
  vec2 origin = ((a_box.xy + u_scroll) + (a_rest + u_scrollRest)) * u_scale;
  vec2 size = a_box.zw * u_scale;
  v_half = size * 0.5;
  v_center = origin + v_half;
  v_magic = a_magic;
  vec2 px = origin - u_reach + CORNERS[gl_VertexID] * (size + 2.0 * u_reach);
  vec2 clip = px / u_resolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0, 1);
}`;

const OUTLINE_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
/** Device px. */
uniform float u_width;
uniform float u_radius;
uniform vec4 u_color;
uniform vec4 u_magicColor;
in vec2 v_center;
in vec2 v_half;
in float v_magic;
out vec4 color;

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) - v_center;
  // A canvas's roundRect shrinks corners that do not fit.
  float r = min(u_radius, min(v_half.x, v_half.y));
  vec2 q = abs(p) - v_half + r;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float cover = clamp(u_width * 0.5 + 0.5 - abs(d), 0.0, 1.0);
  if (cover <= 0.0) discard;
  vec4 paint = v_magic > 0.5 ? u_magicColor : u_color;
  color = vec4(paint.rgb, paint.a * cover);
}`;

/** A frame to outline, its box in scene units. */
export type Outlined = Pick<
  ExcalidrawElement,
  "x" | "y" | "width" | "height" | "type"
>;

/** Frames' outlines at the camera being drawn. */
export type Outlines = {
  /** The same array while the scene is the same: its boxes go to the GPU once per array. */
  frames: readonly Outlined[];
  viewport: Viewport;
  /** CSS px on screen, as the static canvas strokes them. */
  width: number;
  radius: number;
  color: Rgba;
  magicColor: Rgba;
};

/** A float, and what a float leaves of the double. */
const split = (v: number) => {
  const high = Math.fround(v);
  return [high, v - high] as const;
};

/** A theme's backdrop tile at the camera being drawn. */
export type Pattern = {
  /** Changes when the raster does; the renderer keeps the one it last uploaded under it. */
  key: string;
  /** The tile, one raster `spacing` device px across, or null when it cannot be drawn yet. */
  raster: () => HTMLCanvasElement | null;
  /** Where a tile's corner falls, in device px from the screen's top left. */
  offset: readonly [number, number];
  spacing: number;
};

/** What every layer is drawn over: the scene's paint, its theme's backdrop tile, and its grid when it shows one. */
export type Backdrop = {
  background: Rgba;
  pattern: Pattern | null;
  grid: { rows: GridRows; color: Rgba; bold: Rgba } | null;
};

export type GlRenderer = {
  /** False while the GPU context is lost: nothing it draws reaches the screen. */
  ready(): boolean;
  /** Copies a canvas into a texture, GPU to GPU where it can. */
  upload(key: string, source: HTMLCanvasElement | ImageBitmap): void;
  drop(key: string): void;
  /** The GPU's MAX_TEXTURE_SIZE. */
  maxTexture(): number;
  /**
   * Recent ms of GPU time an upload took, measured with EXT_disjoint_timer_query_webgl2 where the GPU has it, else
   * the main thread's time in the upload call; 0 before the first.
   */
  uploadMs(): number;
  /**
   * Into `size` device px, each CSS px of a layer's rect `scale` of them. Frames' outlines go over the tiles and under
   * the snapshot, which is the static canvas with its own outlines, and over any tile laid over the snapshot.
   */
  draw(
    layers: readonly Layer[],
    size: Size,
    scale: number,
    backdrop: Backdrop,
    outlines: Outlines | null,
  ): void;
  dispose(): void;
};

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("the GPU would not make a shader");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    return shader;
  }
  throw new Error(`view shader: ${gl.getShaderInfoLog(shader)}`);
};

export const isSoftwareRenderer = (renderer: string) =>
  /swiftshader|basic render|llvmpipe|software/i.test(renderer);

/** Asked of a throwaway canvas, so the visible one never gets a context it won't use. */
const hasGpu = () => {
  const probe = document.createElement("canvas").getContext("webgl2");
  if (!probe) {
    return false;
  }
  const info = probe.getExtension("WEBGL_debug_renderer_info");
  const name = String(
    probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER),
  );
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return !isSoftwareRenderer(name);
};

/** Renderers kept with their canvas, so a scene switch reuses the context and its program instead of making new ones. */
const kept = new WeakMap<HTMLCanvasElement, GlRenderer>();

export const createGlRenderer = (
  canvas: HTMLCanvasElement,
  {
    allowSoftware = false,
    keep = false,
  }: {
    allowSoftware?: boolean;
    /** The canvas outlives this renderer's user: dispose drops the textures and keeps the context for the next. */
    keep?: boolean;
  } = {},
): GlRenderer | null => {
  const reused = keep ? kept.get(canvas) : undefined;
  if (reused) {
    return reused;
  }
  // Without a GPU, sampling a full-screen texture every frame costs more
  // than the editor's own redraw; leave it to the editor there. Checked
  // first: this canvas is opaque, and once it has a context it covers the
  // scene, even a context given up on.
  if (!allowSoftware && !hasGpu()) {
    return null;
  }
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
  });
  if (!gl) {
    return null;
  }
  let program: WebGLProgram;
  let vao: WebGLVertexArrayObject;
  let uniforms: Record<
    | "rect"
    | "resolution"
    | "textured"
    | "background"
    | "pattern"
    | "patternTile"
    | "patternOffset"
    | "patternSpacing"
    | "grid"
    | "gridX"
    | "gridY"
    | "gridColor"
    | "gridBold"
    | "alpha"
    | "feather"
    | "size",
    WebGLUniformLocation | null
  >;
  let rows: { x: WebGLTexture; y: WebGLTexture };
  let tile: WebGLTexture;
  /** The `Pattern.key` whose raster `tile` holds. */
  let tileKey = "";
  let maxTexture: number;
  let outline: {
    program: WebGLProgram;
    vao: WebGLVertexArrayObject;
    boxes: WebGLBuffer;
    /** The frames `boxes` holds. */
    of: readonly Outlined[] | null;
    at: Record<
      | "scroll"
      | "scrollRest"
      | "scale"
      | "resolution"
      | "reach"
      | "width"
      | "radius"
      | "color"
      | "magicColor",
      WebGLUniformLocation | null
    >;
  };
  const textures = new Map<string, WebGLTexture>();
  const link = (vertex: string, fragment: string) => {
    const linked = gl.createProgram();
    gl.attachShader(linked, compile(gl, gl.VERTEX_SHADER, vertex));
    gl.attachShader(linked, compile(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
      throw new Error(`view program: ${gl.getProgramInfoLog(linked)}`);
    }
    return linked;
  };
  const setup = () => {
    program = link(VERTEX, FRAGMENT);
    const at = (name: string) => gl.getUniformLocation(program, name);
    uniforms = {
      rect: at("u_rect"),
      resolution: at("u_resolution"),
      textured: at("u_textured"),
      background: at("u_background"),
      pattern: at("u_pattern"),
      patternTile: at("u_patternTile"),
      patternOffset: at("u_patternOffset"),
      patternSpacing: at("u_patternSpacing"),
      grid: at("u_grid"),
      gridX: at("u_gridX"),
      gridY: at("u_gridY"),
      gridColor: at("u_gridColor"),
      gridBold: at("u_gridBold"),
      alpha: at("u_alpha"),
      feather: at("u_feather"),
      size: at("u_size"),
    };
    vao = gl.createVertexArray();
    const row = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    rows = { x: row(), y: row() };
    tile = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tile);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    // Drawn at its own size, or stretched past the raster limit: never shrunk.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    tileKey = "";
    maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const outlining = link(OUTLINE_VERTEX, OUTLINE_FRAGMENT);
    const uniform = (name: string) => gl.getUniformLocation(outlining, name);
    const boxes = gl.createBuffer();
    const outlineVao = gl.createVertexArray();
    gl.bindVertexArray(outlineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, boxes);
    // Per frame: x, y, width, height, the rest of x and y, magic.
    const stride = 7 * 4;
    for (const [location, count, offset] of [
      [0, 4, 0],
      [1, 2, 16],
      [2, 1, 24],
    ] as const) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, count, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(location, 1);
    }
    gl.bindVertexArray(null);
    outline = {
      program: outlining,
      vao: outlineVao,
      boxes,
      of: null,
      at: {
        scroll: uniform("u_scroll"),
        scrollRest: uniform("u_scrollRest"),
        scale: uniform("u_scale"),
        resolution: uniform("u_resolution"),
        reach: uniform("u_reach"),
        width: uniform("u_width"),
        radius: uniform("u_radius"),
        color: uniform("u_color"),
        magicColor: uniform("u_magicColor"),
      },
    };
  };

  // Phones drop contexts when the browser is backgrounded or short of
  // memory. Every texture goes with it; the default would be never to get
  // the context back.
  let lost = false;
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2") as {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;
  /** Timer queries around uploads whose results the GPU has yet to give. */
  let timing: WebGLQuery[] = [];
  let uploadMs = 0;
  const measured = (ms: number) => {
    uploadMs = uploadMs ? uploadMs * 0.7 + ms * 0.3 : ms;
  };
  const readTimers = () => {
    if (!timer || lost) {
      return;
    }
    while (timing.length) {
      const q = timing[0] as WebGLQuery;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
        break;
      }
      // A disjoint result (the GPU changed clocks or was preempted) is noise.
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        measured(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      }
      gl.deleteQuery(q);
      timing.shift();
    }
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    textures.clear();
    timing = [];
  };
  const onRestored = () => {
    setup();
    lost = false;
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  setup();
  const texture = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // Mipmaps keep a zoomed-out picture from shimmering.
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    return t;
  };
  /** True once `tile` holds the pattern's raster. */
  const holdTile = (pattern: Pattern) => {
    if (pattern.key === tileKey) {
      return true;
    }
    const raster = pattern.raster();
    if (!raster) {
      return false;
    }
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tile);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, raster);
    gl.activeTexture(gl.TEXTURE0);
    tileKey = pattern.key;
    return true;
  };
  const drop = (key: string) => {
    const t = textures.get(key);
    if (t) {
      gl.deleteTexture(t);
    }
    textures.delete(key);
  };

  const renderer: GlRenderer = {
    ready: () => !lost,
    upload(key, source) {
      // A texture made on a lost context stays dead once it is back: binding it fails, so the next upload would land
      // in whatever texture is still bound, and tiles would show one another's drawings.
      if (lost) {
        return;
      }
      readTimers();
      // One query at a time may run; a few waiting is plenty to follow the cost.
      const query = timer && timing.length < 4 ? gl.createQuery() : null;
      if (query && timer) {
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      }
      const began = performance.now();
      gl.activeTexture(gl.TEXTURE0);
      const t = textures.get(key) ?? texture();
      textures.set(key, t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      if (query && timer) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        timing.push(query);
      } else if (!timer) {
        measured(performance.now() - began);
      }
    },
    maxTexture: () => maxTexture,
    uploadMs() {
      readTimers();
      return uploadMs;
    },
    drop,
    draw(
      layers,
      { width, height },
      scale,
      { background: [r, g, b], pattern, grid },
      outlines,
    ) {
      if (canvas.width !== width) {
        canvas.width = width;
      }
      if (canvas.height !== height) {
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform3f(uniforms.background, r, g, b);
      const tiled = pattern !== null && holdTile(pattern);
      gl.uniform1i(uniforms.pattern, tiled ? 1 : 0);
      if (tiled) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, tile);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(uniforms.patternTile, 3);
        gl.uniform2f(uniforms.patternOffset, ...pattern.offset);
        gl.uniform1f(uniforms.patternSpacing, pattern.spacing);
      }
      gl.uniform1i(uniforms.grid, grid ? 1 : 0);
      if (grid) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        for (const [unit, t, data, slot] of [
          [1, rows.x, grid.rows.x, uniforms.gridX],
          [2, rows.y, grid.rows.y, uniforms.gridY],
        ] as const) {
          const texels = data.length / 4;
          const wide = Math.min(texels, maxTexture);
          const high = Math.ceil(texels / wide);
          if (high > maxTexture) {
            throw new Error(
              `a grid row of ${texels} px outgrows the GPU's textures`,
            );
          }
          const wrapped = new Uint8Array(wide * high * 4);
          wrapped.set(data);
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            wide,
            high,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            wrapped,
          );
          gl.uniform1i(slot, unit);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform4f(uniforms.gridColor, ...grid.color);
        gl.uniform4f(uniforms.gridBold, ...grid.bold);
      }
      gl.bindVertexArray(vao);
      gl.uniform1i(uniforms.textured, 0);
      gl.uniform4f(uniforms.rect, 0, 0, canvas.width, canvas.height);
      gl.uniform1f(uniforms.alpha, 1);
      gl.uniform1f(uniforms.feather, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.uniform1i(uniforms.textured, 1);
      /** Strokes the outlines, over all the screen or over `over` alone, then goes back to drawing layers. */
      const stroke = (over?: Rect) => {
        if (!outlines || outlines.frames.length === 0) {
          return;
        }
        const { frames, viewport, color, magicColor } = outlines;
        gl.useProgram(outline.program);
        gl.bindVertexArray(outline.vao);
        if (outline.of !== frames) {
          const data = new Float32Array(frames.length * 7);
          frames.forEach((f, i) => {
            const [x, xRest] = split(f.x);
            const [y, yRest] = split(f.y);
            data.set(
              [
                x,
                y,
                f.width,
                f.height,
                xRest,
                yRest,
                f.type === "magicframe" ? 1 : 0,
              ],
              i * 7,
            );
          });
          gl.bindBuffer(gl.ARRAY_BUFFER, outline.boxes);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          outline.of = frames;
        }
        const [scrollX, scrollXRest] = split(viewport.scrollX);
        const [scrollY, scrollYRest] = split(viewport.scrollY);
        const lineWidth = outlines.width * scale;
        const { at } = outline;
        gl.uniform2f(at.scroll, scrollX, scrollY);
        gl.uniform2f(at.scrollRest, scrollXRest, scrollYRest);
        gl.uniform1f(at.scale, viewport.zoom.value * scale);
        gl.uniform2f(at.resolution, canvas.width, canvas.height);
        gl.uniform1f(at.reach, lineWidth / 2 + 1);
        gl.uniform1f(at.width, lineWidth);
        gl.uniform1f(at.radius, outlines.radius * scale);
        gl.uniform4f(at.color, ...color);
        gl.uniform4f(at.magicColor, ...magicColor);
        if (over) {
          const x = Math.round(over.x * scale);
          const y = Math.round(over.y * scale);
          const w = Math.round((over.x + over.width) * scale) - x;
          const h = Math.round((over.y + over.height) * scale) - y;
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(x, canvas.height - y - h, Math.max(0, w), Math.max(0, h));
        }
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frames.length);
        gl.disable(gl.SCISSOR_TEST);
        gl.useProgram(program);
        gl.bindVertexArray(vao);
      };
      /** The snapshot has been drawn: what goes over it carries no outlines of its own. */
      let snapped = false;
      for (const { key, rect, alpha, feather } of layers) {
        const t = textures.get(key);
        if (!t || alpha <= 0) {
          continue;
        }
        if (key === SNAPSHOT_KEY) {
          stroke();
          snapped = true;
        }
        const w = rect.width * scale;
        const h = rect.height * scale;
        gl.uniform4f(uniforms.rect, rect.x * scale, rect.y * scale, w, h);
        gl.uniform1f(uniforms.alpha, alpha);
        gl.uniform1f(uniforms.feather, feather * scale);
        gl.uniform2f(uniforms.size, w, h);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (snapped && key !== SNAPSHOT_KEY) {
          stroke(rect);
        }
      }
      if (!snapped) {
        stroke();
      }
      gl.bindVertexArray(null);
    },
    dispose() {
      if (keep) {
        for (const key of [...textures.keys()]) {
          drop(key);
        }
        tileKey = "";
        return;
      }
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
  if (keep) {
    kept.set(canvas, renderer);
  }
  return renderer;
};
