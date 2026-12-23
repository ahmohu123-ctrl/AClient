// The player on the pedestal, as a real box model rather than a paper cut-out.
//
// A Minecraft skin is a texture wrapped around eleven boxes. This file builds those
// boxes, wraps the skin's own pixels around them, lights each face by the way it
// faces the light, and draws the result with the 2D canvas - no WebGL context, no
// engine, a few dozen textured quads, so it stays cheap on a weak laptop.

type Box = {
  size: [number, number, number];
  pos: [number, number, number];
  /** Skin region for each face, in texture pixels: [x, y, w, h]. */
  faces: Record<FaceName, [number, number, number, number]>;
  /** Mirrored horizontally, for the old 64x32 layout's left limbs. */
  mirror?: boolean;
};

type FaceName = "front" | "back" | "left" | "right" | "top" | "bottom";

/** Standard 64x64 skin regions, in texture pixels. */
function regions(baseX: number, baseY: number, w: number, h: number, d: number) {
  // Minecraft's unwrap: the four sides in a row, then top and bottom beside it.
  return {
    top: [baseX + d, baseY, w, d] as [number, number, number, number],
    bottom: [baseX + d + w, baseY, w, d] as [number, number, number, number],
    right: [baseX, baseY + d, d, h] as [number, number, number, number],
    front: [baseX + d, baseY + d, w, h] as [number, number, number, number],
    left: [baseX + d + w, baseY + d, d, h] as [number, number, number, number],
    back: [baseX + d + w + d, baseY + d, w, h] as [number, number, number, number],
  };
}

type Size = [number, number, number];
type Point3 = [number, number, number];

const HEAD = { size: [8, 8, 8] as Size, pos: [-4, 24, -4] as Point3 };
const BODY = { size: [8, 12, 4] as Size, pos: [-4, 12, -2] as Point3 };
const RIGHT_ARM = { size: [4, 12, 4] as Size, pos: [-8, 12, -2] as Point3 };
const LEFT_ARM = { size: [4, 12, 4] as Size, pos: [4, 12, -2] as Point3 };
const RIGHT_LEG = { size: [4, 12, 4] as Size, pos: [-4, 0, -2] as Point3 };
const LEFT_LEG = { size: [4, 12, 4] as Size, pos: [0, 0, -2] as Point3 };

const SKIN_BOXES: Box[] = [
  { ...HEAD, faces: regions(0, 0, 8, 8, 8) },
  { ...BODY, faces: regions(16, 16, 8, 12, 4) },
  { ...RIGHT_ARM, faces: regions(40, 16, 4, 12, 4) },
  { ...LEFT_ARM, faces: regions(32, 48, 4, 12, 4) },
  { ...RIGHT_LEG, faces: regions(0, 16, 4, 12, 4) },
  { ...LEFT_LEG, faces: regions(16, 48, 4, 12, 4) },
];

/** The second layer: hat, jacket, sleeves, trousers, a half pixel proud of the skin. */
function overlayBoxes(grow: number): Box[] {
  const inflate = (box: { size: Size; pos: Point3 }): { size: Size; pos: Point3 } => ({
    size: [box.size[0] + grow * 2, box.size[1] + grow * 2, box.size[2] + grow * 2],
    pos: [box.pos[0] - grow, box.pos[1] - grow, box.pos[2] - grow],
  });
  return [
    { ...inflate(HEAD), faces: regions(32, 0, 8, 8, 8) },
    { ...inflate(BODY), faces: regions(16, 32, 8, 12, 4) },
    { ...inflate(RIGHT_ARM), faces: regions(40, 32, 4, 12, 4) },
    { ...inflate(LEFT_ARM), faces: regions(48, 48, 4, 12, 4) },
    { ...inflate(RIGHT_LEG), faces: regions(0, 32, 4, 12, 4) },
    { ...inflate(LEFT_LEG), faces: regions(0, 48, 4, 12, 4) },
  ];
}

