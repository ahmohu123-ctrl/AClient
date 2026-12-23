// AClient's effect layer.
//
// One shared layer every screen draws from, wired into the same system as the
// sounds: hover, press, screen change, launch and warnings get their feedback here,
// and nothing else does.
//
// Discipline, because the HUD and the menus have to stay cheap on a laptop:
// - one canvas for the whole app, created only when the first effect runs
// - particles are capped, live for a few hundred milliseconds, and the animation
//   loop stops as soon as the last one dies
// - effects are skipped entirely while a game is running, and when the system asks
//   for reduced motion
// - no blur filters or shadows on large surfaces; glow is a radial gradient

type Particle = {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; hue: number;
};

const MAX_PARTICLES = 90;
let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let frame = 0;
let suspended = false;

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function ensureCanvas() {
  if (canvas) return canvas;
  canvas = document.createElement("canvas");
  canvas.className = "vfx-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  context = canvas.getContext("2d");
  resize();
  window.addEventListener("resize", resize);
  return canvas;
}

function resize() {
  if (!canvas) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * ratio);
  canvas.height = Math.floor(window.innerHeight * ratio);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function tick() {
  if (!context || !canvas) return;
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);

  particles = particles.filter((particle) => particle.life > 0);
  for (const particle of particles) {
    particle.life -= 1;
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.vy += 0.06;
    particle.vx *= 0.985;

    const alpha = Math.max(0, particle.life / particle.maxLife);
    context.beginPath();
    context.arc(particle.x, particle.y, particle.size * alpha, 0, Math.PI * 2);
    context.fillStyle = `hsla(${particle.hue}, 95%, 68%, ${alpha * 0.85})`;
    context.fill();
  }

  if (particles.length) {
    frame = requestAnimationFrame(tick);
  } else {
    cancelAnimationFrame(frame);
    frame = 0;
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

function spawn(x: number, y: number, count: number, hue: number, spread = 2.4) {
  if (suspended || reducedMotion()) return;
  ensureCanvas();
  const room = MAX_PARTICLES - particles.length;
  const total = Math.max(0, Math.min(count, room));

  for (let index = 0; index < total; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * spread;
    const life = 16 + Math.random() * 14;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.6,
      life,
      maxLife: life,
      size: 1.2 + Math.random() * 2.2,
      hue: hue + Math.random() * 24 - 12,
    });
  }

  if (!frame) frame = requestAnimationFrame(tick);
}

/** A small burst where the pointer pressed. */
export function pressBurst(x: number, y: number, hue = 186) {
  spawn(x, y, 14, hue);
}

/** A wider, slower burst for a primary action like Play. */
export function launchBurst(x: number, y: number, hue = 268) {
  spawn(x, y, 34, hue, 3.4);
}

/** A ring pulse for a screen change: the canvas flashes a soft band, then clears. */
export function screenChange(direction: 1 | -1 = 1) {
  if (suspended || reducedMotion()) return;
  const overlay = document.createElement("div");
  overlay.className = "vfx-screen" + (direction > 0 ? " forward" : " back");
  document.body.appendChild(overlay);
  overlay.addEventListener("animationend", () => overlay.remove(), { once: true });
  window.setTimeout(() => overlay.remove(), 700);
}

/** Called when the game starts: no effects while it runs. */
export function suspendEffects(value: boolean) {
  suspended = value;
  if (value) {
    particles = [];
    context?.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

export function effectsSuspended() {
  return suspended;
}
