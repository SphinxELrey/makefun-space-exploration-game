// contracts.js — 曙光站合同任务链：测绘者号的饭碗。
// 停靠曙光站时按 T 接受站里开出的合同；完成拿分数奖励，立刻开出下一份。
// 三种合同：送货（飞到指定行星按 E 交货）、测绘（扫描两颗指定行星）、
// 采集（采下指定行星的资源并带回曙光站结算）。合同进度、目标与奖励全都
// 画在 HUD 的合同面板上，目标行星在星图里有金色标记。

import { findBodyById } from './starmap.js';
import { logEvent, logDiscovery } from './log.js';
import { addShake, spawnBurst } from './ship.js';
import { playContractFanfare } from './audio.js';

function pickUnfinishedPlanets(state, count, excludeId) {
  const pool = state.chart.planets.filter((p) => !p.collected && p.id !== excludeId);
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    const i = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(i, 1)[0]);
  }
  return picked;
}

function rewardForTier(tier) {
  return 220 + tier * 110;
}

export function offerContract(state) {
  // Never overwrite an offered or active contract.
  if (state.contracts.offered || state.contracts.active) return null;
  const roll = Math.random();
  let contract = null;
  if (roll < 0.4) {
    // 送货：把一箱补给送到指定行星，到了按 E 交货。
    const targets = pickUnfinishedPlanets(state, 1);
    if (targets.length === 0) return null;
    const target = targets[0];
    contract = {
      kind: 'delivery',
      title: `运送补给 → ${target.name}`,
      detail: `把补给箱送到${target.name}（${target.sub}），靠近后按 E 交货`,
      targetId: target.id,
      targetName: target.name,
      need: 1,
      done: 0,
      reward: rewardForTier(target.tier),
    };
  } else if (roll < 0.75) {
    // 测绘：扫描两颗指定行星。
    const targets = pickUnfinishedPlanets(state, 2);
    if (targets.length < 2) return null;
    contract = {
      kind: 'survey',
      title: `测绘任务：${targets[0].name} 与 ${targets[1].name}`,
      detail: `扫描 ${targets[0].name} 和 ${targets[1].name}（各按一次 E）`,
      targetIds: targets.map((p) => p.id),
      targetNames: targets.map((p) => p.name),
      need: 2,
      done: 0,
      reward: 380,
    };
  } else {
    // 采集：采下指定行星的资源，带回曙光站。
    const targets = pickUnfinishedPlanets(state, 1);
    if (targets.length === 0) return null;
    const target = targets[0];
    contract = {
      kind: 'haul',
      title: `采集 ${target.resource} 回站`,
      detail: `去${target.name}采集${target.resource}，然后返航曙光站结算`,
      targetId: target.id,
      targetName: target.name,
      need: 1,
      done: 0,
      reward: rewardForTier(target.tier) + 60,
      carried: false,
    };
  }
  state.contracts.offered = contract;
  return contract;
}

export function acceptContract(state) {
  if (state.dockedAt !== 'station') {
    state.toast = { text: '需停靠曙光站才能接合同', until: state.time + 2 };
    return false;
  }
  if (!state.contracts.offered) {
    state.toast = { text: '站里暂时没有新合同', until: state.time + 2 };
    return false;
  }
  if (state.contracts.active) {
    state.toast = { text: '先完成手头的合同再接新的', until: state.time + 2 };
    return false;
  }
  state.contracts.active = state.contracts.offered;
  state.contracts.offered = null;
  logEvent(state, `接下合同：${state.contracts.active.title}（奖励 ${state.contracts.active.reward} 分）`);
  state.toast = { text: `已接合同：${state.contracts.active.title}`, until: state.time + 3 };
  return true;
}

function completeContract(state) {
  const contract = state.contracts.active;
  if (!contract) return;
  state.score += contract.reward;
  state.contracts.completed += 1;
  state.contracts.earned += contract.reward;
  logDiscovery(state, `合同完成：${contract.title}`, `+${contract.reward} 分`);
  state.banner = {
    text: `★ 合同完成：${contract.title}`,
    sub: `奖励 +${contract.reward} 分 · 已完成 ${state.contracts.completed} 份合同`,
    createdAt: state.time,
    until: state.time + 3.4,
  };
  state.contracts.active = null;
  // v4 合同完成反馈：中震 + 金色爆点 + 金色闪光 + 四音琶音。
  addShake(state, 6);
  spawnBurst(state, state.ship.x, state.ship.y, '#ffd166', 24, 200);
  state.flashes.push({ until: state.time + 0.3, color: '255, 209, 102' });
  playContractFanfare();
  // The station always has more work: offer the next contract at once.
  offerContract(state);
}

// 送货：E 键靠近目标行星时调用；成功返回 true（这次 E 已被合同占用）。
export function tryDeliverContract(state, body) {
  const active = state.contracts.active;
  if (!active || active.kind !== 'delivery') return false;
  if (!body || body.id !== active.targetId) return false;
  active.done = 1;
  logEvent(state, `补给已送达${body.name}，签收完成`);
  completeContract(state);
  return true;
}

// 测绘：每次扫描完成时调用，命中合同目标就计一次进度。
export function onScanForContract(state, body) {
  const active = state.contracts.active;
  if (!active || active.kind !== 'survey' || !body) return;
  if (!active.targetIds.includes(body.id)) return;
  if (active.scannedIds && active.scannedIds.includes(body.id)) return;
  active.scannedIds = [...(active.scannedIds || []), body.id];
  active.done = active.scannedIds.length;
  logEvent(state, `合同测绘进度 ${active.done}/${active.need}：${body.name} 已扫描`);
  if (active.done >= active.need) completeContract(state);
}

// 采集：采下合同目标行星的资源时调用，标记“已带上船”。
export function onCollectForContract(state, body) {
  const active = state.contracts.active;
  if (!active || active.kind !== 'haul' || !body) return;
  if (body.id !== active.targetId) return;
  active.carried = true;
  active.done = 1;
  logEvent(state, `${body.resource}已装船，带回曙光站结算合同`);
}

// 采集合同：停靠曙光站且货物在船上时结算。
export function onDockStationForContract(state) {
  const active = state.contracts.active;
  if (!active || active.kind !== 'haul') return;
  if (!active.carried) return;
  logEvent(state, `${active.targetName}的${active.title.replace('采集 ', '').replace(' 回站', '')}已入库`);
  completeContract(state);
}

// 合同目标行星（金色标记用）；测绘合同取第一个未扫描的目标。
export function contractTargetBody(state) {
  const active = state.contracts.active;
  if (!active) return null;
  if (active.kind === 'survey') {
    const remaining = active.targetIds.filter((id) => !(active.scannedIds || []).includes(id));
    return remaining.length > 0 ? findBodyById(state.chart, remaining[0]) : null;
  }
  return active.targetId ? findBodyById(state.chart, active.targetId) : null;
}

export function contractProgressText(state) {
  const active = state.contracts.active;
  if (!active) return '';
  return `${active.done}/${active.need}`;
}
