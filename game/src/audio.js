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

// v4 推进轰鸣：一条常驻的锯齿波 + 低通，音量和音高跟推进强度走。
// 点火时渐起、松键时渐落，比每帧零星的 hum 更像引擎。
let roarOsc = null;
let roarGain = null;
let roarFilter = null;

export function updateThrustRoar(level) {
  const ctx = ensureAudioContext();
  if (!ctx || !masterGain) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    if (!roarOsc) {
      roarOsc = ctx.createOscillator();
      roarOsc.type = 'sawtooth';
      roarOsc.frequency.value = 55;
      roarFilter = ctx.createBiquadFilter();
      roarFilter.type = 'lowpass';
      roarFilter.frequency.value = 320;
      roarGain = ctx.createGain();
      roarGain.gain.value = 0;
      roarOsc.connect(roarFilter);
      roarFilter.connect(roarGain);
      roarGain.connect(masterGain);
      roarOsc.start();
    }
    const t = ctx.currentTime;
    // C 线：轰鸣带一点呼吸感——音量每秒起伏约两次、音高轻颤，满推
    // 时听得出引擎在喘，而不是一条平直的锯齿波。
    const wob = Math.sin(t * 11) * 0.06;
    roarGain.gain.setTargetAtTime(level * 0.11 * (1 + wob), t, 0.08);
    roarOsc.frequency.setTargetAtTime(55 + level * 60 + Math.sin(t * 7) * 4 * level, t, 0.1);
    roarFilter.frequency.setTargetAtTime(280 + level * 500, t, 0.1);
  } catch (err) {
    // Sound is garnish; a failure must never break the game.
  }
}

// C 线：海盗逼近——两声不协和低鸣（185/196 Hz 方波），比风暴警笛更凶。
export function playPirateAlarm() {
  playTone(185, 0.22, 'square', 0.22, 140);
  window.setTimeout(() => playTone(196, 0.22, 'square', 0.22, 140), 260);
}

// C 线：求救信号——三声上行清脆短哨，像远处有人在敲门。
export function playDistressBeep() {
  [880, 1108, 1318].forEach((freq, i) => {
    window.setTimeout(() => playTone(freq, 0.12, 'sine', 0.32), i * 150);
  });
}

// C 线：辐射带进入——盖革计数器式的六声短促咔哒，提醒船体在掉。
export function playRadiationWarn() {
  for (let i = 0; i < 6; i++) {
    window.setTimeout(() => playTone(1900, 0.03, 'square', 0.14), i * 70);
  }
}

// 撞击闷响：低频正弦 160→50 Hz 滑落，力度越大越响。
export function playHitThud(strength) {
  playTone(160, 0.2, 'sine', 0.22 + 0.3 * (strength || 0.5), 50);
  playTone(70, 0.16, 'triangle', 0.25, 45);
}

// 扫描成功：两声清亮的上行正弦，短促不吵。
export function playScanSuccess() {
  playTone(880, 0.14, 'sine', 0.4, 1174);
  window.setTimeout(() => playTone(1174, 0.22, 'sine', 0.4, 1568), 90);
}

// 采集入舱：叮—咚两声，低八度收尾。
export function playCollectDing() {
  playTone(1318, 0.1, 'triangle', 0.35);
  window.setTimeout(() => playTone(987, 0.18, 'triangle', 0.35), 80);
}

// 合同完成：四音上行小琶音，庆祝但不刺耳。
export function playContractFanfare() {
  const notes = [523, 659, 784, 1046];
  notes.forEach((freq, i) => {
    window.setTimeout(() => playTone(freq, i === 3 ? 0.4 : 0.16, 'triangle', 0.42), i * 110);
  });
}

// 风暴警告：两声低鸣警笛（440↔330 方波，音量压低），只响一次。
export function playStormSiren() {
  playTone(440, 0.22, 'square', 0.16, 330);
  window.setTimeout(() => playTone(440, 0.22, 'square', 0.16, 330), 300);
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
