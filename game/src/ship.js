// ship.js — the survey ship: thrust, drift, damage, docking, refuel.
// Fuel is the game's core resource: every burn is a decision about the way home.

import { WORLD } from './state.js';
import { distanceBetween } from './starmap.js';
import { logWarning, logInfo, logEvent } from './log.js';
import { playThrustHum, playAlarm, playDockChime } from './audio.js';
import { tryBlockHit, rechargeShield } from './upgrades.js';
import { onDockStationForContract } from './contracts.js';

export function applyThrustInput(state, keys, dt) {
  const ship = state.ship;
  if (state.mode !== 'play' || state.paused || ship.drifting) {
    ship.thrusting = false;
    return;
  }
  let dx = 0;
  let dy = 0;
  if (keys.has('arrowup') || keys.has('w')) dy -= 1;
  if (keys.has('arrowdown') || keys.has('s')) dy += 1;
  if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
  if (keys.has('arrowright') || keys.has('d')) dx += 1;
  if (dx === 0 && dy === 0) {
    ship.thrusting = false;
    return;
  }
  if (ship.fuel <= 0) {
    ship.thrusting = false;
    return;
  }
  const len = Math.hypot(dx, dy);
  dx /= len; dy /= len;
  ship.vx += dx * WORLD.thrustAccel * dt;
  ship.vy += dy * WORLD.thrustAccel * dt;
  ship.angle = Math.atan2(dy, dx);
  // Solar storm doubles the burn: every push costs twice the fuel.
  const stormBurn = state.event && state.event.kind === 'storm' && state.event.phase === 'active';
  const burnRate = WORLD.thrustFuelPerSecond * (stormBurn ? 2 : 1);
  ship.fuel = Math.max(0, ship.fuel - burnRate * dt);
  ship.thrusting = true;
  ship.thrustDir = Math.atan2(dy, dx);
  spawnThrustParticles(state, dx, dy);
  if (Math.random() < dt * 6) playThrustHum();
}

export function updateShipPhysics(state, dt) {
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > WORLD.maxSpeed) {
    ship.vx = (ship.vx / speed) * WORLD.maxSpeed;
    ship.vy = (ship.vy / speed) * WORLD.maxSpeed;
  }
  const dragFactor = Math.max(0, 1 - WORLD.drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  const newSpeed = Math.hypot(ship.vx, ship.vy);
  state.distanceFlown += newSpeed * dt;

  // Fade the trail.
  state.trail.push({ x: ship.x, y: ship.y, life: 1 });
  if (state.trail.length > 90) state.trail.shift();
  for (const p of state.trail) p.life -= dt * 0.55;
  state.trail = state.trail.filter((p) => p.life > 0);

  // Update particles.
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * p.decay;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  // Fuel empty: the ship drifts, then the distress call ends the run.
  if (ship.fuel <= 0 && !ship.drifting && state.mode === 'play') {
    ship.drifting = true;
    ship.driftClock = 0;
    logWarning(state, '燃料耗尽！飞船漂流中，发出求救信号……');
    playAlarm();
  }
  if (ship.drifting) {
    ship.driftClock += dt;
    if (ship.driftClock > 6 && state.mode === 'play') {
      endExpedition(state, 'fuel', '燃料耗尽，漂流求救');
    }
  }
}

function spawnThrustParticles(state, dx, dy) {
  const ship = state.ship;
  const backX = ship.x - Math.cos(ship.angle) * 16;
  const backY = ship.y - Math.sin(ship.angle) * 16;
  // Exhaust plume: a white-hot core, orange mid-flame and a fading teal
  // edge, sprayed backwards along the thrust axis with a little spread.
  const palette = ['#fff6c8', '#ffd166', '#ff8c2e', '#ff5a2e', '#7fd4ff'];
  for (let i = 0; i < 4; i++) {
    const spread = (Math.random() - 0.5) * 10;
    const back = 6 + Math.random() * 14;
    state.particles.push({
      x: backX - dx * back - dy * spread + (Math.random() - 0.5) * 4,
      y: backY - dy * back + dx * spread + (Math.random() - 0.5) * 4,
      vx: -dx * (90 + Math.random() * 90) + (Math.random() - 0.5) * 30,
      vy: -dy * (90 + Math.random() * 90) + (Math.random() - 0.5) * 30,
      life: 0.45 + Math.random() * 0.35,
      decay: 1.8,
      size: 1.5 + Math.random() * 3.5,
      color: palette[Math.floor(Math.random() * palette.length)],
    });
  }
}