/** Every box that makes up the player: the skin and its overlay layer. */
function modelBoxes(skinIsOldLayout: boolean): Box[] {
  const overlay = overlayBoxes(0.5);
  if (skinIsOldLayout) {
    // A 64x32 skin has no left arm or leg of its own: they are the right ones,
    // mirrored, the way the game draws them.
    const mirrorOf = (box: Box, pos: Point3): Box => ({ ...box, pos, mirror: true });
    return [
      SKIN_BOXES[0],
      SKIN_BOXES[1],
      SKIN_BOXES[2],
      mirrorOf(SKIN_BOXES[2], LEFT_ARM.pos),
      SKIN_BOXES[4],
      mirrorOf(SKIN_BOXES[4], LEFT_LEG.pos),
      overlay[0],
      overlay[1],
      overlay[2],
      mirrorOf(overlay[2], [LEFT_ARM.pos[0] - 0.5, LEFT_ARM.pos[1] - 0.5, LEFT_ARM.pos[2] - 0.5]),
      overlay[4],
      mirrorOf(overlay[4], [LEFT_LEG.pos[0] - 0.5, LEFT_LEG.pos[1] - 0.5, LEFT_LEG.pos[2] - 0.5]),
    ];
  }
  return [...SKIN_BOXES, ...overlay];
}

type Vec = [number, number, number];
type Quad = {
  points: Vec[];
  /** Which way this face looks, in the model's own space. */
  normal: Vec;
  uv: [number, number, number, number];
  shade: number;
  tint?: string;
  /** The old 64x32 layout mirrors one limb onto the other. */
  flip?: boolean;
};

function boxQuads(box: Box): Quad[] {
  const [w, h, d] = box.size;
  const [x, y, z] = box.pos;
  const x0 = x, x1 = x + w, y0 = y, y1 = y + h, z0 = z, z1 = z + d;
  const quads: Quad[] = [
    // Corner order is the same on every face: top-left, top-right, bottom-right,
    // bottom-left as seen from outside. That keeps the texture upright and the
    // winding, and so the outward normal, consistent.
    { points: [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]], normal: [0, 0, 1], uv: box.faces.front, shade: 0.92 },
    { points: [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]], normal: [0, 0, -1], uv: box.faces.back, shade: 0.72 },
    { points: [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]], normal: [1, 0, 0], uv: box.faces.right, shade: 0.8 },
    { points: [[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]], normal: [-1, 0, 0], uv: box.faces.left, shade: 0.8 },
    { points: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], normal: [0, 1, 0], uv: box.faces.top, shade: 1 },
    { points: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], normal: [0, -1, 0], uv: box.faces.bottom, shade: 0.55 },
  ];
  if (box.mirror) {
    for (const quad of quads) quad.flip = true;
  }
  return quads;
}

/** A solid box in one colour, for the cosmetics that hang off the model. */
function solidBox(size: Size, pos: Point3, colour: string): Quad[] {
  const faces = regions(0, 0, 1, 1, 1);
  const box: Box = { size, pos, faces };
  return boxQuads(box).map((quad) => ({ ...quad, uv: [0, 0, 0, 0], tint: colour }));
}

type Rect = { x0: number; x1: number; z0: number; z1: number };

/**
 * A six-sided solid whose top can differ from its bottom: a spike, a feather, a flared
 * cape. Every face's outward direction is worked out from the shape itself, so a
 * tapered box is lit and culled exactly like a plain one.
 */
function taper(bottom: Rect, top: Rect, y0: number, y1: number, colour: string): Quad[] {
  const corner = (rect: Rect, y: number): Vec[] => [
    [rect.x0, y, rect.z0],
    [rect.x1, y, rect.z0],
    [rect.x1, y, rect.z1],
    [rect.x0, y, rect.z1],
  ];
  const [b00, b10, b11, b01] = corner(bottom, y0);
  const [t00, t10, t11, t01] = corner(top, y1);
  const centre: Vec = [
    (bottom.x0 + bottom.x1 + top.x0 + top.x1) / 4,
    (y0 + y1) / 2,
    (bottom.z0 + bottom.z1 + top.z0 + top.z1) / 4,
  ];
  const faces: Vec[][] = [
    [t01, t11, b11, b01],
    [t10, t00, b00, b10],
    [t11, t10, b10, b11],
    [t00, t01, b01, b00],
    [t00, t10, t11, t01],
    [b01, b11, b10, b00],
  ];
  return faces.map((points) => {
    const [a, b, c] = points;
    const u: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: Vec = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    let normal: Vec = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const length = Math.hypot(...normal) || 1;
    normal = [normal[0] / length, normal[1] / length, normal[2] / length];
    const middle: Vec = [
      (points[0][0] + points[1][0] + points[2][0] + points[3][0]) / 4,
      (points[0][1] + points[1][1] + points[2][1] + points[3][1]) / 4,
      (points[0][2] + points[1][2] + points[2][2] + points[3][2]) / 4,
    ];
    const outward = (middle[0] - centre[0]) * normal[0]
      + (middle[1] - centre[1]) * normal[1]
      + (middle[2] - centre[2]) * normal[2];
    if (outward < 0) normal = [-normal[0], -normal[1], -normal[2]];
    const shade = 0.6 + 0.3 * Math.max(0, normal[1]) + 0.08 * Math.abs(normal[2]);
    return { points, normal, uv: [0, 0, 0, 0], shade, tint: colour };
  });
}

