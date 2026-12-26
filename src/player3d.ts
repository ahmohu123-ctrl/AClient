import * as THREE from "three";
import { PlayerObject } from "skinview3d";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { defaultSkinTexture } from "./skin3d";

export type Worn = { art: string };

type Options = { skin: string | null; worn: Worn[] };

/**
 * The figure is the real Minecraft player model, built by skinview3d: standard 64x64
 * layout, every face, the outer skin layer, the classic and slim arm widths. We do not
 * hand-place a single skin quad any more. Our own work is the cosmetics, the stage and
 * the lighting.
 */
const neon = (colour: string, intensity = 1.4) =>
  new THREE.MeshStandardMaterial({
    color: colour,
    emissive: new THREE.Color(colour),
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.1,
    toneMapped: false,
  });

/** A flat hexagonal band, laid on the platform's top face, that reads as one bright line. */
function hexRing(radius: number, thickness: number, material: THREE.Material) {
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2 + Math.PI / 6;
    const ox = Math.sin(angle) * radius;
    const oz = Math.cos(angle) * radius;
    const ix = Math.sin(angle) * (radius - thickness);
    const iz = Math.cos(angle) * (radius - thickness);
    if (index === 0) {
      shape.moveTo(ox, oz);
      hole.moveTo(ix, iz);
    } else {
      shape.lineTo(ox, oz);
      hole.lineTo(ix, iz);
    }
  }
  shape.closePath();
  hole.closePath();
  shape.holes.push(hole);
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** The platform: a raised hexagon plate, a cyan ring inset on top, a purple ring round the edge. */
function platform() {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: "#55658c", roughness: 0.32, metalness: 0.25 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(14.2, 14.6, 2.2, 6), stone);
  plate.position.y = -1.1;
  plate.rotation.y = Math.PI / 6;
  group.add(plate);

  const topFace = new THREE.Mesh(
    new THREE.CylinderGeometry(14.1, 14.1, 0.12, 6),
    new THREE.MeshStandardMaterial({ color: "#66779f", roughness: 0.3, metalness: 0.4 }),
  );
  topFace.position.y = 0.02;
  topFace.rotation.y = Math.PI / 6;
  group.add(topFace);

  const cyan = hexRing(10.9, 0.8, neon("#3ff0ff", 2.4));
  cyan.position.y = 0.1;
  group.add(cyan);

  const purple = new THREE.Mesh(
    new THREE.CylinderGeometry(14.6, 14.6, 0.45, 6, 1, true),
    neon("#8a5cff", 1.5),
  );
  const spill = new THREE.PointLight(0x8a5cff, 26, 44);
  spill.position.set(0, 1.8, 0);
  purple.position.y = -0.35;
  purple.rotation.y = Math.PI / 6;
  group.add(purple);
  group.add(spill);
  return group;
}

/** The crown: a purple base band with tall cyan spikes standing round it. */
function crown(card = false) {
  const group = new THREE.Group();
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(5.9, 6.0, 2.2, 22, 1, true),
    neon("#4a2ba8", 0.7),
  );
  band.material.side = THREE.DoubleSide;
  band.position.y = 7.45;
  group.add(band);

  // Tall spikes with clear gaps between them, so the silhouette reads as a crown
  // from across the room instead of a bright band.
  // On the rail the spikes are the bright cyan ones. On the card the same crown has to
  // read as violet, so its spikes lose most of the emissive and keep the base colour.
  const spike = card ? neon("#6b3cf0", 0.28) : neon("#22d0ff", 1.4);
  const rim = card ? neon("#b79bff", 0.4) : neon("#d8fbff", 1.1);
  const count = 10;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const x = Math.sin(angle) * 6.0;
    const z = Math.cos(angle) * 6.0;
    const tall = index % 2 === 0 ? 2.7 : 2.1;
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.7, tall, 1.7), spike);
    block.position.set(x, 8.65 + tall / 2, z);
    block.rotation.y = angle;
    group.add(block);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.34, 1.2), rim);
    tip.position.set(x, 8.65 + tall + 0.17, z);
    tip.rotation.y = angle;
    group.add(tip);
  }

  if (!card) {
    const shine = new THREE.PointLight(0x6ef8ff, 7, 13);
    shine.position.set(0, 10.6, 0);
    group.add(shine);
  }
  return group;
}

