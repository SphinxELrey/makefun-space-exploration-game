// audio.js — all sound is synthesized with WebAudio oscillators. No audio files.
// The context starts on the first user gesture, so the game stays silent in
// screenshots and headless runs.

let audioCtx = null;
let masterGain = null;

export function ensureAudioContext() {
  if (audioCtx) return audioCtx;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.16;
    masterGain.connect(audioCtx.destination);
  } catch (err) {
    audioCtx = null;
  }
  return audioCtx;
}

function playTone(freq, duration, type, volume, slideTo) {
  const ctx = ensureAudioContext();
  if (!ctx || !masterGain) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  } catch (err) {
    // Sound is garnish; a failure must never break the game.
  }
}

export function playScanPing() {
  playTone(880, 0.35, 'sine', 0.5, 1320);
}

export function playDiscoveryChime() {
  playTone(523, 0.18, 'triangle', 0.5);
  window.setTimeout(() => playTone(659, 0.18, 'triangle', 0.5), 110);
  window.setTimeout(() => playTone(784, 0.34, 'triangle', 0.55), 220);
}

export function playCollectClink() {
  playTone(1046, 0.12, 'square', 0.25, 1568);
}

export function playThrustHum() {
  playTone(90, 0.12, 'sawtooth', 0.12, 70);
}

export function playAlarm() {
  playTone(220, 0.22, 'square', 0.3, 180);
  window.setTimeout(() => playTone(220, 0.22, 'square', 0.3, 180), 260);
}

export function playDockChime() {
  playTone(392, 0.2, 'sine', 0.45);
  window.setTimeout(() => playTone(587, 0.3, 'sine', 0.45), 150);
}

export function playClick() {
  playTone(660, 0.06, 'sine', 0.3);
}

export function setMuted(muted) {
  if (masterGain) masterGain.gain.value = muted ? 0 : 0.16;
}