export function checkAsteroidCollisions(state) {
  const ship = state.ship;
  if (state.mode !== 'play' || state.time < ship.invulnerableUntil) return;
  for (const rock of state.chart.asteroids) {
    const d = distanceBetween(ship.x, ship.y, rock.x, rock.y);
    if (d < rock.radius + 14) {
      // A charged shield eats the rock instead of the hull.
      if (tryBlockHit(state)) {
        ship.invulnerableUntil = state.time + 1.2;
        const nx = (ship.x - rock.x) / (d || 1);
        const ny = (ship.y - rock.y) / (d || 1);
        ship.vx = nx * 160;
        ship.vy = ny * 160;
        logWarning(state, '能量护盾挡下了小行星！护盾需要回站充能');
        return;
      }
      ship.hull = Math.max(0, ship.hull - 9);
      ship.invulnerableUntil = state.time + 1.2;
      // Bounce off the rock.
      const nx = (ship.x - rock.x) / (d || 1);
      const ny = (ship.y - rock.y) / (d || 1);
      ship.vx = nx * 160;
      ship.vy = ny * 160;
      state.flashes.push({ until: state.time + 0.35, color: '255, 70, 60' });
      logWarning(state, `撞上小行星！船体 -9（剩余 ${Math.round(ship.hull)}）`);
      playAlarm();
      if (ship.hull <= 0) {
        endExpedition(state, 'hull', '船体损毁');
      }
      return;
    }
  }
}

export function checkDocking(state) {
  const ship = state.ship;
  const station = state.chart.station;
  const nearStation = distanceBetween(ship.x, ship.y, station.x, station.y) < WORLD.dockRange;
  let nearOutpost = null;
  for (const out of state.chart.outposts) {
    if (distanceBetween(ship.x, ship.y, out.x, out.y) < WORLD.dockRange) nearOutpost = out;
  }
  const wasDocked = state.dockedAt;
  if (nearStation) state.dockedAt = 'station';
  else if (nearOutpost) state.dockedAt = nearOutpost.id;
  else state.dockedAt = null;
  if (state.dockedAt && !wasDocked) {
    const label = state.dockedAt === 'station' ? '曙光站' : nearOutpost.name;
    logInfo(state, `已停靠 ${label}`);
    playDockChime();
    // Haul contracts settle the moment the cargo is home.
    if (state.dockedAt === 'station') onDockStationForContract(state);
  }
  if (state.dockedAt === 'station') {
    // Home base: free refuel and slow repair.
    if (ship.fuel < ship.fuelMax) ship.fuel = Math.min(ship.fuelMax, ship.fuel + WORLD.stationRefuelRate * 0.016);
    if (ship.hull < WORLD.hullMax) ship.hull = Math.min(WORLD.hullMax, ship.hull + 4 * 0.016);
    if (ship.drifting) {
      ship.drifting = false;
      logEvent(state, '救援船把你拖回了曙光站，燃料已补满。');
    }
  }
}

export function refuelAtOutpost(state) {
  const ship = state.ship;
  if (!state.dockedAt || state.dockedAt === 'station') return false;
  if (ship.fuel >= ship.fuelMax) return false;
  if (state.score < WORLD.outpostRefuelCost) {
    state.toast = { text: '分数不足，无法购买燃料（需 120 分）', until: state.time + 2.5 };
    return false;
  }
  state.score -= WORLD.outpostRefuelCost;
  ship.fuel = ship.fuelMax;
  logEvent(state, `补给浮标加满燃料（-120 分）`);
  playDockChime();
  return true;
}

export function repairAtStation(state) {
  const ship = state.ship;
  if (state.dockedAt !== 'station') return false;
  if (ship.hull >= WORLD.hullMax && state.shieldCharge >= 1) return false;
  ship.hull = WORLD.hullMax;
  rechargeShield(state);
  logEvent(state, '曙光站船坞已修复船体');
  return true;
}

export function bankCargoAtStation(state) {
  if (state.dockedAt !== 'station' || state.cargoValue <= 0) return 0;
  const value = state.cargoValue;
  state.score += value;
  state.cargoValue = 0;
  state.cargoUnits = 0;
  return value;
}

export function endExpedition(state, reason, reasonText) {
  if (state.mode !== 'play') return;
  state.mode = reason === 'returned' ? 'summary' : 'gameover';
  state.gameOverReason = reasonText;
  // Unbanked cargo is lost when the run ends badly; kept when returning.
  const lostCargo = reason === 'returned' ? 0 : state.cargoValue;
  state.summary = {
    reason,
    reasonText,
    finalScore: state.score,
    cargoValue: state.cargoValue,
    lostCargo,
    discoveries: state.discoveries,
    planetsScanned: state.planetsScanned,
    planetsTotal: state.planetsTotal,
    distanceFlown: Math.round(state.distanceFlown),
    days: state.day,
    scansDone: state.scansDone,
  };
  if (reason !== 'returned') {
    state.cargoValue = 0;
    state.cargoUnits = 0;
  }
  logEvent(state, `远征结束：${reasonText} · 最终分数 ${state.score}`);
}
