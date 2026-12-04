// shots.js — deterministic screenshot scenes for ?shot=1..4.
// Each scene sets the whole state by hand (fixed positions, fuel, log, score)
// and freezes time, so a screenshot is a real render of the game's own code
// in a known, readable state. Normal play (no ?shot) never touches this.

import { buildStarChart, findBodyById } from './starmap.js';
import { addLogEntry } from './state.js';

export const SHOT_TIME = 2.4;

function seedLog(state, entries) {
  state.log = [];
  for (const [day, kind, text] of entries) {
    state.log.push({ day, kind, text });
  }
}

function markScanned(state, id, collected) {
  const body = findBodyById(state.chart, id);
  if (body) {
    body.scanned = true;
    body.collected = !!collected;
  }
}

function placeShip(state, x, y, angle, vx, vy, thrusting) {
  state.ship.x = x;
  state.ship.y = y;
  state.ship.angle = angle;
  state.ship.vx = vx || 0;
  state.ship.vy = vy || 0;
  state.ship.thrusting = !!thrusting;
}

function placeTrail(state, fromX, fromY, toX, toY, count) {
  state.trail = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    state.trail.push({
      x: fromX + (toX - fromX) * t,
      y: fromY + (toY - fromY) * t,
      life: 0.25 + 0.75 * t,
    });
  }
}

export function setupShotScene(state, shot) {
  state.shotMode = shot;
  state.showHelp = false;
  state.paused = false;
  state.chart = state.chart || buildStarChart(state.seed);
  state.time = SHOT_TIME;
  state.planetsTotal = state.chart.planets.length + 1;

  if (shot === 1) setupCoverScene(state);
  else if (shot === 2) setupCruiseScene(state);
  else if (shot === 3) setupDiscoveryScene(state);
  else if (shot === 4) setupSummaryScene(state);
  return state;
}

function setupCoverScene(state) {
  // v5 封面重摆：飞船是主角——满推冲向铜环巨行星（环带巨行星是全图
  // 最大的行星），尾焰 + 尾迹 + 速度线同框，船在画面左中、行星在右，
  // 顶部只有小字标题，什么都不挡船。已扫 3 处，第 4 处正是目标铜环。
  state.mode = 'play';
  state.day = 6;
  state.score = 1240;
  state.cargoValue = 320;
  state.cargoUnits = 2;
  state.discoveries = 4;
  state.planetsScanned = 4;
  state.scansDone = 4;
  state.distanceFlown = 48200;
  state.ship.fuel = 82;
  state.ship.hull = 100;
  markScanned(state, 'p0', true);
  markScanned(state, 'p1', true);
  markScanned(state, 'p2', false);
  // 铜环 p3 故意留作未扫描：航线正指着它，提示行也报它的距离。
  const ringed = findBodyById(state.chart, 'p3');
  placeShip(state, ringed.x - 340, ringed.y + 120, -0.34, 245, -87, true);
  // v4 手感可见：满推（尾焰最长、速度线拉满）+ 长尾迹。
  state.thrustLevel = 1;
  state.ship.thrustRamp = 1;
  placeTrail(state, ringed.x - 660, ringed.y + 233, ringed.x - 340, ringed.y + 120, 40);
  state.camera.x = ringed.x - 180;
  state.camera.y = ringed.y + 60;
  state.target = 'p3';
  seedLog(state, [
    [1, 'info', '测绘者号离开曙光站，远征开始'],
    [2, 'discovery', '发现 青苔（苔原星） · +100 分'],
    [3, 'resource', '采集 苔原孢子 · +90 分待结算'],
    [4, 'discovery', '发现 琥珀丘（沙丘星） · +100 分'],
    [5, 'discovery', '发现 镜海（海洋星） · +100 分'],
    [6, 'info', '航线已设定：前往铜环，燃料充足'],
  ]);
  state.banner = null;
  state.toast = null;
}

