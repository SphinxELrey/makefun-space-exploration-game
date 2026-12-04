// events.js — 随机事件：深空从不按计划出牌。
// 从第 4 天起，每隔几天随机触发一件：太阳风暴、求救信号或海盗伏击。
// 每件事件都有预警横幅、HUD 倒计时、日志记录和看得见的世界变化——
// 风暴染红整片天，求救信标亮在星图上，海盗船真的会追着你咬。

import { distanceBetween } from './starmap.js';
import { logWarning, logEvent, logInfo } from './log.js';
import { endExpedition, addShake } from './ship.js';
import { tryBlockHit } from './upgrades.js';
import { playStormSiren, playHitThud } from './audio.js';

const EVENT_GAP_MIN = 4;
const EVENT_GAP_MAX = 7;
const STORM_WARN_SECONDS = 4;
const STORM_ACTIVE_SECONDS = 10;
const PIRATE_CHASE_SECONDS = 12;
const PIRATE_SPEED = 255;
const PIRATE_HIT_DAMAGE = 12;
const PIRATE_STEAL_CARGO = 120;
const PIRATE_STEAL_SCORE = 80;
const BEACON_RESCUE_SCORE = 150;
const BEACON_RESCUE_FUEL = 25;
const BEACON_RANGE = 170;

export function updateEvents(state, dt) {
  if (state.mode !== 'play' || state.paused) return;
  if (!state.event && state.day >= state.nextEventDay) {
    startRandomEvent(state);
  }
  if (!state.event) return;
  const event = state.event;
  if (event.kind === 'storm') updateStorm(state, event, dt);
  else if (event.kind === 'distress') updateDistress(state, event, dt);
  else if (event.kind === 'pirate') updatePirate(state, event, dt);
}

function startRandomEvent(state) {
  const kinds = ['storm', 'distress', 'pirate'];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  // Don't stack a distress beacon on top of an unrescued one.
  if (kind === 'distress' && state.beacon) {
    scheduleNext(state);
    return;
  }
  if (kind === 'storm') {
    state.event = { kind: 'storm', phase: 'warn', startedAt: state.time, warnUntil: state.time + STORM_WARN_SECONDS, until: state.time + STORM_WARN_SECONDS + STORM_ACTIVE_SECONDS };
    state.banner = {
      text: '⚠ 太阳风暴接近！',
      sub: `风暴 ${STORM_WARN_SECONDS} 秒后抵达：推进耗油翻倍，扫描仪失效`,
      createdAt: state.time,
      until: state.time + STORM_WARN_SECONDS,
    };
    logWarning(state, '太阳风暴接近！找掩护或撑过去');
    playStormSiren();
  } else if (kind === 'distress') {
    const angle = Math.random() * Math.PI * 2;
    const dist = 1400 + Math.random() * 1800;
    state.beacon = {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      expiresDay: state.day + 3,
    };
    state.event = { kind: 'distress', phase: 'active', startedAt: state.time };
    state.banner = {
      text: '🆘 收到求救信号！',
      sub: '一艘货船在深空抛锚——靠近信标按 E 救援（+150 分，+25 燃料）',
      createdAt: state.time,
      until: state.time + 3.4,
    };
    logEvent(state, '收到求救信号：有船在深空抛锚，信标已标在星图上');
  } else {
    const angle = Math.random() * Math.PI * 2;
    state.pirate = {
      x: state.ship.x + Math.cos(angle) * 620,
      y: state.ship.y + Math.sin(angle) * 620,
      vx: 0,
      vy: 0,
      hitAt: -10,
    };
    state.event = { kind: 'pirate', phase: 'active', startedAt: state.time, until: state.time + PIRATE_CHASE_SECONDS };
    state.banner = {
      text: '☠ 海盗伏击！',
      sub: `海盗船正在追击，撑过 ${PIRATE_CHASE_SECONDS} 秒或躲回曙光站——被撞会丢货损船体`,
      createdAt: state.time,
      until: state.time + 3.4,
    };
    logWarning(state, '海盗船从陨石后杀出，正在追击测绘者号！');
  }
}

function scheduleNext(state) {
  state.nextEventDay = state.day + EVENT_GAP_MIN + Math.floor(Math.random() * (EVENT_GAP_MAX - EVENT_GAP_MIN + 1));
}

function endEvent(state, note) {
  state.event = null;
  scheduleNext(state);
  if (note) logInfo(state, note);
}

function updateStorm(state, event) {
  if (event.phase === 'warn' && state.time >= event.warnUntil) {
    event.phase = 'active';
    state.banner = {
      text: '☀ 太阳风暴！',
      sub: '推进耗油翻倍 · 扫描仪失效 · 撑到风暴过去',
      createdAt: state.time,
      until: state.time + STORM_ACTIVE_SECONDS,
    };
    logWarning(state, '太阳风暴来了！推进耗油翻倍，扫描仪失效');
  }
  if (event.phase === 'active' && state.time >= event.until) {
    state.banner = {
      text: '风暴过去了',
      sub: '扫描仪恢复，推进耗油恢复正常',
      createdAt: state.time,
      until: state.time + 2.5,
    };
    endEvent(state, '太阳风暴过去，星空恢复平静');
  }
}

