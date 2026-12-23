// AClient interaction layer.
//
// One shared system every control draws from, so a new screen cannot ship without
// it: hover state, hover sound, press sound, smooth transition, focus ring and a
// keyboard equivalent. If a control is not wired through here, it is not a control.
//
// The sounds are synthesised in the browser with WebAudio rather than shipped as
// audio files: no assets, no licence question, and each control kind gets its own
// voice (a soft tick for a nav item, a deeper thunk for a primary action, a light
// click for a card).

import { pressBurst, launchBurst } from "./vfx";

export type ControlKind = "nav" | "primary" | "secondary" | "card" | "chip" | "toggle";

type Voice = { freq: number; type: OscillatorType; gain: number; decay: number; sweep?: number };

const VOICES: Record<ControlKind, { hover: Voice; press: Voice }> = {
  nav: {
    hover: { freq: 880, type: "sine", gain: 0.045, decay: 0.05 },
    press: { freq: 620, type: "triangle", gain: 0.07, decay: 0.09, sweep: 180 },
  },
  primary: {
    hover: { freq: 520, type: "sine", gain: 0.05, decay: 0.06 },
    press: { freq: 300, type: "triangle", gain: 0.1, decay: 0.16, sweep: -120 },
  },
  secondary: {
    hover: { freq: 700, type: "sine", gain: 0.04, decay: 0.05 },
    press: { freq: 480, type: "triangle", gain: 0.07, decay: 0.1, sweep: -80 },
  },
  card: {
    hover: { freq: 1040, type: "sine", gain: 0.03, decay: 0.04 },
    press: { freq: 760, type: "sine", gain: 0.06, decay: 0.08, sweep: -200 },
  },
  chip: {
    hover: { freq: 1180, type: "sine", gain: 0.025, decay: 0.035 },
    press: { freq: 900, type: "sine", gain: 0.05, decay: 0.07 },
  },
  toggle: {
    hover: { freq: 960, type: "sine", gain: 0.03, decay: 0.04 },
    press: { freq: 1320, type: "square", gain: 0.05, decay: 0.06, sweep: 220 },
  },
};

let context: AudioContext | null = null;
let muted = false;

function audio(): AudioContext | null {
  if (muted) return null;
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

export function setMuted(value: boolean) {
  muted = value;
}

export function isMuted() {
  return muted;
}

function play(voice: Voice) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = voice.type;
  osc.frequency.setValueAtTime(voice.freq, now);
  if (voice.sweep) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(60, voice.freq + voice.sweep), now + voice.decay);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(voice.gain, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + voice.decay);

  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + voice.decay + 0.02);
}

export type InteractionOptions = {
  kind?: ControlKind;
  label?: string;
  onActivate?: () => void;
  disabled?: boolean;
};

/**
 * Wire one control into the shared interaction layer.
 *
 * - hover: `is-hover` class plus the kind's hover sound
 * - press: `is-pressed` class plus the press sound, released on pointerup/blur
 * - focus: `is-focused` class (the ring lives in CSS) and the hover sound
 * - keyboard: Enter and Space activate, focus is visible and follows the same path
 */
export function interactive<T extends HTMLElement>(node: T, options: InteractionOptions = {}): T {
  const kind = options.kind ?? "secondary";
  const voice = VOICES[kind];

  node.classList.add("interactive", `interactive-${kind}`);
  if (options.label) node.setAttribute("aria-label", options.label);
  if (options.onActivate) {
    node.setAttribute("role", node.tagName === "BUTTON" ? "button" : "button");
    if (!node.hasAttribute("tabindex")) node.tabIndex = 0;
  }

  node.addEventListener("pointerenter", () => {
    if (options.disabled) return;
    node.classList.add("is-hover");
    play(voice.hover);
  });
  node.addEventListener("pointerleave", () => {
    node.classList.remove("is-hover", "is-pressed");
  });

  node.addEventListener("pointerdown", (event) => {
    if (options.disabled) return;
    node.classList.add("is-pressed");
    play(voice.press);
    // The effect layer answers the same gesture: a small burst under the pointer,
    // a wider one for a primary action.
    const point = event as PointerEvent;
    if (kind === "primary") launchBurst(point.clientX, point.clientY);
    else pressBurst(point.clientX, point.clientY, kind === "nav" ? 186 : 268);
  });
  node.addEventListener("pointerup", () => node.classList.remove("is-pressed"));

  node.addEventListener("focus", () => {
    if (options.disabled) return;
    node.classList.add("is-focused");
    play(voice.hover);
  });
  node.addEventListener("blur", () => node.classList.remove("is-focused", "is-pressed"));

  const activate = () => {
    if (options.disabled || !options.onActivate) return;
    play(voice.press);
    options.onActivate();
  };

  node.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      node.classList.add("is-pressed");
      activate();
    }
    if (event.key === "Escape") node.blur();
  });
  node.addEventListener("keyup", () => node.classList.remove("is-pressed"));

  if (options.onActivate && node.tagName !== "BUTTON") {
    node.addEventListener("click", activate);
  } else if (options.onActivate) {
    node.addEventListener("click", activate);
  }

  return node;
}

/** Arrow-key movement inside a group of controls, so lists behave like menus. */
export function rovingGroup(container: HTMLElement, selector = ".interactive") {
  container.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" &&
        event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const items = Array.from(container.querySelectorAll<HTMLElement>(selector))
      .filter((node) => node.tabIndex >= 0);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (current === -1) return;
    const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
    const next = (current + (forward ? 1 : -1) + items.length) % items.length;
    items[next].focus();
    event.preventDefault();
  });
}