function setupCruiseScene(state) {
  // Mid-flight, v3: a pirate is chasing, a delivery contract is active, and
  // the ship already carries the scanner + shield upgrades.
  state.mode = 'play';
  state.day = 11;
  state.score = 2310;
  state.cargoValue = 580;
  state.cargoUnits = 3;
  state.discoveries = 6;
  state.planetsScanned = 6;
  state.scansDone = 6;
  state.distanceFlown = 118000;
  state.ship.fuel = 54;
  state.ship.hull = 88;
  state.upgrades = { tank: false, scanner: true, shield: true };
  state.shieldCharge = 1;
  state.contracts.active = {
    kind: 'delivery',
    title: '运送补给 → 霜镜',
    detail: '把补给箱送到霜镜（冰原星），靠近后按 E 交货',
    targetId: 'p5',
    targetName: '霜镜',
    need: 1,
    done: 0,
    reward: 330,
  };
  state.contracts.offered = null;
  const lava = findBodyById(state.chart, 'p4');
  state.pirate = { x: lava.x - 170, y: lava.y - 30, vx: 210, vy: 90, hitAt: -10 };
  state.event = { kind: 'pirate', phase: 'active', startedAt: SHOT_TIME - 6, until: SHOT_TIME + 6 };
  markScanned(state, 'p0', true);
  markScanned(state, 'p1', true);
  markScanned(state, 'p2', true);
  markScanned(state, 'p3', true);
  markScanned(state, 'p4', true);
  markScanned(state, 'p5', false);
  placeShip(state, lava.x - 260, lava.y - 140, 0.45, 190, 110, true);
  // v4 手感可见：满推（尾焰最长、速度线拉满）+ 刚撞完的余震。
  state.thrustLevel = 1;
  state.ship.thrustRamp = 1;
  state.shakeMag = 5;
  state.shakeUntil = SHOT_TIME + 0.3;
  placeTrail(state, lava.x - 620, lava.y - 330, lava.x - 260, lava.y - 140, 40);
  state.camera.x = lava.x - 120;
  state.camera.y = lava.y - 60;
  state.target = 'p5';
  state.scan = { planetId: 'p4', startedAt: SHOT_TIME - 0.8, duration: 1.4 };
  seedLog(state, [
    [6, 'discovery', '发现 铜环（环带巨行星） · +160 分'],
    [7, 'resource', '采集 环带冰矿 · +260 分待结算'],
    [8, 'warning', '撞上小行星！船体 -9（剩余 88）'],
    [9, 'discovery', '发现 熔炉（火山星） · +160 分'],
    [10, 'event', '接下合同：运送补给 → 霜镜（奖励 330 分）'],
    [11, 'warning', '海盗船从陨石后杀出，正在追击测绘者号！'],
  ]);
  state.banner = {
    text: '☠ 海盗伏击！',
    sub: '海盗船正在追击，撑过 12 秒或躲回曙光站——被撞会丢货损船体',
    createdAt: SHOT_TIME - 1.2,
    until: SHOT_TIME + 3.4,
  };
  state.toast = null;
}