const rect = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });

export type Worn = { slot: string; art: string };

type ModelOptions = {
  skin: string | null;
  worn: Worn[];
};

const COSMETIC_COLOURS: Record<string, string> = {
  // His wardrobe: a cyan neon crown and cyber dragon wings, near-black with a glowing
  // edge. These are the mockup's own colours.
  crown: "#57f7f9",
  halo: "#57f7f9",
  lantern: "#ffcf6b",
  wings: "#1b1030",
  cape: "#3a2f8f",
  cloak: "#29c9df",
};
const NEON = "#8ffcff";

/** The cosmetics, in the model's own space: a crown sits on the head, wings on the
 * back, a cape hangs behind, a halo floats above, and all of them turn with the body. */
function cosmeticQuads(worn: Worn[]): Quad[] {
  const quads: Quad[] = [];
  for (const item of worn) {
    const colour = COSMETIC_COLOURS[item.art] ?? "#8ffcff";
    if (item.art === "crown") {
      // A band around the head, a bright rim, and five spikes standing on the rim in a
      // ring - one front, one back, one each side, one centre - of different heights.
      quads.push(...taper(rect(-4.5, 4.5, -4.5, 4.5), rect(-4.4, 4.4, -4.4, 4.4), 32.0, 33.8, colour));
      quads.push(...taper(rect(-4.8, 4.8, -4.8, 4.8), rect(-4.8, 4.8, -4.8, 4.8), 33.8, 34.2, NEON));
      const spikes: [number, number, number][] = [
        [0, 0, 2.8], [-3.2, 0, 2.2], [3.2, 0, 2.2], [0, -3.2, 2.0], [0, 3.2, 1.8],
      ];
      for (const [x, z, height] of spikes) {
        quads.push(...taper(
          rect(x - 1.0, x + 1.0, z - 1.0, z + 1.0),
          rect(x - 0.6, x + 0.6, z - 0.6, z + 0.6),
          34.2, 34.2 + height, colour));
      }
      quads.push(...solidBox([1.5, 1.5, 1.5], [-0.75, 33.2, -5.4], NEON));
    } else if (item.art === "halo") {
      quads.push(...solidBox([8, 0.5, 8], [-4, 37.6, -4], colour));
    } else if (item.art === "lantern") {
      quads.push(...solidBox([2.2, 2.6, 2.2], [5.2, 27.4, -1.1], "#2b3a4b"));
      quads.push(...solidBox([1.5, 1.7, 1.5], [5.55, 27.8, -0.75], colour));
    } else if (item.art === "wings") {
      // Three feathers a side rooted at the upper back and sweeping out and back, each
      // tapered, so from the front they rise behind the shoulders rather than beside
      // the hands.
      for (const side of [-1, 1] as const) {
        const root = side * 1.6;
        const feathers: [number, number, number, number][] = [
          [1.0, 7.0, 23.6, 31.0],
          [2.0, 9.8, 18.6, 28.0],
          [3.0, 12.2, 13.6, 24.8],
        ];
        for (const [near, far, yLow, yHigh] of feathers) {
          const nearX = root + side * near;
          const farX = root + side * far;
          quads.push(...taper(
            rect(nearX - 0.9, nearX + 0.9, -4.2, -1.8),
            rect(farX - 0.6, farX + 0.6, -5.6, -3.4),
            yLow, yHigh, colour));
          // The glowing leading edge, the character of the pair in his picture.
          quads.push(...taper(
            rect(nearX - 1.0, nearX + 1.0, -4.3, -3.9),
            rect(farX - 0.7, farX + 0.7, -5.7, -5.3),
            yLow + 0.3, yHigh, NEON));
        }
      }
    } else if (item.art === "cape") {
      // From the shoulders to the knees, wider than the body and flared, so its edges
      // show from the front as well as the back.
      // Two halves rather than one sheet, so each side is sorted and drawn on its own
      // and both edges show from the front.
      quads.push(...taper(rect(-10.6, -0.4, -5.6, -4.2), rect(-4.4, -0.2, -3.8, -3.0), 4.4, 24.6, colour));
      quads.push(...taper(rect(0.4, 10.6, -5.6, -4.2), rect(0.2, 4.4, -3.8, -3.0), 4.4, 24.6, colour));
      // A bright hem: the cape's own colour is dark by design, and against the rail's
      // night background its far edge disappeared without this.
      quads.push(...taper(rect(-10.6, 10.6, -5.7, -4.1), rect(-10.2, 10.2, -5.6, -4.2), 4.4, 5.5, "#8ffcff"));
    } else if (item.art === "cloak") {
      quads.push(...taper(rect(-9.8, -0.4, -5.2, -3.9), rect(-4.6, -0.2, -3.9, -3.1), 2.6, 24.8, colour));
      quads.push(...taper(rect(0.4, 9.8, -5.2, -3.9), rect(0.2, 4.6, -3.9, -3.1), 2.6, 24.8, colour));
    }
  }
  return quads;
}