function updateDistress(state, event) {
  if (!state.beacon) {
    endEvent(state);
    return;
  }
  if (state.day > state.beacon.expiresDay) {
    state.beacon = null;
    state.banner = {
      text: '求救信号消失了',
      sub: '那艘船没能等到救援',
      createdAt: state.time,
      until: state.time + 2.5,
    };
    logWarning(state, '求救信号消失了——来晚了一步');
    endEvent(state);
  }
}

function updatePirate(state, event, dt) {
  const pirate = state.pirate;
  if (!pirate) {
    endEvent(state);
    return;
  }
  // Docking at the station or an outpost shakes the pirate off.
  if (state.dockedAt) {
    state.pirate = null;
    state.banner = {
      text: '甩掉了海盗',
      sub: '躲进港口，海盗船不敢追进来',
      createdAt: state.time,
      until: state.time + 2.5,
    };
    endEvent(state, '海盗被港口的防御炮吓跑了');
    return;
  }
  if (state.time >= event.until) {
    state.pirate = null;
    state.banner = {
      text: '甩掉了海盗',
      sub: '海盗船燃料见底，掉头走了',
      createdAt: state.time,
      until: state.time + 2.5,
    };
    endEvent(state, '海盗追了半天没追上，掉头走了');
    return;
  }
  // Chase: steer straight at the ship, capped at pirate speed.
  const dx = state.ship.x - pirate.x;
  const dy = state.ship.y - pirate.y;
  const dist = Math.hypot(dx, dy) || 1;
  pirate.vx = (dx / dist) * PIRATE_SPEED;
  pirate.vy = (dy / dist) * PIRATE_SPEED;
  pirate.x += pirate.vx * dt;
  pirate.y += pirate.vy * dt;
  // Contact: hull damage + stolen cargo, then a short grace window.
  if (dist < 34 && state.time - pirate.hitAt > 2 && state.time >= state.ship.invulnerableUntil) {
    pirate.hitAt = state.time;
    state.ship.invulnerableUntil = state.time + 1.2;
    // A charged shield eats the hit instead of the hull.
    if (tryBlockHit(state)) {
      logWarning(state, '能量护盾挡下了海盗的撞击！护盾需要回站充能');
    } else {
      state.ship.hull = Math.max(0, state.ship.hull - PIRATE_HIT_DAMAGE);
    }
    let stolen = 0;
    if (state.cargoValue > 0) {
      stolen = Math.min(PIRATE_STEAL_CARGO, state.cargoValue);
      state.cargoValue -= stolen;
      state.cargoUnits = Math.max(0, state.cargoUnits - 1);
    } else if (state.score >= PIRATE_STEAL_SCORE) {
      stolen = PIRATE_STEAL_SCORE;
      state.score -= stolen;
      state.scoreParts.spent += stolen; // v5 结算明细：被海盗抢走的分
    }
    state.flashes.push({ until: state.time + 0.35, color: '255, 70, 60' });
    // v4 海盗撞击：重震 + 闷响，船体受损红闪警告。
    addShake(state, 9);
    playHitThud(1);
    logWarning(state, `海盗撞上测绘者号！船体 -${PIRATE_HIT_DAMAGE}${stolen > 0 ? `，被抢走 ${stolen} 分货物` : ''}（剩余 ${Math.round(state.ship.hull)}）`);
    if (state.ship.hull <= 0) {
      state.pirate = null;
      state.event = null;
      endExpedition(state, 'hull', '船体被海盗击毁');
    }
  }
}

// E 键靠近求救信标时调用；成功返回 true（这次 E 已被救援占用）。
export function tryRescueBeacon(state) {
  if (!state.beacon || !state.event || state.event.kind !== 'distress') return false;
  const d = distanceBetween(state.ship.x, state.ship.y, state.beacon.x, state.beacon.y);
  if (d > BEACON_RANGE) return false;
  state.score += BEACON_RESCUE_SCORE;
  state.scoreParts.rescue += BEACON_RESCUE_SCORE; // v5 结算明细：救援奖励分
  state.ship.fuel = Math.min(state.ship.fuelMax, state.ship.fuel + BEACON_RESCUE_FUEL);
  logEvent(state, `救起抛锚货船的船员：+${BEACON_RESCUE_SCORE} 分，获赠 ${BEACON_RESCUE_FUEL} 燃料`);
  state.banner = {
    text: `★ 救援成功：+${BEACON_RESCUE_SCORE} 分`,
    sub: `获救船员送来 ${BEACON_RESCUE_FUEL} 燃料表示感谢`,
    createdAt: state.time,
    until: state.time + 3.2,
  };
  state.beacon = null;
  state.event = null;
  scheduleNext(state);
  return true;
}

export function stormActive(state) {
  return !!state.event && state.event.kind === 'storm' && state.event.phase === 'active';
}

export function stormWarning(state) {
  return !!state.event && state.event.kind === 'storm' && state.event.phase === 'warn';
}

export function eventCountdown(state) {
  if (!state.event) return 0;
  if (state.event.kind === 'storm') {
    return Math.max(0, Math.ceil((state.event.phase === 'warn' ? state.event.warnUntil : state.event.until) - state.time));
  }
  if (state.event.kind === 'pirate') {
    return Math.max(0, Math.ceil(state.event.until - state.time));
  }
  if (state.event.kind === 'distress' && state.beacon) {
    return Math.max(0, state.beacon.expiresDay - state.day);
  }
  return 0;
}

export function pirateDistance(state) {
  if (!state.pirate) return null;
  return Math.round(distanceBetween(state.ship.x, state.ship.y, state.pirate.x, state.pirate.y));
}