/** The wings: a dark arm along the top edge, four curved fingers, glowing membrane between. */
function wings(card = false) {
  const group = new THREE.Group();
  const spine = new THREE.MeshStandardMaterial({ color: "#120c26", roughness: 0.65, metalness: 0.2 });
  const tipGlow = neon("#e070ff", 2.2);
  const gradient = (() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 4;
    const ctx = canvas.getContext("2d")!;
    const paint = ctx.createLinearGradient(0, 0, 64, 0);
    // The card's wings need deeper colour than the rail's: the same membrane washed out
    // to near-white against the dark card, so the card uses a saturated version.
    if (card) {
      paint.addColorStop(0, "#6fd8ee");
      paint.addColorStop(0.34, "#1c6fa8");
      paint.addColorStop(0.62, "#3fb8dc");
      paint.addColorStop(1, "#8fe8f8");
    } else {
      paint.addColorStop(0, "#9fe6f2");
      paint.addColorStop(0.34, "#3b8fc8");
      paint.addColorStop(0.62, "#7fdcf0");
      paint.addColorStop(1, "#c2f4fc");
    }
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, 64, 4);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  })();

  const tube = (points: [number, number][], radius: number, material: THREE.Material) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 6, false), material);
  };

  for (const side of [-1, 1] as const) {
    const wing = new THREE.Group();
    // The arm runs up and out over the shoulder; the fingers hang from it.
    const arm: [number, number][] = [
      [side * 2.4, 6.0],
      [side * 5.8, 10.4],
      [side * 9.8, 11.6],
      [side * 13.2, 9.4],
    ];
    const fingers: [number, number][][] = [
      [[side * 3.4, 6.8], [side * 4.2, 5.2], [side * 4.6, 3.0]],
      [[side * 6.2, 10.2], [side * 7.4, 7.2], [side * 8.0, 2.6]],
      [[side * 9.2, 11.4], [side * 10.6, 7.6], [side * 11.2, 1.8]],
      [[side * 12.0, 10.2], [side * 13.2, 7.0], [side * 13.6, 3.6]],
    ];

    // The membrane: one quad between each pair of neighbouring ribs, so the surface is
    // the same shape as the bones and never depends on triangulating a curve.
    const positions: number[] = [];
    const uvs: number[] = [];
    const push = (x: number, y: number) => {
      positions.push(x, y, 0);
      uvs.push(Math.min(1, Math.max(0, (Math.abs(x) - 2.4) / (13.6 - 2.4))), 0.5);
    };
    for (let index = 0; index < fingers.length - 1; index += 1) {
      const a0 = fingers[index][0];
      const t0 = fingers[index][2];
      const a1 = fingers[index + 1][0];
      const t1 = fingers[index + 1][2];
      // The bottom edge sags between the fingers, so the membrane scallops the way his does.
      const sagX = (t0[0] + t1[0]) / 2;
      const sagY = Math.max(t0[1], t1[1]) + 0.9;
      push(a0[0], a0[1]);
      push(a1[0], a1[1]);
      push(sagX, sagY);
      push(a0[0], a0[1]);
      push(sagX, sagY);
      push(t0[0], t0[1]);
      push(a1[0], a1[1]);
      push(t1[0], t1[1]);
      push(sagX, sagY);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    const membrane = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ map: gradient, side: THREE.DoubleSide, transparent: true, opacity: 0.96, toneMapped: false }),
    );
    membrane.position.z = -2.95;
    wing.add(membrane);

    // A dark rim all the way round: the same surface grown outward from its own centre,
    // sitting just behind, so every edge of the membrane has a dark line under it.
    const rimGeometry = geometry.clone();
    const rimPositions = rimGeometry.attributes.position as THREE.BufferAttribute;
    let cx = 0;
    let cy = 0;
    for (let index = 0; index < rimPositions.count; index += 1) {
      cx += rimPositions.getX(index);
      cy += rimPositions.getY(index);
    }
    cx /= rimPositions.count;
    cy /= rimPositions.count;
    for (let index = 0; index < rimPositions.count; index += 1) {
      const x = rimPositions.getX(index);
      const y = rimPositions.getY(index);
      rimPositions.setXY(index, cx + (x - cx) * 1.17, cy + (y - cy) * 1.17);
    }
    rimPositions.needsUpdate = true;
    const edge = new THREE.Mesh(
      rimGeometry,
      new THREE.MeshBasicMaterial({ color: "#0b0820", side: THREE.DoubleSide }),
    );
    edge.position.z = -3.05;
    wing.add(edge);

    const armMesh = tube(arm, 0.7, spine);
    armMesh.position.z = -2.7;
    wing.add(armMesh);
    for (const finger of fingers) {
      const bone = tube(finger, 0.34, spine);
      bone.position.z = -2.72;
      wing.add(bone);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), spine);
      knob.position.set(finger[2][0], finger[2][1], -2.72);
      wing.add(knob);
      const tip = finger[2];
      // A rounded, curled tip: a small curve turning back on itself, capped with a bead.
      const curlCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tip[0], tip[1], 0),
        new THREE.Vector3(tip[0] + side * 0.5, tip[1] - 0.35, 0),
        new THREE.Vector3(tip[0] + side * 0.75, tip[1] - 0.05, 0),
        new THREE.Vector3(tip[0] + side * 0.55, tip[1] + 0.3, 0),
      ]);
      const curlMesh = new THREE.Mesh(new THREE.TubeGeometry(curlCurve, 12, 0.26, 6, false), spine);
      curlMesh.position.z = -2.72;
      wing.add(curlMesh);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10), tipGlow);
      glow.position.set(tip[0] + side * 0.55, tip[1] + 0.3, -2.72);
      wing.add(glow);
    }
    // Splayed out from the back, the way his sit: the wing plane angles away from the
    // spine so the outer half clears the shoulders and the head.
    wing.rotation.y = side * -0.5;
    wing.position.x = side * 2.2;
    wing.position.y = 2.6;
    wing.scale.set(1.22, 1.22, 1);
    group.add(wing);
  }
  return group;
}

