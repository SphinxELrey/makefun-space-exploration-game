// upgrades.js — 飞船升级件：把分数花在船上，而不是只存在银行里。
// 停靠曙光站时按 1 / 2 / 3 购买，分数当场扣除，效果立刻生效：
// 大油箱把油箱从 100 升到 150，高级扫描仪看得更远还更省油，
// 能量护盾能替船体挡一次撞击（回站充能）。已购的改装列在船况面板里，
// 护盾充能时飞船外有一圈青色光环，截图里一眼就能看见。

import { WORLD } from './state.js';
import { logEvent } from './log.js';

export const UPGRADES = [
  {
    id: 'tank',
    key: '1',
    name: '大油箱',
    price: 300,
    desc: '油箱 100 → 150，飞得更远、回程更稳',
  },
  {
    id: 'scanner',
    key: '2',
    name: '高级扫描仪',
    price: 250,
    desc: '扫描距离 190 → 300，每次扫描只耗 1 燃料',
  },
  {
    id: 'shield',
    key: '3',
    name: '能量护盾',
    price: 400,
    desc: '挡一次撞击（小行星或海盗），回曙光站充能',
  },
];

export const TANK_FUEL_MAX = 150;
export const SCANNER_RANGE = 300;
export const SCANNER_FUEL_COST = 1;

export function effectiveFuelMax(state) {
  return state.upgrades.tank ? TANK_FUEL_MAX : WORLD.fuelMax;
}

export function effectiveScanRange(state) {
  return state.upgrades.scanner ? SCANNER_RANGE : WORLD.scanRange;
}

export function effectiveScanCost(state) {
  return state.upgrades.scanner ? SCANNER_FUEL_COST : WORLD.scanFuelCost;
}

export function buyUpgrade(state, id) {
  const item = UPGRADES.find((u) => u.id === id);
  if (!item) return false;
  if (state.dockedAt !== 'station') {
    state.toast = { text: '改装只能在曙光站船坞进行', until: state.time + 2 };
    return false;
  }
  if (state.upgrades[item.id]) {
    state.toast = { text: `${item.name}已经装过了`, until: state.time + 2 };
    return false;
  }
  if (state.score < item.price) {
    state.toast = { text: `分数不足：${item.name}要 ${item.price} 分（现有 ${state.score} 分）`, until: state.time + 2.5 };
    return false;
  }
  state.score -= item.price;
  state.scoreParts.spent += item.price; // v5 结算明细：改装花掉的分
  state.upgrades[item.id] = true;
  if (item.id === 'tank') {
    state.ship.fuelMax = TANK_FUEL_MAX;
  }
  if (item.id === 'shield') {
    state.shieldCharge = 1;
  }
  logEvent(state, `曙光站船坞装上${item.name}（-${item.price} 分）`);
  state.toast = { text: `已安装 ${item.name}！${item.desc}`, until: state.time + 3 };
  return true;
}

// 护盾挡一次撞击：有充能就消耗充能并返回 true，船体不受损。
export function tryBlockHit(state) {
  if (!state.upgrades.shield || state.shieldCharge <= 0) return false;
  state.shieldCharge = 0;
  state.flashes.push({ until: state.time + 0.4, color: '80, 200, 255' });
  return true;
}

export function rechargeShield(state) {
  if (state.upgrades.shield && state.shieldCharge <= 0) {
    state.shieldCharge = 1;
    logEvent(state, '能量护盾已在曙光站充能完毕');
  }
}

export function ownedUpgradeNames(state) {
  return UPGRADES.filter((u) => state.upgrades[u.id]).map((u) => u.name);
}
