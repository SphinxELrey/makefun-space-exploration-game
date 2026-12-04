// scan.js — scanning and collecting: the moment a place answers back.
// Press E near a body to scan it; press E again to land and collect its
// resource. A scan costs fuel, so every scan is a small bet.

import { WORLD } from './state.js';
import { distanceBetween, findBodyById } from './starmap.js';
import { logDiscovery, logResourceCollected, logWarning, logEvent, logBanked } from './log.js';
import { playScanPing, playDiscoveryChime, playCollectClink, playScanSuccess, playCollectDing } from './audio.js';
import { bankCargoAtStation, endExpedition, addShake, spawnBurst } from './ship.js';
import { tryRescueBeacon, stormActive } from './events.js';
import { tryDeliverContract, onScanForContract, onCollectForContract } from './contracts.js';
import { effectiveScanRange, effectiveScanCost } from './upgrades.js';
import { radiationBonusFor } from './hazard.js';

export function nearestBodyInRange(state, range) {
  let best = null;
  let bestDist = range;
  for (const body of [...state.chart.planets, state.chart.anomaly]) {
    const d = distanceBetween(state.ship.x, state.ship.y, body.x, body.y) - body.radius;
    if (d < bestDist) {
      bestDist = d;
      best = body;
    }
  }
  return best;
}

export function startScan(state) {
  if (state.mode !== 'play' || state.paused) return false;
  if (state.scan || state.collect) return false;
  // E does double duty in v3: rescue a distress beacon first, then deliver
  // a contract shipment, then the usual scan / collect.
  if (tryRescueBeacon(state)) return true;
  const body = nearestBodyInRange(state, effectiveScanRange(state));
  if (body && tryDeliverContract(state, body)) return true;
  if (!body) {
    state.toast = { text: '附近没有可扫描的天体，靠近行星再按 E', until: state.time + 2 };
    return false;
  }
  if (stormActive(state)) {
    state.toast = { text: '太阳风暴中扫描仪失效，等风暴过去', until: state.time + 2 };
    return false;
  }
  if (body.scanned && !body.collected) {
    return startCollect(state, body);
  }
  if (body.scanned && body.collected) {
    state.toast = { text: `${body.name} 已采集完毕`, until: state.time + 2 };
    return false;
  }
  const scanCost = effectiveScanCost(state);
  if (state.ship.fuel < scanCost) {
    state.toast = { text: '燃料不足，无法扫描', until: state.time + 2 };
    return false;
  }
  state.ship.fuel -= scanCost;
  state.scan = { planetId: body.id, startedAt: state.time, duration: 1.4 };
  playScanPing();
  return true;
}

export function startCollect(state, body) {
  if (state.ship.fuel < 2) {
    state.toast = { text: '燃料不足，无法登陆采集', until: state.time + 2 };
    return false;
  }
  state.collect = { planetId: body.id, startedAt: state.time, duration: 1.1 };
  playCollectClink();
  return true;
}

export function updateScanAndCollect(state) {
  if (state.scan) {
    const body = findBodyById(state.chart, state.scan.planetId);
    if (state.time - state.scan.startedAt >= state.scan.duration) {
      state.scan = null;
      if (body) completeScan(state, body);
    }
  }
  if (state.collect) {
    const body = findBodyById(state.chart, state.collect.planetId);
    if (state.time - state.collect.startedAt >= state.collect.duration) {
      state.collect = null;
      if (body) completeCollect(state, body);
    }
  }
}

function completeScan(state, body) {
  body.scanned = true;
  state.discoveries += 1;
  state.planetsScanned += 1;
  state.scansDone += 1;
  // Radiation-belt planets pay +50%: hull risk for score.
  const bonus = radiationBonusFor(body);
  const discoveryPoints = Math.round((40 + body.tier * 60) * bonus);
  state.score += discoveryPoints;
  state.scoreParts.scan += discoveryPoints; // v5 结算明细：扫描发现分
  const flavor = discoveryFlavor(body);
  logDiscovery(state, `${body.name}（${body.sub}）`, `+${discoveryPoints} 分${bonus > 1 ? '（辐射带 +50%）' : ''}`);
  logEvent(state, flavor);
  onScanForContract(state, body);
  state.banner = {
    text: `★ 发现：${body.name}`,
    sub: `${body.sub} · ${body.resource} · +${discoveryPoints} 分`,
    createdAt: state.time,
    until: state.time + 3.2,
  };
  spawnScanMotes(state, body);
  // v4 扫描成功反馈：轻震一下 + 一圈绿光爆点 + 成功音。
  addShake(state, 3);
  spawnBurst(state, body.x, body.y, '#8ef2c8', 12, 100);
  playScanSuccess();
  playDiscoveryChime();
}

