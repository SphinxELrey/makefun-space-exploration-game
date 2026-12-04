// ship.js — the survey ship: thrust, drift, damage, docking, refuel.
// Fuel is the game's core resource: every burn is a decision about the way home.

import { WORLD } from './state.js';
import { distanceBetween } from './starmap.js';
import { logWarning, logInfo, logEvent } from './log.js';
import { playThrustHum, playAlarm, playDockChime, playHitThud } from './audio.js';
import { tryBlockHit, rechargeShield } from './upgrades.js';
import { onDockStationForContract } from './contracts.js';

// v4 手感：撞击、采集、扫描、合同完成时按力度震屏。
// mag 是像素峰值，持续 0.3 秒后衰减；大撞压过小震，不互相顶掉。
export function addShake(state, mag) {
  if (mag <= 0) return;
  state.shakeMag = Math.max(state.shakeMag, mag);
  state.shakeUntil = state.time + 0.3;
}

// 以 (x, y) 为中心炸开一圈彩色粒子：撞击、采集、合同完成共用。
export function spawnBurst(state, x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (speed || 120) * (0.4 + Math.random() * 0.8);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: 0.5 + Math.random() * 0.4,
      decay: 1.6,
      size: 2 + Math.random() * 3,
      color,
    });
  }
}

export function applyThrustInput(state, keys, dt) {
  const ship = state.ship;
  if (state.mode !== 'play' || state.paused || ship.drifting) {
    ship.thrusting = false;
    ship.thrustRamp = 0;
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
    ship.thrustRamp = 0;
    return;
  }
  if (ship.fuel <= 0) {
    ship.thrusting = false;
    ship.thrustRamp = 0;
    return;
  }
  const len = Math.hypot(dx, dy);
  dx /= len; dy /= len;
  // v4 推进曲线：起步 0.7 秒内推力从 1.55 倍滑向 1 倍——点火瞬间有
  // 推背感，持续推则回到稳态极速；松键后 thrustRamp 立即归零，下次
  // 点火重新有推背感。
  ship.thrustRamp = Math.min(1, ship.thrustRamp + dt / 0.7);
  const kick = 1.55 - 0.55 * ship.thrustRamp;
  ship.vx += dx * WORLD.thrustAccel * kick * dt;
  ship.vy += dy * WORLD.thrustAccel * kick * dt;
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
  // v4 滑行阻尼：推着走时阻力小（0.12），松键后阻力 0.85——滑行
  // 两秒多停稳，既不断飘，也不像撞墙一样急停。
  const drag = ship.thrusting ? WORLD.drag : WORLD.coastDrag;
  const dragFactor = Math.max(0, 1 - drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  const newSpeed = Math.hypot(ship.vx, ship.vy);
  state.distanceFlown += newSpeed * dt;

  // v4 推进强度：点火 0.15 秒内冲到 1，松键 0.25 秒内落回 0。
  // 尾焰长度、轰鸣音量、视差速度线都跟这个数走。
  const target = ship.thrusting ? 1 : 0;
  const rate = target > state.thrustLevel ? 6.5 : 4;
  state.thrustLevel += (target - state.thrustLevel) * Math.min(1, rate * dt);
  if (Math.abs(state.thrustLevel - target) < 0.01) state.thrustLevel = target;

  // 震动衰减：0.3 秒内从峰值滑回 0。
  if (state.time >= state.shakeUntil) state.shakeMag = 0;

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
  // v4：尾焰粒子数跟推进强度走，满推 7 颗/帧，轻推 3 颗。
  const count = 3 + Math.round((state.thrustLevel || 0) * 4);
  for (let i = 0; i < count; i++) {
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
        addShake(state, 5);
        spawnBurst(state, ship.x, ship.y, '#7fd4ff', 14, 150);
        playHitThud(0.6);
        logWarning(state, '能量护盾挡下了小行星！护盾需要回站充能');
        return;
      }
      // C 线三级打击感：轻擦 / 中撞 / 重撞——震屏、火花、闷响、红闪
      // 和警报都按级走；轻擦只抖一下，不拉警报。船体 -9 不变。
      const impactSpeed = Math.hypot(ship.vx, ship.vy);
      const tier = impactSpeed > 200 ? 2 : impactSpeed > 90 ? 1 : 0;
      ship.hull = Math.max(0, ship.hull - 9);
      ship.invulnerableUntil = state.time + 1.2;
      // Bounce off the rock.
      const nx = (ship.x - rock.x) / (d || 1);
      const ny = (ship.y - rock.y) / (d || 1);
      ship.vx = nx * 160;
      ship.vy = ny * 160;
      addShake(state, [2, 6, 11][tier]);
      spawnBurst(state, ship.x, ship.y, '#ffb347', [6, 14, 22][tier], [110, 160, 220][tier]);
      playHitThud([0.3, 0.6, 1][tier]);
      state.flashes.push({ until: state.time + [0.15, 0.25, 0.35][tier], color: '255, 70, 60' });
      logWarning(state, `撞上小行星！船体 -9（剩余 ${Math.round(ship.hull)}）`);
      if (tier > 0) playAlarm();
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
  if (!state.dockedAt) state.shopOpen = false; // v7：离站就收起触屏商店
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
  state.scoreParts.spent += WORLD.outpostRefuelCost; // v5 结算明细：花掉的分
  ship.fuel = ship.fuelMax;
  // 漂流中在浮标加满油也要解除漂流：否则 6 秒倒计时照常结束远征。
  if (ship.drifting) {
    ship.drifting = false;
    ship.driftClock = 0;
    logEvent(state, '补给浮标加满燃料，漂流解除。');
  }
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
  state.scoreParts.cargo += value; // v5 结算明细：入库货物分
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