/** How each cosmetic is lit for its card: bright enough to read, not blown to white. */
const ART_TUNE: Record<string, { exposure: number; bloom: number; threshold: number }> = {
  wings: { exposure: 1.2, bloom: 0.5, threshold: 1.0 },
  crown: { exposure: 1.5, bloom: 0.5, threshold: 0.95 },
  halo: { exposure: 1.5, bloom: 0.9, threshold: 0.85 },
  lantern: { exposure: 1.9, bloom: 1.1, threshold: 0.8 },
  cape: { exposure: 1.7, bloom: 0.6, threshold: 0.9 },
  cloak: { exposure: 1.8, bloom: 0.7, threshold: 0.85 },
};

/** How much of the card each object should fill: a wide pair of wings can go bigger than a cube. */
const ART_FILL: Record<string, number> = { wings: 2.15, crown: 1.85, halo: 1.8, cape: 1.7, cloak: 1.6 };

/** One shared cache of cosmetic card art: the same geometry, lit the same way. */
const artCache = new Map<string, string>();

/** The object a cosmetic is, in 3D, for its card art. */
function cosmeticObject(kind: string): THREE.Object3D | null {
  if (kind === "wings") return wings(true);
  if (kind === "crown") return crown(true);
  if (kind === "halo") {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 14, 48), neon("#57f7f9", 2.4));
    ring.rotation.x = Math.PI / 2.4;
    group.add(ring);
    const light = new THREE.PointLight(0x57f7f9, 5, 7);
    group.add(light);
    return group;
  }
  if (kind === "lantern") {
    const group = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: "#3a2f22", roughness: 0.45, metalness: 0.75 });
    // A lantern is a frame, not a solid box: the flame has to be visible inside it, so
    // the body is four corner posts between a floor and a roof.
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.86), metal);
    floor.position.y = -0.56;
    group.add(floor);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.86), metal);
    roof.position.y = 0.56;
    group.add(roof);
    for (const [x, z] of [[-0.37, -0.37], [0.37, -0.37], [-0.37, 0.37], [0.37, 0.37]] as const) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.12, 0.11), metal);
      post.position.set(x, 0, z);
      group.add(post);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 20), neon("#ffd27a", 3.4));
    group.add(core);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 14), neon("#fff0c2", 3.0));
    flame.position.y = 0.2;
    group.add(flame);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8), metal);
    cap.position.y = 0.82;
    group.add(cap);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 16), metal);
    hook.position.y = 1.12;
    group.add(hook);
    const light = new THREE.PointLight(0xffc46a, 9, 9);
    group.add(light);
    return group;
  }
  if (kind === "cape" || kind === "cloak") {
    const group = new THREE.Group();
    const cloth = kind === "cape" ? "#2f8fe0" : "#2a2f6a";
    const sheen = kind === "cape" ? "#7fe6ff" : "#5b4bc4";
    const sheet = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.32, 2.0, 24, 1, true, Math.PI * 0.6, Math.PI * 0.8),
      new THREE.MeshStandardMaterial({
        color: cloth, roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide,
        emissive: new THREE.Color(sheen), emissiveIntensity: kind === "cape" ? 0.22 : 0.1,
      }),
    );
    group.add(sheet);
    if (kind === "cloak") {
      // A few fixed stars, so the same cloak renders the same way every time.
      const stars: [number, number, number][] = [
        [-0.5, 0.55, 0.95], [0.2, 0.7, 0.9], [0.62, 0.2, 0.8], [-0.25, -0.1, 1.0],
        [0.45, -0.55, 0.75], [-0.6, -0.45, 0.85], [0.05, 0.15, 1.05], [-0.05, -0.75, 0.8],
      ];
      for (const [x, y, z] of stars) {
        const star = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), neon("#dceaff", 2.6));
        star.position.set(x, y, z);
        group.add(star);
      }
    }
    return group;
  }
  return null;
}