function completeCollect(state, body) {
  body.collected = true;
  const bonus = radiationBonusFor(body);
  const value = Math.round(body.value * bonus);
  state.cargoValue += value;
  state.cargoUnits += 1;
  logResourceCollected(state, body.resource, value);
  onCollectForContract(state, body);
  state.toast = { text: `已采集 ${body.resource}（${value} 分${bonus > 1 ? '，辐射带 +50%' : ''}），返航曙光站结算`, until: state.time + 3 };
  // v4 采集反馈：轻震 + 金色爆点 + 入舱叮咚。
  addShake(state, 2);
  spawnBurst(state, state.ship.x, state.ship.y, '#ffd166', 10, 110);
  playCollectDing();
}

function discoveryFlavor(body) {
  const lines = {
    moss: '苔原下孢子发光，像会呼吸的地毯。',
    dunes: '沙丘埋着琥珀沙晶，风吹叮当作响。',
    ocean: '镜面海水下，藻油聚成金色暗流。',
    ringed: '环带亿万冰粒，阳光穿过像碎钻。',
    lava: '熔岩河在裂谷流动，铱矿河床结晶。',
    ice: '冰原深处空洞回响，霜晶裂缝生长。',
    hive: '蜂窝岩洞纵横，钛矿嵌满每面墙。',
    crystal: '水晶林同频振动，仿佛互相交谈。',
    ruins: '先民方碑刻着星图，比我们的更完整。',
    glow: '整片菌毯同时亮起，像星球在眨眼。',
    ember: '余烬核心仍在发热，灰烬藏着能量。',
    tide: '一面永昼一面永夜，晨昏线上的珊瑚随潮汐开合。',
    mist: '浓雾终年不散，云海下透出微光，像星球在雾里呼吸。',
    anomaly: '信号重复素数序列，有人在等回答。',
  };
  return lines[body.kind] || '这里有些东西值得记录下来。';
}

function spawnScanMotes(state, body) {
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    state.particles.push({
      x: body.x + Math.cos(a) * body.radius,
      y: body.y + Math.sin(a) * body.radius,
      vx: Math.cos(a) * 60,
      vy: Math.sin(a) * 60,
      life: 0.9,
      decay: 1.1,
      size: 2.5,
      color: '#8ef2c8',
    });
  }
}

// E near the station banks cargo and, with R, ends the expedition.
export function tryBankAndReturn(state) {
  if (state.dockedAt !== 'station') {
    state.toast = { text: '需停靠曙光站才能结算返航', until: state.time + 2 };
    return false;
  }
  const banked = bankCargoAtStation(state);
  if (banked > 0) logBanked(state, banked);
  endExpedition(state, 'returned', '返航曙光站，远征完成');
  return true;
}

export function scanProgress(state) {
  if (!state.scan) return 0;
  return Math.min(1, (state.time - state.scan.startedAt) / state.scan.duration);
}

export function collectProgress(state) {
  if (!state.collect) return 0;
  return Math.min(1, (state.time - state.collect.startedAt) / state.collect.duration);
}

export function nearestUnscannedHint(state) {
  let best = null;
  let bestDist = Infinity;
  for (const body of [...state.chart.planets, state.chart.anomaly]) {
    if (body.scanned) continue;
    const d = distanceBetween(state.ship.x, state.ship.y, body.x, body.y);
    if (d < bestDist) {
      bestDist = d;
      best = body;
    }
  }
  return best ? { body: best, dist: Math.round(bestDist) } : null;
}
