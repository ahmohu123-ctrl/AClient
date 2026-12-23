import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { defaultSkinTexture } from "./skin3d";

export type Worn = { art: string };

type Options = { skin: string | null; worn: Worn[] };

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

const SKIN_REGIONS = {
  head: regions(0, 0, 8, 8, 8),
  body: regions(16, 16, 8, 12, 4),
  rightArm: regions(40, 16, 4, 12, 4),
  leftArm: regions(32, 48, 4, 12, 4),
  rightLeg: regions(0, 16, 4, 12, 4),
  leftLeg: regions(16, 48, 4, 12, 4),
};

const OUTER_REGIONS = {
  head: regions(32, 0, 8, 8, 8),
  body: regions(16, 32, 8, 12, 4),
  rightArm: regions(40, 32, 4, 12, 4),
  leftArm: regions(48, 48, 4, 12, 4),
  rightLeg: regions(0, 32, 4, 12, 4),
  leftLeg: regions(0, 48, 4, 12, 4),
};

/** One flat face of a box, textured with a region of the skin, placed by hand. */
function face(
  width: number,
  height: number,
  region: [number, number, number, number],
  position: [number, number, number],
  rotation: [number, number, number],
  material: THREE.Material,
) {
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  const [u0, v0, w, h] = region;
  // flipY is off, so v runs down from the top of the texture, the way the layout does.
  const left = u0 / 64;
  const right = (u0 + w) / 64;
  const top = v0 / 64;
  const bottom = (v0 + h) / 64;
  uv.setXY(0, left, top);
  uv.setXY(1, right, top);
  uv.setXY(2, left, bottom);
  uv.setXY(3, right, bottom);
  uv.needsUpdate = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  return mesh;
}

/** The six faces of a player part, each textured with its own part of the skin. */
function box(
  size: [number, number, number],
  pos: [number, number, number],
  faces: Record<string, [number, number, number, number]>,
  material: THREE.Material,
) {
  const [w, h, d] = size;
  const [x, y, z] = pos;
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const half = [w / 2, h / 2, d / 2];
  group.add(face(w, h, faces.front, [0, 0, half[2]], [0, 0, 0], material));
  group.add(face(w, h, faces.back, [0, 0, -half[2]], [0, Math.PI, 0], material));
  group.add(face(d, h, faces.right, [half[0], 0, 0], [0, Math.PI / 2, 0], material));
  group.add(face(d, h, faces.left, [-half[0], 0, 0], [0, -Math.PI / 2, 0], material));
  group.add(face(w, d, faces.top, [0, half[1], 0], [-Math.PI / 2, 0, 0], material));
  group.add(face(w, d, faces.bottom, [0, -half[1], 0], [Math.PI / 2, 0, 0], material));
  return group;
}

/** A soft round shadow to sit under the feet. */
function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0.75)");
  gradient.addColorStop(0.6, "rgba(0, 0, 0, 0.35)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}

function neon(colour: string, intensity = 1.4) {
  return new THREE.MeshStandardMaterial({
    color: colour,
    emissive: new THREE.Color(colour),
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.1,
  });
}

/** The crown: a ring of boxes on the outer head layer, with chunky points. */
function crown() {
  const group = new THREE.Group();
  const band = neon("#4b2fa8", 0.12);
  const glow = neon("#8ffcff", 0.42);
  const purple = neon("#7c5cf0", 0.3);
  const segments = 12;
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    const radius = 4.25;
    const piece = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.9, 0.55), band);
    piece.position.set(Math.sin(angle) * radius, 32.6, Math.cos(angle) * radius);
    piece.rotation.y = angle;
    group.add(piece);
  }
  // The bright rim, then the points: cyan and purple alternating, as his circlet does.
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    const radius = 4.3;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.4, 0.6), glow);
    rim.position.set(Math.sin(angle) * radius, 33.6, Math.cos(angle) * radius);
    rim.rotation.y = angle;
    group.add(rim);
  }
  const points = 8;
  for (let index = 0; index < points; index += 1) {
    const angle = (index / points) * Math.PI * 2 + Math.PI / points;
    const radius = 3.9;
    const height = 1.2 + (index % 2) * 0.4;
    const spike = new THREE.Mesh(new THREE.BoxGeometry(1.25, height, 1.25), index % 2 === 0 ? glow : purple);
    spike.position.set(Math.sin(angle) * radius, 33.8 + height / 2, Math.cos(angle) * radius);
    spike.rotation.y = angle;
    group.add(spike);
  }
  return group;
}