function rotate(point: Vec, yaw: number, pitch: number): Vec {
  const [x, y, z] = point;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const xr = x * cosY + z * sinY;
  const zr = -x * sinY + z * cosY;
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  const yr = y * cosP - zr * sinP;
  const zr2 = y * sinP + zr * cosP;
  return [xr, yr, zr2];
}

type Live = {
  canvas: HTMLCanvasElement;
  skin: HTMLImageElement | null;
  oldLayout: boolean;
  worn: Worn[];
  yaw: number;
  pitch: number;
  dragging: boolean;
  lastX: number;
  lastY: number;
};

const live = new Set<Live>();
let looping = false;

function reduceMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The glowing hexagonal platform and the beam of light under the player. */
function drawStage(
  ctx: CanvasRenderingContext2D,
  centreX: number,
  groundY: number,
  scale: number,
) {
  const beam = ctx.createLinearGradient(0, groundY - 40 * scale, 0, groundY);
  beam.addColorStop(0, "rgba(87, 247, 249, 0)");
  beam.addColorStop(0.7, "rgba(87, 247, 249, 0.10)");
  beam.addColorStop(1, "rgba(87, 247, 249, 0.26)");
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(centreX - 5 * scale, groundY - 40 * scale);
  ctx.lineTo(centreX + 5 * scale, groundY - 40 * scale);
  ctx.lineTo(centreX + 11 * scale, groundY);
  ctx.lineTo(centreX - 11 * scale, groundY);
  ctx.closePath();
  ctx.fill();

  const hex = (radius: number, squash: number) => {
    ctx.beginPath();
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 3) * index + Math.PI / 6;
      const x = centreX + Math.cos(angle) * radius * scale;
      const y = groundY + Math.sin(angle) * radius * squash * scale;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  ctx.save();
  hex(15, 0.42);
  ctx.fillStyle = "rgba(12, 20, 34, 0.92)";
  ctx.fill();
  ctx.shadowColor = "rgba(87, 247, 249, 0.85)";
  ctx.shadowBlur = 16;
  ctx.strokeStyle = "rgba(87, 247, 249, 0.95)";
  ctx.lineWidth = 2;
  ctx.stroke();
  hex(11.5, 0.42);
  ctx.strokeStyle = "rgba(87, 247, 249, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/** A pool of cyan light at the base, so the figure is lit from the platform up. */
function underLight(ctx: CanvasRenderingContext2D, centreX: number, groundY: number, scale: number) {
  const glow = ctx.createRadialGradient(centreX, groundY, 0, centreX, groundY, 16 * scale);
  glow.addColorStop(0, "rgba(87, 247, 249, 0.30)");
  glow.addColorStop(0.55, "rgba(87, 247, 249, 0.10)");
  glow.addColorStop(1, "rgba(87, 247, 249, 0)");
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = glow;
  ctx.fillRect(centreX - 16 * scale, groundY - 8 * scale, 32 * scale, 16 * scale);
  ctx.restore();
}

function frame() {
  for (const model of live) {
    if (!model.canvas.isConnected) {
      live.delete(model);
      continue;
    }
    if (!model.dragging && !reduceMotion()) {
      // A slow idle turn: obviously a model, not a picture.
      model.yaw += 0.006;
    }
    draw(model);
  }
  if (live.size === 0) {
    looping = false;
    return;
  }
  requestAnimationFrame(frame);
}

function draw(model: Live) {
  const canvas = model.canvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 220;
  const height = canvas.clientHeight || 300;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // The model is 40 units tall (feet at 0, halo above 38); fit it with a margin.
  const scale = Math.min(height / 50, width / 34);
  const centreX = width / 2;
  // The feet sit on the pedestal: the model is 40 units tall with the halo above it.
  const groundY = height * 0.88;

  // The stage his panel draws: a beam of light rising from a neon hexagon, with the
  // figure lit from below by it.
  drawStage(ctx, centreX, groundY, scale);

  const quads: { quad: Quad; depth: number; projected: [number, number][] }[] = [];
  const all = [...modelBoxes(model.oldLayout).flatMap(boxQuads), ...cosmeticQuads(model.worn)];
  for (const quad of all) {
    const rotated = quad.points.map((point) => rotate(point, model.yaw, model.pitch));
    // The face's own outward direction, turned with the model: a face looking away
    // from the viewer is not drawn.
    const [, ny, nz] = rotate(quad.normal, model.yaw, model.pitch);
    if (nz <= 0) continue;
    const depth = rotated.reduce((sum, point) => sum + point[2], 0) / 4;
    const projected = rotated.map(([x, y]) => [centreX + x * scale, groundY - y * scale] as [number, number]);
    const light = Math.min(1, Math.max(0.35, quad.shade + ny * 0.06));
    quads.push({ quad: { ...quad, shade: light }, depth, projected });
  }
  quads.sort((left, right) => left.depth - right.depth);

  for (const { quad, projected } of quads) {
    const [p0, p1, , p3] = projected;
    const ex = (p1[0] - p0[0]) / 1;
    const ey = (p1[1] - p0[1]) / 1;
    const fx = (p3[0] - p0[0]) / 1;
    const fy = (p3[1] - p0[1]) / 1;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p1[0] + fx, p1[1] + fy);
    ctx.lineTo(p0[0] + fx, p0[1] + fy);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(dpr * ex, dpr * ey, dpr * fx, dpr * fy, dpr * p0[0], dpr * p0[1]);
    if (quad.tint) {
      ctx.fillStyle = quad.tint;
      ctx.fillRect(0, 0, 1, 1);
    } else if (model.skin) {
      const [u, v, uw, uh] = quad.uv;
      ctx.imageSmoothingEnabled = false;
      if (quad.flip) {
        ctx.translate(1, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(model.skin, u, v, uw, uh, 0, 0, 1, 1);
    }
    ctx.restore();
    // Light: the same shading on the skin and on the cosmetics, so they sit together.
    if (quad.shade < 1) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.55, 1 - quad.shade);
      ctx.fillStyle = "#05090f";
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p1[0] + fx, p1[1] + fy);
      ctx.lineTo(p0[0] + fx, p0[1] + fy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  underLight(ctx, centreX, groundY, scale);
}

/**
 * A canvas holding the player model. It turns slowly on its own, can be dragged or
 * turned with the arrow keys, and stops when it leaves the page.
 */
export function playerModel(options: ModelOptions): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "model-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Player model");

  const model: Live = {
    canvas,
    skin: null,
    oldLayout: false,
    worn: options.worn,
    // About twenty degrees off dead-on, so the depth reads at rest.
    yaw: -0.35,
    pitch: -0.12,
    dragging: false,
    lastX: 0,
    lastY: 0,
  };

  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => {
    model.skin = image;
    model.oldLayout = image.naturalHeight === 32;
    draw(model);
  };
  // No skin yet: our own default texture, made here rather than fetched.
  image.src = options.skin ?? defaultSkinTexture();

  canvas.addEventListener("pointerdown", (event) => {
    model.dragging = true;
    model.lastX = event.clientX;
    model.lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("is-turning");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!model.dragging) return;
    model.yaw += (event.clientX - model.lastX) * 0.012;
    model.pitch = Math.max(-0.7, Math.min(0.5, model.pitch + (event.clientY - model.lastY) * 0.006));
    model.lastX = event.clientX;
    model.lastY = event.clientY;
  });
  const release = () => {
    model.dragging = false;
    canvas.classList.remove("is-turning");
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 0.3 : 0.12;
    if (event.key === "ArrowLeft") model.yaw -= step;
    else if (event.key === "ArrowRight") model.yaw += step;
    else if (event.key === "ArrowUp") model.pitch = Math.max(-0.7, model.pitch - step * 0.4);
    else if (event.key === "ArrowDown") model.pitch = Math.min(0.5, model.pitch + step * 0.4);
    else return;
    event.preventDefault();
    draw(model);
  });

  live.add(model);
  if (!looping) {
    looping = true;
    requestAnimationFrame(frame);
  }
  return canvas;
}

