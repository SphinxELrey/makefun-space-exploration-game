// render.js — draws the whole scene on canvas: starfield, nebula, planets,
// station, ship, scan rings, trails. All art is code; no image files.

import { WORLD } from './state.js';
import { mulberry32 } from './rng.js';
import { planetTexture, shipTexture, drawNebulaBackdrop, drawTexturedPlanet, drawRingedPlanet, drawShipSprite } from './assets.js';
import { RADIATION_INNER, RADIATION_OUTER } from './hazard.js';
import { stormActive, stormWarning } from './events.js';
import { contractTargetBody } from './contracts.js';

// A-line: 辐射雾效的平滑量（模块内私有，不碰 state.js）。进带时每帧
// 向 1 靠拢、出带时向 0 回落，约 1 秒完成过渡；截图场景直接取目标值。
let radTint = 0;

export function worldToScreen(state, wx, wy) {
  return { x: wx - state.camera.x + WORLD.width / 2, y: wy - state.camera.y + WORLD.height / 2 };
}

export function drawScene(ctx, state, now) {
  // v4 屏幕震动：震动期内整层画面按峰值随机抖动，衰减后归零。
  ctx.save();
  if (state.shakeMag > 0 && now <= state.shakeUntil) {
    const m = state.shakeMag * (state.shakeUntil - now) / 0.3;
    ctx.translate((Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m);
  }
  drawBackground(ctx, state, now);
  drawNebulae(ctx, state);
  drawRadiationZone(ctx, state, now);
  drawOutposts(ctx, state);
  drawStation(ctx, state, now);
  drawPlanets(ctx, state, now);
  drawAsteroidBelt(ctx, state, now);
  drawDistressBeacon(ctx, state, now);
  drawPirateShip(ctx, state, now);
  drawTargetLine(ctx, state);
  drawContractMarker(ctx, state, now);
  drawWaypoint(ctx, state);
  drawShipTrail(ctx, state);
  drawShip(ctx, state, now);
  drawSpeedLines(ctx, state, now);
  drawScanRing(ctx, state, now);
  drawParticles(ctx, state);
  drawStormTint(ctx, state, now);
  drawRadiationTint(ctx, state, now);
  drawFlashes(ctx, state, now);
  ctx.restore();
}

// A-line: 辐射带视觉过渡——带内全屏紫色暗角渐入，出带渐出；截图
// 场景（时间冻结）直接取目标值，不用等渐变跑完。
function drawRadiationTint(ctx, state, now) {
  const target = state.inRadiation ? 1 : 0;
  radTint = state.shotMode ? target : radTint + (target - radTint) * 0.05;
  if (radTint < 0.01) return;
  const g = ctx.createRadialGradient(WORLD.width / 2, WORLD.height / 2, 240, WORLD.width / 2, WORLD.height / 2, 780);
  g.addColorStop(0, 'rgba(150, 80, 255, 0)');
  g.addColorStop(1, `rgba(150, 80, 255, ${0.22 * radTint})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
}

// v4 速度线：船速过 200 后，船身周围出现沿速度方向的拉长亮线，
// 速度越快线越长越亮；松键滑行时随速度衰减自然消失。
function drawSpeedLines(ctx, state, now) {
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed < 160 || state.mode !== 'play') return;
  const s = worldToScreen(state, ship.x, ship.y);
  const strength = Math.min(1, (speed - 160) / 140);
  const ang = Math.atan2(ship.vy, ship.vx);
  ctx.save();
  ctx.strokeStyle = `rgba(180, 220, 255, ${0.4 * strength})`;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 22; i++) {
    const seed = Math.sin(i * 127.1 + Math.floor(now * 9) * 0.7) * 43758.5;
    const frac = seed - Math.floor(seed);
    const side = (frac - 0.5) * 260;
    const along = (Math.sin(i * 311.7) * 0.5 + 0.5) * 160 - 40;
    const len = 26 + strength * 46 + frac * 30;
    const px = s.x + Math.cos(ang) * along - Math.sin(ang) * side;
    const py = s.y + Math.sin(ang) * along + Math.cos(ang) * side;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();
}

// Radiation belt: a violet-red annulus around the station, 3600–4500 out.
// The outer planets sit inside it — the ring is the price tag on their loot.
// A-line: 带子本身也随飞船接近变浓——远处只是淡影，靠近时紫雾渐入。
function drawRadiationZone(ctx, state, now) {
  const c = worldToScreen(state, 0, 0);
  const shipDist = Math.hypot(state.ship.x, state.ship.y);
  const bandGap = Math.max(0, Math.abs(shipDist - 4050) - 450);
  const prox = Math.max(0, Math.min(1, 1 - bandGap / 800));
  const pulse = 0.04 + 0.10 * prox + 0.02 * Math.sin(now * 1.4);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c.x, c.y, RADIATION_OUTER, 0, Math.PI * 2);
  ctx.arc(c.x, c.y, RADIATION_INNER, 0, Math.PI * 2, true);
  ctx.fillStyle = `rgba(190, 90, 255, ${pulse})`;
  ctx.fill('evenodd');
  ctx.setLineDash([10, 14]);
  ctx.lineDashOffset = -now * 12;
  ctx.strokeStyle = `rgba(220, 130, 255, ${0.35 + 0.3 * prox})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(c.x, c.y, RADIATION_OUTER, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(c.x, c.y, RADIATION_INNER, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // Label rides the outer edge where the camera can see it.
  const labelAngle = -0.9;
  const lx = c.x + Math.cos(labelAngle) * (RADIATION_OUTER - 30);
  const ly = c.y + Math.sin(labelAngle) * (RADIATION_OUTER - 30);
  if (lx > 0 && lx < WORLD.width && ly > 40 && ly < WORLD.height - 20) {
    ctx.font = 'bold 13px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(220, 160, 255, 0.85)';
    ctx.fillText('☢ 辐射带 · 收益 +50% · 船体 -1.2/秒', lx, ly);
  }
  ctx.restore();
}

// Distress beacon: a pulsing cyan cross with an SOS ring.
function drawDistressBeacon(ctx, state, now) {
  if (!state.beacon) return;
  const s = worldToScreen(state, state.beacon.x, state.beacon.y);
  if (s.x < -80 || s.x > WORLD.width + 80 || s.y < -80 || s.y > WORLD.height + 80) return;
  const pulse = 1 + 0.25 * Math.sin(now * 4);
  ctx.save();
  ctx.translate(s.x, s.y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 60 * pulse);
  g.addColorStop(0, 'rgba(80, 230, 200, 0.5)');
  g.addColorStop(1, 'rgba(80, 230, 200, 0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 60 * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#50e6c8';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-12, 0); ctx.lineTo(12, 0);
  ctx.moveTo(0, -12); ctx.lineTo(0, 12);
  ctx.stroke();
  ctx.restore();
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#50e6c8';
  ctx.fillText('🆘 求救信号 · 靠近按 E 救援', s.x, s.y + 44);
}

// Pirate ship: a jagged red raider that chases the player.
function drawPirateShip(ctx, state, now) {
  if (!state.pirate) return;
  const s = worldToScreen(state, state.pirate.x, state.pirate.y);
  if (s.x < -80 || s.x > WORLD.width + 80 || s.y < -80 || s.y > WORLD.height + 80) return;
  const angle = Math.atan2(state.pirate.vy, state.pirate.vx);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(angle + Math.PI / 2);
  ctx.fillStyle = '#c22a2a';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(8, 4);
  ctx.lineTo(18, 14);
  ctx.lineTo(6, 10);
  ctx.lineTo(0, 14);
  ctx.lineTo(-6, 10);
  ctx.lineTo(-18, 14);
  ctx.lineTo(-8, 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff5a4a';
  ctx.beginPath(); ctx.arc(0, -6, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1a0505';
  ctx.fillRect(-2, -8, 4, 4);
  ctx.restore();
  // Threat ring.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 90, 74, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 6]);
  ctx.beginPath(); ctx.arc(s.x, s.y, 30 + 3 * Math.sin(now * 5), 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a6b';
  ctx.fillText('☠ 海盗船', s.x, s.y + 46);
  ctx.restore();
}

// Contract target: a gold dashed ring on the planet the contract points at.
function drawContractMarker(ctx, state, now) {
  const body = contractTargetBody(state);
  if (!body) return;
  const s = worldToScreen(state, body.x, body.y);
  if (s.x < -120 || s.x > WORLD.width + 120 || s.y < -120 || s.y > WORLD.height + 120) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.9)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 7]);
  ctx.lineDashOffset = -now * 20;
  ctx.beginPath(); ctx.arc(s.x, s.y, body.radius + 16, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('★ 合同目标', s.x, s.y - body.radius - 24);
  ctx.restore();
}

function drawBackground(ctx, state, now) {
  const g = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  g.addColorStop(0, '#050818');
  g.addColorStop(0.55, '#070b22');
  g.addColorStop(1, '#03040c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  // Photo nebula parallax layer, drawn under the starfield.
  drawNebulaBackdrop(ctx, state, now);
  // Parallax starfield: three layers drift at different rates.
  for (const star of state.chart.stars) {
    const par = 0.25 + star.layer * 0.25;
    const sx = (((star.x - state.camera.x * par) % 2600) + 2600) % 2600 - 660;
    const sy = (((star.y - state.camera.y * par) % 1900) + 1900) % 1900 - 590;
    const tw = 0.55 + 0.45 * Math.sin(now * 1.5 + star.twinkle);
    ctx.globalAlpha = tw * (0.5 + star.layer * 0.25);
    ctx.fillStyle = star.layer === 2 ? '#cfe4ff' : '#ffffff';
    ctx.fillRect(sx, sy, star.size, star.size);
  }
  ctx.globalAlpha = 1;
}

function drawNebulae(ctx, state) {
  for (const neb of state.chart.nebulae) {
    const s = worldToScreen(state, neb.x, neb.y);
    if (s.x < -neb.radius || s.x > WORLD.width + neb.radius || s.y < -neb.radius || s.y > WORLD.height + neb.radius) continue;
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, neb.radius);
    g.addColorStop(0, `hsla(${neb.hue}, 0.28)`);
    g.addColorStop(0.6, `hsla(${neb.hue}, 0.10)`);
    g.addColorStop(1, `hsla(${neb.hue}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, neb.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function planetScreenPos(state, body) {
  return worldToScreen(state, body.x, body.y);
}

export function drawPlanets(ctx, state, now) {
  for (const body of [...state.chart.planets, state.chart.anomaly]) {
    drawPlanet(ctx, state, body, now);
  }
}

function drawPlanet(ctx, state, body, now) {
  const s = planetScreenPos(state, body);
  if (s.x < -220 || s.x > WORLD.width + 220 || s.y < -220 || s.y > WORLD.height + 220) return;
  const r = body.radius;
  const rng = mulberry32(body.detailSeed);
  ctx.save();
  ctx.translate(s.x, s.y);

  if (body.kind === 'anomaly') {
    // The mystery signal: a pulsing violet eye in the dark.
    const pulse = 1 + 0.12 * Math.sin(now * 2.4);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.2 * pulse);
    g.addColorStop(0, 'rgba(190, 120, 255, 0.55)');
    g.addColorStop(0.5, 'rgba(120, 60, 220, 0.18)');
    g.addColorStop(1, 'rgba(120, 60, 220, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.2 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(210, 160, 255, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.arc(0, 0, r + 14 + 4 * Math.sin(now * 2), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const anomalyTex = planetTexture('anomaly');
    if (anomalyTex) {
      drawTexturedPlanet(ctx, anomalyTex, r, '#a58cff');
    } else {
      const core = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
      core.addColorStop(0, '#e8d5ff');
      core.addColorStop(0.6, '#8b4de8');
      core.addColorStop(1, '#2a1050');
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // v2 photo texture; the v1 gradient + surface drawing below is the
    // fallback while the image is still loading.
    const tex = planetTexture(body.kind);
    if (tex) {
      if (body.kind === 'ringed') drawRingedPlanet(ctx, tex, r, body.color);
      else drawTexturedPlanet(ctx, tex, r, body.color);
    } else {
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      g.addColorStop(0, body.color);
      g.addColorStop(0.75, body.color2);
      g.addColorStop(1, '#05060f');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      drawPlanetSurface(ctx, body, r, rng, now);
      // Thin atmosphere rim.
      ctx.strokeStyle = 'rgba(160, 200, 255, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r + 1, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // A-line: 接近光照——飞船贴近时，行星向阳面提亮、大气辉光增强，
  // 像被船灯照亮；700 外渐弱到无，远景行星不受影响。
  const shipDist = Math.hypot(state.ship.x - body.x, state.ship.y - body.y) - r;
  const approach = Math.max(0, Math.min(1, 1 - shipDist / 700));
  if (approach > 0) {
    const pg = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.2, 0, 0, r * 1.6);
    pg.addColorStop(0, `rgba(255, 240, 210, ${0.22 * approach})`);
    pg.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = `rgba(190, 225, 255, ${0.35 + 0.45 * approach})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r + 1, 0, Math.PI * 2); ctx.stroke();
  }

  // Scanned marker: a small green ring and check star.
  if (body.scanned) {
    ctx.strokeStyle = body.collected ? '#ffd166' : '#8ef2c8';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, r + 8, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();

  // Name label under the planet, with value once scanned. Clamped on-screen
  // so a half-visible planet at the edge never shows a cut-off label.
  const labelX = Math.max(90, Math.min(WORLD.width - 90, s.x));
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(230, 238, 255, 0.92)';
  ctx.fillText(body.name, labelX, s.y + r + 18);
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.fillStyle = body.scanned ? '#8ef2c8' : 'rgba(160, 180, 220, 0.75)';
  const sub = body.scanned ? `${body.sub} · ${body.resource}` : `${body.sub} · 未扫描`;
  ctx.fillText(sub, labelX, s.y + r + 34);
}

function drawPlanetSurface(ctx, body, r, rng, now) {
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  if (body.kind === 'lava') {
    ctx.strokeStyle = 'rgba(255, 190, 80, 0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      let x = -r + rng() * r;
      let y = -r + rng() * r * 2;
      ctx.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += (rng() - 0.3) * r * 0.5; y += rng() * r * 0.4; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    const glow = 0.5 + 0.5 * Math.sin(now * 3 + body.detailSeed);
    ctx.fillStyle = `rgba(255, 120, 40, ${0.25 + glow * 0.2})`;
    ctx.beginPath(); ctx.arc(r * 0.3, r * 0.25, r * 0.35, 0, Math.PI * 2); ctx.fill();
  } else if (body.kind === 'ice') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath(); ctx.ellipse(0, -r * 0.72, r * 0.8, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, r * 0.75, r * 0.7, r * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(140, 190, 220, 0.6)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-r + rng() * r, -r * 0.4 + rng() * r * 0.8);
      ctx.lineTo(rng() * r, -r * 0.4 + rng() * r * 0.8);
      ctx.stroke();
    }
  } else if (body.kind === 'ringed') {
    ctx.strokeStyle = 'rgba(230, 200, 150, 0.75)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.7, r * 0.42, -0.35, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.45, r * 0.34, -0.35, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(120, 60, 20, 0.35)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(-r * 0.5 + rng() * r, -r * 0.4 + rng() * r * 0.8, 4 + rng() * 7, 0, Math.PI * 2); ctx.fill();
    }
  } else if (body.kind === 'ruins') {
    ctx.fillStyle = 'rgba(240, 225, 180, 0.9)';
    for (let i = 0; i < 5; i++) {
      const x = -r * 0.6 + rng() * r * 1.2;
      const y = -r * 0.5 + rng() * r;
      const w = 5 + rng() * 8;
      const h = 12 + rng() * 18;
      ctx.fillRect(x, y, w, h);
      ctx.fillRect(x - 3, y - 4, w + 6, 4);
    }
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0.3, 2.4); ctx.stroke();
  } else if (body.kind === 'crystal') {
    ctx.fillStyle = 'rgba(220, 255, 245, 0.85)';
    for (let i = 0; i < 7; i++) {
      const x = -r * 0.7 + rng() * r * 1.4;
      const y = -r * 0.6 + rng() * r * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y - 14 - rng() * 10);
      ctx.lineTo(x + 6, y + 6);
      ctx.lineTo(x - 6, y + 6);
      ctx.closePath(); ctx.fill();
    }
  } else if (body.kind === 'glow') {
    const pulse = 0.5 + 0.5 * Math.sin(now * 1.8 + body.detailSeed);
    ctx.fillStyle = `rgba(190, 160, 255, ${0.25 + pulse * 0.35})`;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath(); ctx.arc(-r + rng() * r * 2, -r + rng() * r * 2, 3 + rng() * 6, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // Moss, dunes, ocean, hive, ember: craters and patches.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.arc(-r * 0.7 + rng() * r * 1.4, -r * 0.7 + rng() * r * 1.4, 4 + rng() * 9, 0, Math.PI * 2); ctx.fill();
    }
    if (body.kind === 'ocean') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.ellipse(-r * 0.5 + rng() * r, -r * 0.5 + rng() * r, 14 + rng() * 10, 5, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (body.kind === 'ember') {
      ctx.fillStyle = `rgba(255, 140, 50, ${0.3 + 0.2 * Math.sin(now * 2.5)})`;
      ctx.beginPath(); ctx.arc(r * 0.2, r * 0.3, r * 0.3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawStation(ctx, state, now) {
  const s = worldToScreen(state, state.chart.station.x, state.chart.station.y);
  ctx.save();
  ctx.translate(s.x, s.y);
  // Docking glow.
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 90);
  g.addColorStop(0, 'rgba(120, 200, 255, 0.22)');
  g.addColorStop(1, 'rgba(120, 200, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 90, 0, Math.PI * 2); ctx.fill();
  // Rotating ring.
  ctx.rotate(now * 0.25);
  ctx.strokeStyle = '#9fc4ff';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffd166';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(Math.cos(a) * 34, Math.sin(a) * 34, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.rotate(-now * 0.25);
  // Core and spires.
  ctx.fillStyle = '#dfe9ff';
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5d93ad';
  ctx.fillRect(-4, -30, 8, 14);
  ctx.fillRect(-4, 16, 8, 14);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const stationLabelX = Math.max(90, Math.min(WORLD.width - 90, s.x));
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(230, 238, 255, 0.95)';
  ctx.fillText('曙光站', stationLabelX, s.y + 56);
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(160, 200, 255, 0.8)';
  ctx.fillText('母港 · 免费加油与修理', stationLabelX, s.y + 72);
}

function drawOutposts(ctx, state) {
  for (const out of state.chart.outposts) {
    const s = worldToScreen(state, out.x, out.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(-2, -8, 4, 16);
    ctx.fillRect(-8, -2, 16, 4);
    ctx.restore();
    const outLabelX = Math.max(90, Math.min(WORLD.width - 90, s.x));
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 220, 140, 0.95)';
    ctx.fillText(out.name, outLabelX, s.y + 34);
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255, 220, 140, 0.7)';
    ctx.fillText('加油 120 分', outLabelX, s.y + 49);
  }
}

function drawAsteroidBelt(ctx, state, now) {
  for (const rock of state.chart.asteroids) {
    const s = worldToScreen(state, rock.x, rock.y);
    if (s.x < -40 || s.x > WORLD.width + 40 || s.y < -40 || s.y > WORLD.height + 40) continue;
    const rng = mulberry32(rock.seed);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(now * rock.spin + rock.seed);
    ctx.fillStyle = '#8a7a66';
    ctx.beginPath();
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = rock.radius * (0.75 + rng() * 0.45);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(-rock.radius * 0.2, -rock.radius * 0.15, rock.radius * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawTargetLine(ctx, state) {
  if (!state.target) return;
  const body = state.chart.planets.find((p) => p.id === state.target)
    || (state.target === 'anomaly' ? state.chart.anomaly : null);
  if (!body) return;
  const ship = worldToScreen(state, state.ship.x, state.ship.y);
  const dest = worldToScreen(state, body.x, body.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(142, 242, 200, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.moveTo(ship.x, ship.y); ctx.lineTo(dest.x, dest.y); ctx.stroke();
  ctx.setLineDash([]);
  const dist = Math.round(Math.hypot(body.x - state.ship.x, body.y - state.ship.y));
  const need = Math.ceil(dist / 210);
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  // A-line: 航线标签加暗色衬底——压在亮星云/行星上也读得清。
  const label = `航线 → ${body.name} · ${dist} km · 约需燃料 ${need}`;
  const lx = (ship.x + dest.x) / 2 + 12;
  const ly = (ship.y + dest.y) / 2 - 10;
  ctx.fillStyle = 'rgba(4, 8, 20, 0.65)';
  ctx.fillRect(lx - 6, ly - 14, ctx.measureText(label).width + 12, 19);
  ctx.fillStyle = '#8ef2c8';
  ctx.fillText(label, lx, ly);
  ctx.restore();
}

function drawWaypoint(ctx, state) {
  if (!state.waypoint || state.target) return;
  const s = worldToScreen(state, state.waypoint.x, state.waypoint.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(160, 180, 220, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(s.x, s.y, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s.x - 14, s.y); ctx.lineTo(s.x + 14, s.y); ctx.moveTo(s.x, s.y - 14); ctx.lineTo(s.x, s.y + 14); ctx.stroke();
  ctx.restore();
}

function drawShipTrail(ctx, state) {
  if (state.trail.length < 2) return;
  ctx.save();
  for (let i = 1; i < state.trail.length; i++) {
    const a = state.trail[i - 1];
    const b = state.trail[i];
    const pa = worldToScreen(state, a.x, a.y);
    const pb = worldToScreen(state, b.x, b.y);
    ctx.strokeStyle = `rgba(127, 212, 255, ${Math.max(0, b.life) * 0.35})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  }
  ctx.restore();
}

function drawShip(ctx, state, now) {
  const s = worldToScreen(state, state.ship.x, state.ship.y);
  const ship = state.ship;
  ctx.save();
  ctx.translate(s.x, s.y);
  // v6: 船身下垫一圈暗色光晕——白船身在亮星云前也不再糊成一片。
  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
  halo.addColorStop(0, 'rgba(4, 8, 20, 0.55)');
  halo.addColorStop(1, 'rgba(4, 8, 20, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill();
  // A-line: 受击闪光——红闪（撞击/辐射灼伤）期间，船身外扩一圈
  // 白炽冲击环，0.35 秒内扩散淡出。
  for (const f of state.flashes) {
    if (now <= f.until && f.color.indexOf('255, 70') === 0) {
      const hp = 1 - (f.until - now) / 0.35;
      ctx.strokeStyle = `rgba(255, 220, 200, ${0.9 * (1 - hp)})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 26 + hp * 26, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // Low-fuel blink.
  if (ship.fuel <= 12 && Math.sin(now * 6) > 0) {
    ctx.strokeStyle = 'rgba(255, 80, 60, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.stroke();
  }
  // Charged shield: a cyan ring around the hull.
  if (state.upgrades.shield && state.shieldCharge > 0) {
    ctx.strokeStyle = `rgba(80, 200, 255, ${0.55 + 0.25 * Math.sin(now * 3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -now * 16;
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.rotate(ship.angle + Math.PI / 2);
  // Engine flame when thrusting: length follows thrustLevel (v4) — full
  // burn stretches ~40 px, a fresh tap flickers short. Shot scenes have no
  // live thrustLevel, so they burn at full length.
  if (ship.thrusting) {
    const lvl = ship.thrustLevel > 0 ? ship.thrustLevel : 1;
    const flick = (14 + Math.sin(now * 40) * 5 + Math.random() * 4) * (0.45 + 0.55 * lvl);
    const fg = ctx.createLinearGradient(0, 12, 0, 12 + flick + 14);
    fg.addColorStop(0, 'rgba(255, 220, 120, 0.95)');
    fg.addColorStop(0.5, 'rgba(255, 140, 50, 0.8)');
    fg.addColorStop(1, 'rgba(255, 80, 30, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-6, 12); ctx.lineTo(0, 12 + flick + 14); ctx.lineTo(6, 12);
    ctx.closePath(); ctx.fill();
    // A-line: 尾焰辉光——喷口一团加色辉光，随推力等级明暗、大小变化。
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gg = ctx.createRadialGradient(0, 18, 0, 0, 18, 26 + 18 * lvl);
    gg.addColorStop(0, `rgba(255, 190, 90, ${0.55 * lvl})`);
    gg.addColorStop(0.5, `rgba(255, 120, 40, ${0.22 * lvl})`);
    gg.addColorStop(1, 'rgba(255, 80, 30, 0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(0, 18, 26 + 18 * lvl, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // v2 photo hull: the retouched ship sprite, screen-blended so the black
  // backdrop of the photo vanishes against space. The v1 code hull below
  // is the fallback while the image is still loading.
  const shipTex = shipTexture();
  if (shipTex) {
    drawShipSprite(ctx, shipTex, 64);
  } else {
    ctx.fillStyle = '#dfe9ff';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(7, 6);
    ctx.lineTo(16, 14);
    ctx.lineTo(5, 10);
    ctx.lineTo(0, 12);
    ctx.lineTo(-5, 10);
    ctx.lineTo(-16, 14);
    ctx.lineTo(-7, 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2fa8a0';
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(3.5, 2); ctx.lineTo(-3.5, 2);
    ctx.closePath(); ctx.fill();
    // Cockpit.
    ctx.fillStyle = '#1b2f55';
    ctx.beginPath(); ctx.arc(0, -8, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(140, 220, 255, 0.9)';
    ctx.beginPath(); ctx.arc(-1, -9, 1.6, 0, Math.PI * 2); ctx.fill();
    // Star emblem on the wing.
    drawStarMark(ctx, 0, 6, 3.2, '#ffd166');
  }
  ctx.restore();
  // Ship label.
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(230, 238, 255, 0.9)';
  ctx.fillText('测绘者号', s.x, s.y + 34);
}

function drawStarMark(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawScanRing(ctx, state, now) {
  const prog = state.scan
    ? Math.min(1, (now - state.scan.startedAt) / state.scan.duration)
    : state.collect
      ? Math.min(1, (now - state.collect.startedAt) / state.collect.duration)
      : 0;
  if (!state.scan && !state.collect) return;
  const id = (state.scan || state.collect).planetId;
  const body = state.chart.planets.find((p) => p.id === id)
    || (id === 'anomaly' ? state.chart.anomaly : null);
  if (!body) return;
  const s = worldToScreen(state, body.x, body.y);
  const maxR = body.radius + 70;
  const r = body.radius + 10 + prog * (maxR - body.radius - 10);
  ctx.save();
  ctx.strokeStyle = state.scan ? 'rgba(142, 242, 200, 0.9)' : 'rgba(255, 209, 102, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([4, 10]);
  ctx.lineDashOffset = -now * 30;
  ctx.strokeStyle = 'rgba(142, 242, 200, 0.5)';
  ctx.beginPath(); ctx.arc(s.x, s.y, r + 10, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // Sweeping beam.
  const sweep = now * 2.2;
  ctx.strokeStyle = 'rgba(142, 242, 200, 0.55)';
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(s.x + Math.cos(sweep) * r, s.y + Math.sin(sweep) * r);
  ctx.stroke();
  // Progress label.
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = state.scan ? '#8ef2c8' : '#ffd166';
  const label = state.scan ? `扫描中 ${Math.round(prog * 100)}%` : `登陆采集中 ${Math.round(prog * 100)}%`;
  ctx.fillText(label, s.x, s.y - r - 12);
  ctx.restore();
}

function drawParticles(ctx, state) {
  ctx.save();
  // Additive glow: exhaust and scan motes bloom against the dark sky.
  ctx.globalCompositeOperation = 'lighter';
  for (const p of state.particles) {
    const s = worldToScreen(state, p.x, p.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawStormTint(ctx, state, now) {
  if (stormActive(state)) {
    const flicker = 0.10 + 0.03 * Math.sin(now * 7);
    ctx.fillStyle = `rgba(255, 110, 40, ${flicker})`;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    ctx.fillStyle = 'rgba(255, 110, 40, 0.05)';
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  } else if (stormWarning(state)) {
    ctx.fillStyle = 'rgba(255, 180, 60, 0.05)';
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  }
}

function drawFlashes(ctx, state, now) {
  for (const f of state.flashes) {
    if (now > f.until) continue;
    const a = (f.until - now) / 0.35 * 0.22;
    ctx.fillStyle = `rgba(${f.color}, ${a})`;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  }
  state.flashes = state.flashes.filter((f) => now <= f.until);
}
