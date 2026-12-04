// hazard.js — 辐射带：高风险高回报的深空禁区。
// 以曙光站为圆心、半径 3600–4500 的环形带子，幽光、烬土、先民方碑三颗
// 外环行星都在带子里。带内船体每秒 -1.2，但扫描与采集收益 +50%。
// 带子画在星图里（紫红环带 + 小地图同心圆），进出都有日志与警告，
// HUD 里常驻一行辐射警告，进带等于在拿船体换分数。

import { distanceBetween } from './starmap.js';
import { logWarning, logEvent } from './log.js';
import { endExpedition, addShake } from './ship.js';

export const RADIATION_INNER = 3600;
export const RADIATION_OUTER = 4500;
export const RADIATION_HULL_PER_SECOND = 1.2;
export const RADIATION_BONUS = 1.5;

export function distanceFromStation(state, x, y) {
  return distanceBetween(x, y, 0, 0);
}

export function isInRadiationZone(x, y) {
  const d = distanceBetween(x, y, 0, 0);
  return d >= RADIATION_INNER && d <= RADIATION_OUTER;
}

export function isBodyInRadiationZone(body) {
  return isInRadiationZone(body.x, body.y);
}

// 每帧调用：进出带子记日志，带内持续扣船体。
export function updateHazard(state, dt) {
  if (state.mode !== 'play' || state.paused) return;
  const inside = isInRadiationZone(state.ship.x, state.ship.y);
  if (inside && !state.inRadiation) {
    state.inRadiation = true;
    logWarning(state, '进入辐射带！船体持续受损，扫描收益 +50%');
    state.toast = { text: '⚠ 辐射带：船体 -1.2/秒 · 扫描收益 +50%', until: state.time + 3 };
  } else if (!inside && state.inRadiation) {
    state.inRadiation = false;
    logEvent(state, '离开辐射带，船体停止受损');
  }
  if (inside) {
    state.ship.hull = Math.max(0, state.ship.hull - RADIATION_HULL_PER_SECOND * dt);
    if (Math.random() < dt * 0.5) {
      state.flashes.push({ until: state.time + 0.2, color: '190, 120, 255' });
      // v4 辐射灼伤：紫闪同时轻震一下，提醒船体在掉。
      addShake(state, 2);
    }
    if (state.ship.hull <= 0) {
      endExpedition(state, 'hull', '辐射带中船体损毁');
    }
  }
}

// 带内扫描/采集的收益倍率。
export function radiationBonusFor(body) {
  return body && isBodyInRadiationZone(body) ? RADIATION_BONUS : 1;
}
