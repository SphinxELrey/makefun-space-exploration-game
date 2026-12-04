// state.js — the whole game state in one place: ship, chart, log, score.
// Nothing here draws or listens; it only holds numbers and lists.

export const WORLD = {
  width: 1280,
  height: 720,
  mapRadius: 5200,
  fuelMax: 100,
  hullMax: 100,
  thrustAccel: 190,
  maxSpeed: 360,
  drag: 0.12,
  coastDrag: 0.85,
  thrustFuelPerSecond: 5.5,
  scanFuelCost: 3,
  scanRange: 190,
  collectRange: 170,
  dockRange: 150,
  daySeconds: 20,
  missionDays: 30,
  stationRefuelRate: 30,
  outpostRefuelCost: 120,
};

export const FUEL_BANDS = { low: 25, critical: 12 };

export function createInitialState() {
  return {
    mode: 'play', // play | summary | gameover
    paused: false,
    muted: false,
    showHelp: true,
    seed: 20261204,
    time: 0,
    day: 1,
    dayClock: 0,
    score: 0,          // banked score, safe at the station
    cargoValue: 0,     // unbanked resources aboard
    cargoUnits: 0,
    discoveries: 0,
    planetsScanned: 0,
    planetsTotal: 0,
    distanceFlown: 0,
    scansDone: 0,
    ship: {
      x: 150, y: 60, vx: 0, vy: 0, angle: -Math.PI / 2,
      fuel: WORLD.fuelMax, fuelMax: WORLD.fuelMax, hull: WORLD.hullMax,
      thrusting: false, thrustDir: 0, thrustRamp: 0,
      invulnerableUntil: 0, drifting: false, driftClock: 0,
    },
    // v3 — 合同、改装、事件、辐射带。
    contracts: { offered: null, active: null, completed: 0, earned: 0 },
    upgrades: { tank: false, scanner: false, shield: false },
    shieldCharge: 0,
    event: null,       // 随机事件 {kind, phase, ...}
    nextEventDay: 4,   // 下一次随机事件到来的航行日
    pirate: null,      // 追击中的海盗船 {x, y, vx, vy, hitAt}
    beacon: null,      // 求救信标 {x, y, expiresDay}
    inRadiation: false,
    camera: { x: 0, y: 0 },
    chart: null,       // built by starmap.js: planets, station, outposts, belt, nebulae, stars
    target: null,      // planet id the pilot clicked
    waypoint: null,    // {x, y} clicked empty space
    scan: null,        // active scan {planetId, startedAt, duration}
    collect: null,     // active collection {planetId, startedAt, duration}
    dockedAt: null,    // 'station' | outpost id while docked
    shopOpen: false,   // v7 — 触屏商店面板开关（桌面端商店停靠即现，不用它）
    log: [],           // discovery log entries {day, kind, text}
    banner: null,      // big discovery banner {text, sub, until}
    toast: null,       // small hint line {text, until}
    particles: [],     // thrust sparks and scan motes
    trail: [],         // fading ship trail points
    flashes: [],       // damage / event flashes {until, color}
    // v5 — 分数明细：扫描 / 入库货物 / 救援 / 花费四项之和恒等于最终分
    // （合同奖励另由 contracts.earned 记），结算画面按这四项列明细。
    scoreParts: { scan: 0, cargo: 0, rescue: 0, spent: 0 },
    shakeUntil: 0,
    thrustLevel: 0,
    summary: null,     // filled when the expedition ends {reason, ...}
    gameOverReason: '',
    shotMode: 0,       // 0 = normal play, 1..4 = frozen screenshot scene
  };
}

export function addLogEntry(state, kind, text) {
  state.log.push({ day: state.day, kind, text });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

export function addScore(state, points, why) {
  state.score += points;
  if (why) addLogEntry(state, 'score', `+${points} 分 · ${why}`);
}

export function fuelPercent(state) {
  const max = state.ship.fuelMax || WORLD.fuelMax;
  return Math.max(0, state.ship.fuel) / max;
}

export function hullPercent(state) {
  return Math.max(0, state.ship.hull) / WORLD.hullMax;
}
