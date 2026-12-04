// main.js — boot and the main loop: input, update, render.
// This is the only file index.html loads; it wires every other module together.

import { WORLD, createInitialState, addLogEntry } from './state.js';
import { buildStarChart, findBodyById, distanceBetween } from './starmap.js';
import { applyThrustInput, updateShipPhysics, checkAsteroidCollisions, checkDocking, refuelAtOutpost, repairAtStation, endExpedition } from './ship.js';
import { startScan, updateScanAndCollect, tryBankAndReturn } from './scan.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import { loadAssets } from './assets.js';
import { setupShotScene, SHOT_TIME } from './shots.js';
import { ensureAudioContext, setMuted, playClick } from './audio.js';
import { logInfo } from './log.js';
import { updateEvents } from './events.js';
import { updateHazard } from './hazard.js';
import { offerContract, acceptContract } from './contracts.js';
import { buyUpgrade, UPGRADES } from './upgrades.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const state = createInitialState();
state.chart = buildStarChart(state.seed);
state.planetsTotal = state.chart.planets.length + 1;
offerContract(state);
logInfo(state, '测绘者号离开曙光站，远征开始');
logInfo(state, '按任意键查看操作说明，或直接起飞');

const keys = new Set();
let lastTime = 0;

function readShotParam() {
  const params = new URLSearchParams(window.location.search);
  const shot = Number.parseInt(params.get('shot') || '0', 10);
  return Number.isInteger(shot) && shot >= 1 && shot <= 4 ? shot : 0;
}

function updateCamera(dt) {
  const targetX = state.ship.x;
  const targetY = state.ship.y;
  const ease = 1 - Math.pow(0.001, dt);
  state.camera.x += (targetX - state.camera.x) * ease;
  state.camera.y += (targetY - state.camera.y) * ease;
}

function advanceDayClock(dt) {
  if (state.mode !== 'play' || state.paused) return;
  state.dayClock += dt;
  if (state.dayClock >= WORLD.daySeconds) {
    state.dayClock -= WORLD.daySeconds;
    state.day += 1;
    if (state.day > WORLD.missionDays) {
      // The supply window closes: the expedition ends where it stands.
      endExpedition(state, 'time', '30 天补给窗口关闭');
    }
  }
}

function update(dt) {
  if (state.shotMode > 0) return; // frozen scene: no simulation
  if (state.paused) return;
  state.time += dt;
  advanceDayClock(dt);
  if (state.mode === 'play') {
    applyThrustInput(state, keys, dt);
    updateShipPhysics(state, dt);
    updateScanAndCollect(state);
    updateEvents(state, dt);
    updateHazard(state, dt);
    checkAsteroidCollisions(state);
    checkDocking(state);
    updateCamera(dt);
    // Low-fuel warning once per crossing.
    if (state.ship.fuel <= 12 && !state.lowFuelWarned) {
      state.lowFuelWarned = true;
      addLogEntry(state, 'warning', '燃料告急！立即返航或前往补给浮标');
    }
    if (state.ship.fuel > 25) state.lowFuelWarned = false;
  }
}

function render(now) {
  ctx.clearRect(0, 0, WORLD.width, WORLD.height);
  drawScene(ctx, state, now);
  drawHud(ctx, state, now);
}

function frame(timestamp) {
  const now = timestamp / 1000;
  const dt = Math.min(0.05, lastTime === 0 ? 0.016 : (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  update(dt);
  render(state.time);
  window.requestAnimationFrame(frame);
}

function restartExpedition() {
  const fresh = createInitialState();
  fresh.chart = state.chart;
  fresh.planetsTotal = state.planetsTotal;
  fresh.muted = state.muted;
  Object.assign(state, fresh);
  state.chart = buildStarChart(state.seed);
  offerContract(state);
  logInfo(state, '测绘者号再次离开曙光站，远征开始');
  state.showHelp = true;
}

function screenToWorld(sx, sy) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = WORLD.width / rect.width;
  const scaleY = WORLD.height / rect.height;
  const cx = (sx - rect.left) * scaleX;
  const cy = (sy - rect.top) * scaleY;
  return {
    x: state.camera.x + cx - WORLD.width / 2,
    y: state.camera.y + cy - WORLD.height / 2,
  };
}

function handleCanvasClick(event) {
  ensureAudioContext();
  if (state.mode !== 'play') return;
  if (state.showHelp) {
    state.showHelp = false;
    return;
  }
  const world = screenToWorld(event.clientX, event.clientY);
  // Clicking a planet sets it as the nav target.
  let clicked = null;
  let bestDist = Infinity;
  for (const body of [...state.chart.planets, state.chart.anomaly]) {
    const d = distanceBetween(world.x, world.y, body.x, body.y);
    if (d < body.radius + 26 && d < bestDist) {
      bestDist = d;
      clicked = body;
    }
  }
  if (clicked) {
    state.target = clicked.id;
    state.waypoint = null;
    playClick();
    return;
  }
  // Clicking empty space drops a waypoint marker instead.
  state.target = null;
  state.waypoint = { x: world.x, y: world.y };
  playClick();
}

function handleKeyDown(event) {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
    event.preventDefault();
  }
  ensureAudioContext();
  if (state.showHelp) {
    state.showHelp = false;
    return;
  }
  if (key === 'm') {
    state.muted = !state.muted;
    setMuted(state.muted);
    return;
  }
  if (key === 'p' && state.mode === 'play') {
    state.paused = !state.paused;
    return;
  }
  if (key === 'h' && state.mode === 'play') {
    state.showHelp = true;
    return;
  }
  if (key === 'r' && (state.mode === 'summary' || state.mode === 'gameover')) {
    restartExpedition();
    return;
  }
  if (key === 'r' && state.mode === 'play') {
    tryBankAndReturn(state);
    return;
  }
  if (key === 'e' && state.mode === 'play') {
    startScan(state);
    return;
  }
  if (key === 't' && state.mode === 'play') {
    acceptContract(state);
    return;
  }
  if (['1', '2', '3'].includes(key) && state.mode === 'play') {
    const item = UPGRADES.find((u) => u.key === key);
    if (item) buyUpgrade(state, item.id);
    return;
  }
  if (key === 'f' && state.mode === 'play') {
    if (state.dockedAt && state.dockedAt !== 'station') refuelAtOutpost(state);
    else if (state.dockedAt === 'station') repairAtStation(state);
    return;
  }
  keys.add(key);
}

function handleKeyUp(event) {
  keys.delete(event.key.toLowerCase());
}

function boot() {
  const shot = readShotParam();
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  canvas.addEventListener('click', handleCanvasClick);
  if (shot > 0) {
    // Screenshot scene: wait for the photo assets (bounded wait), then draw
    // one frozen frame and never simulate. On timeout the scene still
    // renders with the v1 code-drawn fallback art.
    setupShotScene(state, shot);
    document.title = `星图测绘员 · 截图 ${shot}`;
    let shotDone = false;
    const finishShot = () => {
      if (shotDone) return;
      shotDone = true;
      render(SHOT_TIME);
      window.__starlightAssetsDone = true;
    };
    loadAssets().then(finishShot, finishShot);
    setTimeout(finishShot, 4000);
  } else {
    loadAssets().then(() => { window.__starlightAssetsDone = true; });
    window.requestAnimationFrame(frame);
  }
  // Test and automation hook: read-only access to the live state.
  window.__starlightCartographer = { state, keys, restartExpedition };
}

boot();