/**
 * A cosmetic rendered as card art in the same scene as the figure: the real geometry,
 * the same lights and the same bloom, so the card and the character show one object.
 */
export function cosmeticRender(kind: string): string | null {
  const cached = artCache.get(kind);
  if (cached) return cached;
  const object = cosmeticObject(kind);
  if (!object) return null;
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    const canvas = document.createElement("canvas");
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!renderer.getContext()) return null;
    renderer.setPixelRatio(2);
    renderer.setSize(220, 165, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const tune = ART_TUNE[kind] ?? { exposure: 1.75, bloom: 1.0, threshold: 0.8 };
    renderer.toneMappingExposure = tune.exposure;
    renderer.setClearColor(0x000000, 1);

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0x4a5c84, 2.6));
    const key = new THREE.DirectionalLight(0xfff2e2, 3.2);
    key.position.set(-6, 8, 9);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fd8ff, 2.4);
    rim.position.set(-5, 5, -8);
    scene.add(rim);

    // Normalise every cosmetic to the same size and centre, so all six cards frame alike.
    const first = new THREE.Box3().setFromObject(object);
    const size = first.getSize(new THREE.Vector3());
    // Width and height decide the framing: depth only tilts the object, and a wing's
    // depth would otherwise shrink it to nothing.
    const fill = ART_FILL[kind] ?? 1.7;
    object.scale.multiplyScalar(fill / Math.max(size.x, size.y));
    object.updateMatrixWorld(true);
    const second = new THREE.Box3().setFromObject(object);
    object.position.sub(second.getCenter(new THREE.Vector3()));
    scene.add(object);

    const camera = new THREE.PerspectiveCamera(32, 220 / 165, 0.1, 200);
    camera.position.set(0.22, 0.3, 3.0);
    camera.lookAt(0, 0, 0);

    const composer = new EffectComposer(renderer);
    composer.setSize(220, 165);
    composer.addPass(new RenderPass(scene, camera));
    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
    composer.addPass(new UnrealBloomPass(buffer.clone(), tune.bloom, 0.45, tune.threshold));
    composer.render();

    // Two passes into one picture: the bloomed frame supplies the glow, and a plain
    // render of the same scene supplies the object itself at full strength. The glow is
    // masked away before the frame's edge, so no card ever shows a lit rectangle, while
    // the object on top stays exactly as bright as it is.
    const glow = document.createElement("canvas");
    glow.width = buffer.x;
    glow.height = buffer.y;
    glow.getContext("2d")!.drawImage(renderer.domElement, 0, 0, glow.width, glow.height);

    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);

    const flat = document.createElement("canvas");
    flat.width = buffer.x;
    flat.height = buffer.y;
    const context = flat.getContext("2d")!;
    context.fillStyle = "#141d28";
    context.fillRect(0, 0, flat.width, flat.height);

    const mask = context.createRadialGradient(
      flat.width / 2, flat.height / 2, Math.min(flat.width, flat.height) * 0.34,
      flat.width / 2, flat.height / 2, Math.min(flat.width, flat.height) * 0.62,
    );
    mask.addColorStop(0, "rgba(0, 0, 0, 1)");
    mask.addColorStop(0.7, "rgba(0, 0, 0, 0.75)");
    mask.addColorStop(1, "rgba(0, 0, 0, 0)");

    const glowLayer = document.createElement("canvas");
    glowLayer.width = flat.width;
    glowLayer.height = flat.height;
    const glowContext = glowLayer.getContext("2d")!;
    glowContext.drawImage(glow, 0, 0);
    glowContext.globalCompositeOperation = "destination-in";
    glowContext.fillStyle = mask;
    glowContext.fillRect(0, 0, flat.width, flat.height);

    context.globalCompositeOperation = "lighter";
    context.drawImage(glowLayer, 0, 0);
    context.globalCompositeOperation = "source-over";
    context.drawImage(renderer.domElement, 0, 0, flat.width, flat.height);
    const url = flat.toDataURL("image/png");
    artCache.set(kind, url);
    return url;
  } catch {
    return null;
  } finally {
    renderer?.dispose();
  }
}

