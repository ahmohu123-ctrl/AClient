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
  });

/** A flat hexagonal band, laid on the platform's top face, that reads as one bright line. */
function hexRing(radius: number, thickness: number, material: THREE.Material) {
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  for (let index = 0; index < 6; index += 1) {
    const outer = (index / 6) * Math.PI * 2 + Math.PI / 6;
    const inner = outer;
    const ox = Math.sin(outer) * radius;
    const oz = Math.cos(outer) * radius;
    const ix = Math.sin(inner) * (radius - thickness);
    const iz = Math.cos(inner) * (radius - thickness);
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

/** The platform: a lit hexagon plate, a cyan ring inside it, a purple ring at its edge. */
function platform() {
  const group = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(17, 17, 1.1, 6),
    new THREE.MeshStandardMaterial({ color: "#161d33", roughness: 0.45, metalness: 0.4 }),
  );
  plate.position.y = -0.55;
  plate.rotation.y = Math.PI / 6;
  group.add(plate);

  const lip = new THREE.Mesh(
    new THREE.CylinderGeometry(17.4, 17.4, 0.35, 6),
    new THREE.MeshStandardMaterial({ color: "#0d1224", roughness: 0.5, metalness: 0.4 }),
  );
  lip.position.y = -0.9;
  lip.rotation.y = Math.PI / 6;
  group.add(lip);

  const cyan = hexRing(14.2, 0.9, neon("#3ff0ff", 1.8));
  cyan.position.y = 0.02;
  group.add(cyan);

  const purple = hexRing(16.6, 0.9, neon("#8a5cff", 1.2));
  purple.position.y = 0.02;
  group.add(purple);
  return group;
}

/** The crown: a band low on the hair, with chunky pixel points above it. */
function crown() {
  const group = new THREE.Group();
  const band = neon("#3a2380", 0.25);
  const glow = neon("#9df6ff", 1.6);
  const purple = neon("#8a5cff", 1.2);
  const segments = 14;
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    const piece = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 0.5), band);
    piece.position.set(Math.sin(angle) * 4.4, 8.5, Math.cos(angle) * 4.4);
    piece.rotation.y = angle;
    group.add(piece);
  }
  const points = 9;
  for (let index = 0; index < points; index += 1) {
    const angle = (index / points) * Math.PI * 2;
    const height = 1.1 + (index % 2) * 0.6;
    const spike = new THREE.Mesh(new THREE.BoxGeometry(1.1, height, 0.9), index % 2 === 0 ? glow : purple);
    spike.position.set(Math.sin(angle) * 4.2, 9.25 + height / 2, Math.cos(angle) * 4.2);
    spike.rotation.y = angle;
    group.add(spike);
  }
  return group;
}

/** The wings: a membrane per side, dark spines over it, curled magenta tips. */
function wings() {
  const group = new THREE.Group();
  const membrane = new THREE.MeshStandardMaterial({
    color: "#3f52b8",
    emissive: new THREE.Color("#2f7fe0"),
    emissiveIntensity: 0.85,
    roughness: 0.6,
    metalness: 0.1,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.94,
  });
  const bone = new THREE.MeshStandardMaterial({ color: "#160f2c", roughness: 0.7 });
  const vein = neon("#9df6ff", 1.4);
  const tipGlow = neon("#d36bff", 1.8);

  for (const side of [-1, 1] as const) {
    const shoulder = new THREE.Vector2(side * 3.4, 2.6);
    const wrist = new THREE.Vector2(side * 8.6, 7.4);
    const tips = [
      new THREE.Vector2(side * 12.4, 12.6),
      new THREE.Vector2(side * 15.2, 9.2),
      new THREE.Vector2(side * 15.4, 4.0),
      new THREE.Vector2(side * 12.6, -0.6),
    ];
    for (let index = 0; index < tips.length - 1; index += 1) {
      const a = tips[index];
      const b = tips[index + 1];
      const bulge = new THREE.Vector2((a.x + b.x) / 2 + side * 0.5, (a.y + b.y) / 2 - 0.7);
      const shape = new THREE.Shape();
      shape.moveTo(wrist.x, wrist.y);
      shape.lineTo(a.x, a.y);
      shape.quadraticCurveTo(bulge.x, bulge.y, b.x, b.y);
      shape.lineTo(wrist.x, wrist.y);
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false }), membrane);
      mesh.position.z = -3.4;
      group.add(mesh);
    }
    const bar = (from: THREE.Vector2, to: THREE.Vector2, width: number, material: THREE.Material, z: number) => {
      const length = from.distanceTo(to);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, length, 0.32), material);
      mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, z);
      mesh.rotation.z = -Math.atan2(to.x - from.x, to.y - from.y);
      group.add(mesh);
    };
    bar(shoulder, wrist, 0.85, bone, -3.15);
    bar(shoulder, wrist, 0.28, vein, -3.0);
    for (const tip of tips) {
      bar(wrist, tip, 0.5, bone, -3.1);
      bar(wrist, tip, 0.15, vein, -2.95);
      const curl = new THREE.Vector2(tip.x + side * 0.55, tip.y - 0.5);
      bar(tip, curl, 0.4, tipGlow, -3.0);
    }
  }
  return group;
}

/** A soft round shadow to sit under the feet. */
function shadowTexture() {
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
  canvas.className = "model-canvas";
  canvas.tabIndex = 0;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    if (!renderer.getContext()) return null;
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  camera.position.set(21, 34, 92);
  camera.lookAt(0, 12, 0);

  // Dark and contrasty: a low ambient so the neon carries the figure, one key, one rim.
  scene.add(new THREE.AmbientLight(0x3c4c72, 1.8));
  const fill = new THREE.DirectionalLight(0xdce8ff, 0.9);
  fill.position.set(-24, 18, 30);
  scene.add(fill);
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(16, 40, 34);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 2.0);
  rim.position.set(-18, 26, -26);
  scene.add(rim);

  const figure = new THREE.Group();
  scene.add(figure);

  const player = new PlayerObject();
  player.skin.modelType = "default";
  player.position.y = 18;
  figure.add(player);

  if (options.worn.some((item) => item.art === "crown")) player.skin.head.add(crown());
  if (options.worn.some((item) => item.art === "wings")) player.skin.body.add(wings());

  const stage = new THREE.Group();
  stage.add(platform());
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

  let yaw = -0.34;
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
    figure.rotation.y = yaw;
    composer.render();
  };

  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const frame = () => {
    if (!canvas.isConnected) return;
    if (!dragging && !reduceMotion()) yaw += 0.005;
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
    yaw += (event.clientX - lastX) * 0.012;
    lastX = event.clientX;
  });
  const release = () => {
    dragging = false;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 0.3 : 0.12;
    if (event.key === "ArrowLeft") yaw -= step;
    else if (event.key === "ArrowRight") yaw += step;
    else return;
    event.preventDefault();
  });

  const image = new Image();
  image.onload = () => {
    const texture = new THREE.Texture(image);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    player.skin.map = texture;
    resize();
    draw();
    if (!reduceMotion()) requestAnimationFrame(frame);
  };
  image.src = options.skin ?? defaultSkinTexture();

  return canvas;
}