function setupDiscoveryScene(state) {
  // Deep space climax, v3: solar storm overhead, inside the radiation belt,
  // a survey contract half done, big tank fitted.
  state.mode = 'play';
  state.day = 19;
  state.score = 4860;
  state.cargoValue = 1450;
  state.cargoUnits = 5;
  state.discoveries = 9;
  state.planetsScanned = 9;
  state.scansDone = 9;
  state.distanceFlown = 296000;
  state.ship.fuel = 18;
  state.ship.fuelMax = 150;
  state.ship.hull = 62;
  state.upgrades = { tank: true, scanner: false, shield: false };
  state.shieldCharge = 0;
  state.inRadiation = true;
  state.event = { kind: 'storm', phase: 'active', startedAt: SHOT_TIME - 4, warnUntil: SHOT_TIME - 4, until: SHOT_TIME + 6 };
  state.contracts.active = {
    kind: 'survey',
    title: '测绘任务：先民方碑 与 幽光',
    detail: '扫描 先民方碑 和 幽光（各按一次 E）',
    targetIds: ['p8', 'p9'],
    targetNames: ['先民方碑', '幽光'],
    need: 2,
    done: 1,
    reward: 380,
    scannedIds: ['p8'],
  };
  state.contracts.offered = null;
  for (const id of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']) markScanned(state, id, true);
  markScanned(state, 'p8', false);
  const ruins = findBodyById(state.chart, 'p8');
  // v5：飞船贴到扫描环边上（原来离行星太远，白船糊在亮星云里看不清），
  // 再拖一条短尾迹，船一眼就能找到。
  placeShip(state, ruins.x - 130, ruins.y + 60, -0.42, 40, -30, false);
  placeTrail(state, ruins.x - 420, ruins.y + 170, ruins.x - 130, ruins.y + 60, 24);
  state.camera.x = ruins.x - 60;
  state.camera.y = ruins.y + 20;
  state.target = 'anomaly';
  state.scan = { planetId: 'p8', startedAt: SHOT_TIME - 1.0, duration: 1.4 };
  state.banner = {
    text: '★ 发现：先民方碑',
    sub: '古代遗迹 · 先民碑文 · +310 分',
    createdAt: SHOT_TIME - 1.0,
    until: SHOT_TIME + 3.2,
  };
  seedLog(state, [
    [12, 'discovery', '发现 霜镜（冰原星） · +160 分'],
    [14, 'discovery', '发现 蜂巢（蜂窝岩星） · +160 分'],
    [15, 'warning', '小行星带穿行，船体受损（剩余 62）'],
    [17, 'discovery', '发现 晶簇（晶体星） · +220 分'],
    [18, 'event', '进入辐射带！船体持续受损，扫描收益 +50%'],
    [19, 'discovery', '发现 先民方碑（古代遗迹） · +310 分'],
    [19, 'warning', '太阳风暴来了！推进耗油翻倍，扫描仪失效'],
  ]);
  state.toast = { text: '燃料 18！回程先去远疆补给浮标，否则漂流求救', until: SHOT_TIME + 10 };
}

function setupSummaryScene(state) {
  // The expedition's end: the settlement panel with the full log behind it.
  // v5：结算数字严格自洽——扫描 2160（11 处发现按档位计分，方碑/幽光
  // 在辐射带内 ×1.5）+ 货物 1450 + 合同 1090 + 救援 150 − 花费 0 = 4850，
  // 与结算面板的分数明细逐行对得上。
  state.mode = 'summary';
  state.day = 24;
  state.score = 4850;
  state.cargoValue = 1450;
  state.cargoUnits = 5;
  state.discoveries = 11;
  state.planetsScanned = 11;
  state.scansDone = 11;
  state.distanceFlown = 412000;
  state.ship.fuel = 64;
  state.ship.hull = 71;
  state.upgrades = { tank: true, scanner: true, shield: true };
  state.shieldCharge = 1;
  state.contracts.completed = 3;
  state.contracts.earned = 1090;
  state.scoreParts = { scan: 2160, cargo: 1450, rescue: 150, spent: 0 };
  for (const id of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']) markScanned(state, id, true);
  markScanned(state, 'p10', false);
  placeShip(state, 150, 60, -Math.PI / 2, 0, 0, false);
  state.camera.x = 0;
  state.camera.y = 0;
  state.target = null;
  state.summary = {
    reason: 'returned',
    reasonText: '返航曙光站，远征完成',
    finalScore: 4850,
    cargoValue: 1450,
    lostCargo: 0,
    discoveries: 11,
    planetsScanned: 11,
    planetsTotal: 12,
    distanceFlown: 412000,
    days: 24,
    scansDone: 11,
  };
  seedLog(state, [
    [19, 'discovery', '发现 先民方碑（古代遗迹） · +310 分'],
    [20, 'discovery', '发现 幽光（荧光菌毯星） · +220 分'],
    [21, 'resource', '采集 荧光菌丝 · +700 分待结算'],
    [22, 'discovery', '发现 幽灵信号（未知信号源） · +280 分'],
    [23, 'event', '信号在重复一段素数序列——有人在等回答。'],
    [23, 'score', '合同完成：采集 荧光菌丝 回站 · +410 分'],
    [24, 'score', '返航结算：货物 1450 分已入库'],
  ]);
  state.banner = null;
  state.toast = null;
}
