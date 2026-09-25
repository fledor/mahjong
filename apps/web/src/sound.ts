// Sound effects — see public/sounds/NOTICE.md for exact source/license per file.
const DISCARD_SRC = "/sounds/discard.m4a";
const CLICK_SRC = "/sounds/click.m4a";
const DISCARD_VOLUME = 0.29;
const CLICK_VOLUME = 0.08;

const ctx = typeof AudioContext !== "undefined" ? new AudioContext() : null;

function loadBuffer(src: string): Promise<AudioBuffer | null> {
  if (!ctx) return Promise.resolve(null);
  return fetch(src)
    .then((res) => res.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data))
    .catch((err) => {
      console.warn(`[sound] failed to load ${src}`, err);
      return null;
    });
}

const discardBuffer = loadBuffer(DISCARD_SRC);
const clickBuffer = loadBuffer(CLICK_SRC);

const MUTE_STORAGE_KEY = "mahjong-muted";
let muted = false;
try {
  muted = localStorage.getItem(MUTE_STORAGE_KEY) === "1";
} catch {
  // Storage can be unavailable (private browsing, disabled) — default to unmuted.
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, value ? "1" : "0");
  } catch {
    // Best-effort persistence only — muting still works for the rest of this session.
  }
}

function play(bufferPromise: Promise<AudioBuffer | null>, volume: number): void {
  if (!ctx || muted) return;
  ctx.resume().catch(() => {});
  bufferPromise
    .then((buffer) => {
      if (!buffer || muted) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      source.connect(gain).connect(ctx.destination);
      source.start();
    })
    .catch(() => {});
}

export function playDiscardSound(): void {
  play(discardBuffer, DISCARD_VOLUME);
}

export function playClickSound(): void {
  play(clickBuffer, CLICK_VOLUME);
}