/**
 * Our own default skin: a full 64x64 texture, every face painted, so the model has no
 * holes. Minecraft's shape and layout, AClient's colours - nothing traced from Mojang.
 */
export function defaultSkinTexture(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const fill = (region: [number, number, number, number], colour: string) => {
    ctx.fillStyle = colour;
    ctx.fillRect(region[0], region[1], region[2], region[3]);
  };
  const paint = (base: Box, colour: string, faceColour: string) => {
    for (const region of Object.values(base.faces)) fill(region, colour);
    fill(base.faces.front, faceColour);
  };

  // The wardrobe mockup's figure, colour for colour: teal shirt with a paler collar
  // and sleeves, indigo trousers, dark shoes, brown hair and beard, warm skin. Drawn
  // here as our own texture - the shape is Minecraft's, the pixels are ours.
  const skin = "#c79c6e";
  const skinShade = "#b4886b";
  const hair = "#3b2a1d";
  const shirt = "#00a6a6";
  const shirtLight = "#37c8c8";
  const trousers = "#3b2e8c";
  const shoes = "#2b2b2b";

  paint({ ...HEAD, faces: regions(0, 0, 8, 8, 8) }, hair, skin);
  paint({ ...BODY, faces: regions(16, 16, 8, 12, 4) }, shirt, shirt);
  paint({ ...RIGHT_ARM, faces: regions(40, 16, 4, 12, 4) }, shirt, shirt);
  paint({ ...LEFT_ARM, faces: regions(32, 48, 4, 12, 4) }, shirt, shirt);
  paint({ ...RIGHT_LEG, faces: regions(0, 16, 4, 12, 4) }, trousers, trousers);
  paint({ ...LEFT_LEG, faces: regions(16, 48, 4, 12, 4) }, trousers, trousers);

  // Face: hair, eyes, the beard along the jaw.
  fill([8, 8, 8, 2], hair);
  fill([9, 10, 1, 1], "#ffffff");
  fill([12, 10, 1, 1], "#ffffff");
  fill([10, 10, 1, 1], "#3b5b8c");
  fill([13, 10, 1, 1], "#3b5b8c");
  fill([8, 12, 8, 1], skinShade);
  fill([9, 13, 6, 2], hair);
  fill([8, 15, 8, 1], skinShade);
  // Collar and sleeves: the lighter teal the mockup shows.
  fill([20, 20, 8, 1], shirtLight);
  fill([20, 21, 2, 1], shirtLight);
  fill([26, 21, 2, 1], shirtLight);
  fill([44, 20, 4, 1], shirtLight);
  fill([36, 52, 4, 1], shirtLight);
  // Hands and shoes.
  fill([44, 28, 4, 4], skin);
  fill([36, 60, 4, 4], skin);
  fill([4, 30, 4, 2], shoes);
  fill([20, 62, 4, 2], shoes);
  return canvas.toDataURL("image/png");
}