/**
 * Which build a skin is drawn on. A slim skin leaves the strip beside its right arm
 * empty (2x4 and 2x12 patches), which the classic layout always fills with arm pixels.
 */
function skinBuild(image: HTMLImageElement): "slim" | "default" {
  if (image.width !== image.height || image.height < 64) return "default";
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "default";
  ctx.drawImage(image, 0, 0, 64, 64);
  const clear = (x: number, y: number, w: number, h: number) => {
    const data = ctx.getImageData(x, y, w, h).data;
    for (let index = 3; index < data.length; index += 4) if (data[index] < 128) return true;
    return false;
  };
  const slim = clear(50, 16, 2, 4) || clear(54, 20, 2, 12) || clear(42, 48, 2, 4) || clear(46, 52, 2, 12);
  return slim ? "slim" : "default";
}

/** A soft round shadow to sit under the feet. */function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0.85)");
  gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.4)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** A three.js render of the player model. Returns null when WebGL is not available. */
export function player3d(options: Options): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.className = "model-canvas model-canvas-3d";
  canvas.tabIndex = 0;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: true });
    if (!renderer.getContext()) return null;
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x1c2836, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.46;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  // A dark blue-grey behind the figure, not pure black: his rail is lit, not void.
  scene.background = new THREE.Color("#1c2836");
  canvas.style.background = "#1c2836";
  // A backdrop plane, not a clear colour: ACES tone mapping would darken the clear colour,
  // and his panel is a mid blue-grey.
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshBasicMaterial({ color: 0x262d36, toneMapped: false, depthWrite: false }),
  );
  backdrop.position.set(0, 24, -70);
  scene.add(backdrop);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  // His reference looks down on the plate a little more than straight on, so the top of
  // the platform and the crown both read.
  camera.position.set(8, 33, 73);
  camera.lookAt(0, 14, 0);

  // Dark and contrasty: a low ambient so the neon carries the figure, one key, one rim.
  scene.add(new THREE.AmbientLight(0x4a5c84, 2.5));
  const fill = new THREE.DirectionalLight(0xdce8ff, 1.35);
  fill.position.set(-24, 18, 30);
  scene.add(fill);
  const key = new THREE.DirectionalLight(0xfff2e2, 3.5);
  key.position.set(-20, 38, 30);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 2.4);
  rim.position.set(-18, 26, -26);
  scene.add(rim);
  // Every light came from the left, so the right arm's outer face rendered almost black
  // and read as a gap between the arm and the torso. This fills that side, but softly:
  // lit hard, the arm's outer face glows and the arm reads as a slab stuck on the body
  // instead of a limb against it.
  const side = new THREE.DirectionalLight(0xd6ecff, 0.55);
  side.position.set(26, 18, 26);
  scene.add(side);

  const figure = new THREE.Group();
  scene.add(figure);

  const player = new PlayerObject();
  // The wardrobe figure is the slim build: three-pixel arms tucked against the torso,
  // which is the silhouette in his mockup. A real skin keeps whatever model its own
  // texture declares, so we never show someone a body they do not have.
  player.skin.modelType = "slim";
  // No cape mesh unless a cape is equipped: its blank texture showed as a pale
  // sliver at the shoulder.
  player.cape.visible = false;
  // The skin's outer layer draws a second box round every limb. On the rail that box's
  // inner face read as a pale gap between the arm and the torso, so the figure wears the
  // base layer only and stays one solid body at this size.
  // Setting the skin's texture rebuilds every body part, so this has to run again
  // after the texture loads, not only once at construction.
  const flatSkin = () => {
    // The cape is part of the same object graph and comes back with it, so it is hidden
    // here too: a blank cape texture is what showed as the pale sliver at the shoulder.
    player.cape.visible = false;
    const skin = player.skin as unknown as Record<string, { outerLayer?: { visible: boolean } }>;
    for (const part of ["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"]) {
      const limb = skin[part];
      if (limb?.outerLayer) limb.outerLayer.visible = false;
    }
  };
  flatSkin();
  player.position.y = 16;
  // His figure stands a head shorter against the plate than ours did: the platform is
  // the same size, so the figure comes down to it rather than the plate growing.
  figure.scale.setScalar(0.9);
  // skinview3d carries its own copy of three's types, so the object graphs are cast at the seam.
  figure.add(player as unknown as any);

  if (options.worn.some((item) => item.art === "crown")) player.skin.head.add(crown() as unknown as any);
  if (options.worn.some((item) => item.art === "wings")) {
    player.skin.body.add(wings() as unknown as any);
  }

  const stage = new THREE.Group();
  stage.add(platform());

  // A soft cone of light standing on the plate behind the figure, the way his has one.
  const shaftCanvas = document.createElement("canvas");
  shaftCanvas.width = 64;
  shaftCanvas.height = 128;
  const shaftCtx = shaftCanvas.getContext("2d")!;
  const shaftPaint = shaftCtx.createLinearGradient(0, 128, 0, 0);
  shaftPaint.addColorStop(0, "rgba(150, 232, 255, 0.30)");
  shaftPaint.addColorStop(0.35, "rgba(150, 232, 255, 0.13)");
  shaftPaint.addColorStop(1, "rgba(140, 226, 255, 0)");
  shaftCtx.fillStyle = shaftPaint;
  shaftCtx.fillRect(0, 0, 64, 128);
  const shaftSide = shaftCtx.createLinearGradient(0, 0, 64, 0);
  shaftSide.addColorStop(0, "rgba(0,0,0,0)");
  shaftSide.addColorStop(0.3, "rgba(0,0,0,1)");
  shaftSide.addColorStop(0.7, "rgba(0,0,0,1)");
  shaftSide.addColorStop(1, "rgba(0,0,0,0)");
  shaftCtx.globalCompositeOperation = "destination-in";
  shaftCtx.fillStyle = shaftSide;
  shaftCtx.fillRect(0, 0, 64, 128);

  const shaftHalfBottom = 12.6;
  const shaftHalfTop = 4.4;
  const shaftHeight = 34;
  const shaftGeo = new THREE.BufferGeometry();
  shaftGeo.setAttribute("position", new THREE.Float32BufferAttribute([
    -shaftHalfBottom, 0, 0,
    shaftHalfBottom, 0, 0,
    shaftHalfTop, shaftHeight, 0,
    -shaftHalfTop, shaftHeight, 0,
  ], 3));
  shaftGeo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  shaftGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const shaft = new THREE.Mesh(
    shaftGeo,
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shaftCanvas),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
  );
  shaft.position.set(0, -0.4, -12.5);
  scene.add(shaft);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.06;
  stage.add(shadow);
  scene.add(stage);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.3, 0.92);
  composer.addPass(bloom);

  // His figure stands at a three-quarter turn. It sways gently around that pose instead
  // of spinning: a full turn spends half its time hiding one arm behind the torso, which
  // is what made the body read wide.
  const POSE_YAW = -0.2;
  const SWAY = 0.08;
  let baseYaw = POSE_YAW;
  let phase = 0;
  let yaw = POSE_YAW;
  let dragging = false;
  let lastX = 0;

  const resize = () => {
    const width = canvas.clientWidth || 186;
    const height = canvas.clientHeight || 262;
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  const draw = () => {
    flatSkin();
    figure.rotation.y = yaw;
    composer.render();
  };

  const observer = new ResizeObserver(() => {
    resize();
    draw();
  });
  observer.observe(canvas);

  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The figure stops costing anything the moment it leaves the screen: a WebGL context
  // that is never released is what makes a launcher feel heavy and, after a dozen
  // screens, fall over. Its buffers, its materials and the context itself are given back
  // when the canvas is gone, and nothing is drawn while the canvas is scrolled out of
  // view or the window is hidden.
  let visible = true;
  let disposed = false;
  const disposeScene = () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    seen.disconnect();
    scene.traverse((object) => {
      const mesh = object as unknown as {
        geometry?: { dispose: () => void };
        material?: { dispose: () => void } | { dispose: () => void }[];
      };
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material?.dispose();
    });
    composer.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  const seen = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
  });
  seen.observe(canvas);

  let lastDraw = 0;
  const frame = (now: number) => {
    if (!canvas.isConnected) {
      disposeScene();
      return;
    }
    // Thirty frames a second is the sway's own pace; sixty was paying for nothing.
    if (document.hidden || !visible || now - lastDraw < 33) {
      requestAnimationFrame(frame);
      return;
    }
    lastDraw = now;
    if (!dragging && !reduceMotion()) {
      phase += 0.008;
      yaw = baseYaw + Math.sin(phase) * SWAY;
    }
    draw();
    requestAnimationFrame(frame);
  };

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    lastX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    baseYaw += (event.clientX - lastX) * 0.012;
    yaw = baseYaw;
    lastX = event.clientX;
  });
  const release = () => {
    dragging = false;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 0.3 : 0.12;
    if (event.key === "ArrowLeft") baseYaw -= step;
    else if (event.key === "ArrowRight") baseYaw += step;
    else return;
    yaw = baseYaw;
    event.preventDefault();
  });

  const image = new Image();
  image.onload = () => {
    // A real skin carries its own build: slim skins leave two small areas of the arm
    // strip empty, which the classic layout always fills. Read that, so the figure we
    // show is the body the player actually has.
    if (options.skin) player.skin.modelType = skinBuild(image);
    const texture = new THREE.Texture(image);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    (player.skin as unknown as { map: any }).map = texture;
    flatSkin();
    resize();
    draw();
    if (!reduceMotion()) requestAnimationFrame(frame);
  };
  image.src = options.skin ?? defaultSkinTexture();

  return canvas;
}