/** The wings: a membrane mesh per side with bone bars over it, tips glowing magenta. */
function wings() {
  const group = new THREE.Group();
  const membrane = new THREE.MeshStandardMaterial({
    color: "#4a5cc0",
    emissive: new THREE.Color("#2a6fd0"),
    emissiveIntensity: 0.9,
    roughness: 0.6,
    metalness: 0.1,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const bone = new THREE.MeshStandardMaterial({ color: "#1b1338", roughness: 0.7 });
  const vein = neon("#8ffcff", 1.5);
  const tipGlow = neon("#d36bff", 1.6);

  for (const side of [-1, 1] as const) {
    const shoulder = new THREE.Vector2(side * 1.9, 26.2);
    const wrist = new THREE.Vector2(side * 6.2, 30.0);
    const tips = [
      new THREE.Vector2(side * 10.4, 34.4),
      new THREE.Vector2(side * 13.4, 31.4),
      new THREE.Vector2(side * 13.6, 26.6),
      new THREE.Vector2(side * 11.2, 22.4),
    ];
    // The membrane, one rounded lobe between each pair of fingers.
    for (let index = 0; index < tips.length - 1; index += 1) {
      const a = tips[index];
      const b = tips[index + 1];
      const bulge = new THREE.Vector2(
        (a.x + b.x) / 2 + side * 0.55,
        (a.y + b.y) / 2 - 0.6,
      );
      const shape = new THREE.Shape();
      shape.moveTo(wrist.x, wrist.y);
      shape.lineTo(a.x, a.y);
      shape.quadraticCurveTo(bulge.x, bulge.y, b.x, b.y);
      shape.lineTo(wrist.x, wrist.y);
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
      const mesh = new THREE.Mesh(geometry, membrane);
      mesh.position.z = -5.6;
      group.add(mesh);
    }
    // The arm, the bones and their veins, then the curled magenta tips.
    const bar = (from: THREE.Vector2, to: THREE.Vector2, width: number, material: THREE.Material, z: number) => {
      const length = from.distanceTo(to);
      const geometry = new THREE.BoxGeometry(width, length, 0.35);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, z);
      mesh.rotation.z = -Math.atan2(to.x - from.x, to.y - from.y);
      group.add(mesh);
      return mesh;
    };
    bar(shoulder, wrist, 0.9, bone, -5.3);
    bar(shoulder, wrist, 0.3, vein, -5.15);
    for (const tip of tips) {
      bar(wrist, tip, 0.55, bone, -5.25);
      bar(wrist, tip, 0.16, vein, -5.1);
      const curl = new THREE.Vector2(tip.x + side * 0.6, tip.y - 0.55);
      bar(tip, curl, 0.42, tipGlow, -5.15);
    }
  }
  return group;
}

/** The platform: a hexagon plate with a cyan ring inside and a purple one outside. */
function platform() {
  const group = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(17, 17, 0.9, 6),
    new THREE.MeshStandardMaterial({ color: "#141a2e", roughness: 0.55, metalness: 0.35 }),
  );
  plate.position.y = -0.45;
  plate.rotation.y = Math.PI / 6;
  group.add(plate);

  const ring = (radius: number, colour: string, intensity: number) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.35, 6, 1, true),
      neon(colour, intensity),
    );
    mesh.position.y = 0.05;
    mesh.rotation.y = Math.PI / 6;
    group.add(mesh);
  };
  ring(16.4, "#57f7f9", 1.5);
  ring(17.2, "#8a5cff", 1.2);
  return group;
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
    // No WebGL on this machine: the caller falls back to the 2D figure.
    return null;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  // Slightly above eye level and off to one side, so the depth reads at rest.
  camera.position.set(20, 36, 74);
  camera.lookAt(0, 15, 0);

  // Broad, soft fill so no face of the model ever goes black: his render is lit evenly
  // with the neon doing the accent work.
  scene.add(new THREE.AmbientLight(0xa8bcd8, 2.6));
  const fill = new THREE.DirectionalLight(0xdce8ff, 1.5);
  fill.position.set(-16, 20, 30);
  scene.add(fill);
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(14, 34, 26);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 1.6);
  rim.position.set(-10, 26, -22);
  scene.add(rim);
  const under = new THREE.PointLight(0x57f7f9, 40, 60);
  under.position.set(0, 1, 0);
  scene.add(under);

  const figure = new THREE.Group();
  scene.add(figure);

  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const skinMaterial = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0 });
  // The outer layer is a cut-out: where its texture is transparent, the skin shows.
  const outerMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.85,
    metalness: 0,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });

  const addBoxes = (inflate: number, faces: typeof SKIN_REGIONS, material: THREE.Material) => {
    const parts: [keyof typeof SKIN_REGIONS, [number, number, number], [number, number, number]][] = [
      ["head", [8, 8, 8], [0, 28, 0]],
      ["body", [8, 12, 4], [0, 18, 0]],
      ["rightArm", [4, 12, 4], [-6, 18, 0]],
      ["leftArm", [4, 12, 4], [6, 18, 0]],
      ["rightLeg", [4, 12, 4], [-2, 6, 0]],
      ["leftLeg", [4, 12, 4], [2, 6, 0]],
    ];
    for (const [key, size, pos] of parts) {
      figure.add(box(
        [size[0] + inflate, size[1] + inflate, size[2] + inflate],
        pos,
        faces[key],
        material,
      ));
    }
  };
  addBoxes(0, SKIN_REGIONS, skinMaterial);
  addBoxes(0.5, OUTER_REGIONS, outerMaterial);

  for (const item of options.worn) {
    if (item.art === "crown") figure.add(crown());
    else if (item.art === "wings") figure.add(wings());
  }

  const stage = new THREE.Group();
  stage.add(platform());
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 26),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.08;
  stage.add(shadow);
  scene.add(stage);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.38, 0.4, 0.86);
  composer.addPass(bloom);

  let yaw = -0.35;
  let dragging = false;
  let lastX = 0;
  let frameHandle = 0;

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
    if (!dragging && !reduceMotion()) yaw += 0.006;
    draw();
    frameHandle = requestAnimationFrame(frame);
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
    texture.image = image;
    texture.needsUpdate = true;
    resize();
    draw();
  };
  image.src = options.skin ?? defaultSkinTexture();

  resize();
  draw();
  requestAnimationFrame(frame);

  const observer = new ResizeObserver(() => {
    resize();
    draw();
  });
  observer.observe(canvas);
  canvas.addEventListener("DOMNodeRemoved", () => cancelAnimationFrame(frameHandle));

  return canvas;
}
