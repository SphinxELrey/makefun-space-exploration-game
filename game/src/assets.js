// assets.js — v2 photo assets: planet textures, nebula backdrop, ship sprite.
// Every file lives in game/assets/ and loads from the same local server, so
// the game makes zero network requests. Each draw helper falls back to the
// v1 code-drawn look while an image is still loading (or if one ever fails),
// so a missing file can never break play.

const ASSET_DIR = './assets/';

const PLANET_FILES = {
  moss: 'planet-moss.jpg',
  dunes: 'planet-dunes.jpg',
  ocean: 'planet-ocean.jpg',
  ringed: 'planet-ringed.jpg',
  lava: 'planet-lava.jpg',
  ice: 'planet-ice.jpg',
  hive: 'planet-hive.jpg',
  crystal: 'planet-crystal.jpg',
  ruins: 'planet-ruins.jpg',
  glow: 'planet-glow.jpg',
  ember: 'planet-ember.jpg',
  anomaly: 'planet-anomaly.jpg',
};

const ALL_FILES = { ...PLANET_FILES, nebula: 'nebula.jpg', ship: 'ship.png' };

const images = {};
let loadPromise = null;

function loadOne(key, file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { images[key] = img; resolve(true); };
    img.onerror = () => { resolve(false); };
    img.src = ASSET_DIR + file;
  });
}

// Loads every asset once; always resolves (a failed file just stays absent
// and its helper falls back to code art). Safe to call from anywhere.
export function loadAssets() {
  if (!loadPromise) {
    loadPromise = Promise.all(
      Object.entries(ALL_FILES).map(([key, file]) => loadOne(key, file)),
    ).then((results) => results.filter(Boolean).length);
  }
  return loadPromise;
}

export function assetsLoadedCount() {
  return Object.keys(images).length;
}

function usable(img) {
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function planetTexture(kind) {
  return usable(images[kind]) || null;
}

export function nebulaTexture() {
  return usable(images.nebula) || null;
}

export function shipTexture() {
  return usable(images.ship) || null;
}

// Nebula photo as a slow parallax backdrop: it drifts against the camera at
// a fraction of world speed, so the sky feels deep instead of painted on.
// The image is wider than the screen, so the parallax offset can never
// expose an edge.
export function drawNebulaBackdrop(ctx, state, now) {
  const img = nebulaTexture();
  if (!img) return;
  const W = 1280;
  const H = 720;
  const iw = 1920;
  const ih = 1080;
  const driftX = Math.sin(now * 0.05) * 10;
  const driftY = Math.cos(now * 0.04) * 8;
  const ox = -((iw - W) / 2) - clamp(state.camera.x * 0.05, -260, 260) + driftX;
  const oy = -((ih - H) / 2) - clamp(state.camera.y * 0.03, -140, 140) + driftY;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.drawImage(img, ox, oy, iw, ih);
  ctx.restore();
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Soft halo in the planet's own colour, drawn behind the disk.
function drawPlanetGlow(ctx, r, color) {
  const g = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.9);
  g.addColorStop(0, hexToRgba(color, 0.22));
  g.addColorStop(0.6, hexToRgba(color, 0.07));
  g.addColorStop(1, hexToRgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  ctx.fill();
}

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Day/night terminator: light falls from the upper left, the lower right
// sinks into shadow, plus a thin bright atmosphere rim.
function drawTerminatorAndRim(ctx, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
  g.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(2, 4, 12, 0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(190, 220, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160, 200, 255, 0.16)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
  ctx.stroke();
}

// A textured planet disk. The photo's disk spans about 94% of its square, so
// the image is drawn 2.13x the radius and clipped to the circle: the disk
// edge lands exactly on the rim with no black margin showing.
export function drawTexturedPlanet(ctx, img, r, color) {
  drawPlanetGlow(ctx, r, color);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  const side = r * 2.13;
  ctx.drawImage(img, -side / 2, -side / 2, side, side);
  ctx.restore();
  drawTerminatorAndRim(ctx, r);
}

// The ringed giant: its photo already carries the ring system, so the whole
// square is drawn screen-blended — black corners vanish against space and
// the rings spill past the disk edge, exactly like the real thing.
export function drawRingedPlanet(ctx, img, r, color) {
  drawPlanetGlow(ctx, r, color);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const side = r * 2.56;
  ctx.drawImage(img, -side / 2, -side / 2, side, side);
  ctx.restore();
  drawTerminatorAndRim(ctx, r);
}

// The retouched ship sprite, nose-up in the file. Screen-blended so the
// pure-black backdrop of the photo disappears against space; the caller has
// already rotated the context to the ship's heading.
export function drawShipSprite(ctx, img, size) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}
