// starmap.js — builds the star chart: planets, station, outposts, belt, nebula.
// The chart is fixed by seed, so every pilot flies the same map. Distance from
// the home station is the difficulty gradient: near is safe and poor, far is
// rich and dangerous.

import { mulberry32, rangeRandom, angleRandom } from './rng.js';

// Every planet is a place with a look, a story and a value. kind drives the
// drawing in render.js; tier drives the reward.
const PLANET_DEFS = [
  // inner ring — safe, small rewards
  { name: '青苔', sub: '苔原星', kind: 'moss', tier: 1, value: 90, radius: 46, dist: 620, color: '#7ec850', color2: '#3f7a2e' },
  { name: '琥珀丘', sub: '沙丘星', kind: 'dunes', tier: 1, value: 110, radius: 52, dist: 900, color: '#e8b34a', color2: '#9a6a1e' },
  { name: '镜海', sub: '海洋星', kind: 'ocean', tier: 1, value: 140, radius: 58, dist: 1150, color: '#3fa8e0', color2: '#14507e' },
  // middle ring — the belt crosses here; better pay
  { name: '潮汐', sub: '潮汐锁定星', kind: 'tide', tier: 2, value: 300, radius: 54, dist: 1500, color: '#45c8b8', color2: '#0d5a52' },
  { name: '铜环', sub: '环带巨行星', kind: 'ringed', tier: 2, value: 260, radius: 84, dist: 1750, color: '#d99a5b', color2: '#7e4a22' },
  { name: '熔炉', sub: '火山星', kind: 'lava', tier: 2, value: 320, radius: 56, dist: 2050, color: '#e2542e', color2: '#571505' },
  { name: '霜镜', sub: '冰原星', kind: 'ice', tier: 2, value: 300, radius: 60, dist: 2350, color: '#bfe6f2', color2: '#5d93ad' },
  { name: '蜂巢', sub: '蜂窝岩星', kind: 'hive', tier: 2, value: 380, radius: 50, dist: 2650, color: '#c9a86a', color2: '#6b4f1d' },
  // outer ring — deep space, big rewards, thin fuel margins
  { name: '晶簇', sub: '晶体星', kind: 'crystal', tier: 3, value: 620, radius: 54, dist: 3300, color: '#8ef2e2', color2: '#1d7a6e' },
  { name: '先民方碑', sub: '古代遗迹', kind: 'ruins', tier: 3, value: 850, radius: 66, dist: 3750, color: '#c9b896', color2: '#5d4f33' },
  { name: '幽光', sub: '荧光菌毯星', kind: 'glow', tier: 3, value: 700, radius: 48, dist: 4100, color: '#a58cff', color2: '#3d2a7a' },
  { name: '烬土', sub: '余烬星', kind: 'ember', tier: 3, value: 780, radius: 62, dist: 4450, color: '#e2723a', color2: '#33120a' },
  { name: '雾海', sub: '迷雾星', kind: 'mist', tier: 3, value: 720, radius: 56, dist: 4650, color: '#b8c8d8', color2: '#4a5a70' },
];

export function buildStarChart(seed) {
  const rng = mulberry32(seed);
  const planets = [];
  const usedAngles = [];
  PLANET_DEFS.forEach((def, i) => {
    // Spread planets around the station so no two sit on the same bearing.
    let angle = angleRandom(rng);
    let tries = 0;
    while (tries < 24 && usedAngles.some((a) => Math.abs(angularGap(a, angle)) < 0.42)) {
      angle = angleRandom(rng);
      tries++;
    }
    usedAngles.push(angle);
    const dist = def.dist + rangeRandom(rng, -90, 90);
    planets.push({
      id: `p${i}`,
      name: def.name,
      sub: def.sub,
      kind: def.kind,
      tier: def.tier,
      value: def.value,
      color: def.color,
      color2: def.color2,
      radius: def.radius,
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      angle,
      dist: Math.round(dist),
      scanned: false,
      collected: false,
      resource: resourceNameFor(def.kind),
      detailSeed: Math.floor(rng() * 100000),
    });
  });

  // The mystery signal: a drifting anomaly far out, worth the most.
  const anomalyAngle = angleRandom(rng);
  const anomaly = {
    id: 'anomaly',
    name: '幽灵信号',
    sub: '未知信号源',
    kind: 'anomaly',
    tier: 4,
    value: 1100,
    radius: 40,
    x: Math.cos(anomalyAngle) * 4900,
    y: Math.sin(anomalyAngle) * 4900,
    angle: anomalyAngle,
    dist: 4900,
    scanned: false,
    collected: false,
    resource: '未知信号',
    detailSeed: 777,
  };

  // Two refuel outposts: one mid-map, one deep. Refuel there costs score.
  const outposts = [
    { id: 'out1', name: '望角补给浮标', x: Math.cos(0.6) * 1900, y: Math.sin(0.6) * 1900, dist: 1900 },
    { id: 'out2', name: '远疆补给浮标', x: Math.cos(3.9) * 3600, y: Math.sin(3.9) * 3600, dist: 3600 },
  ];

  // Asteroid belt: a dangerous ring between the middle and outer planets.
  const asteroids = [];
  for (let i = 0; i < 46; i++) {
    const a = angleRandom(rng);
    const r = rangeRandom(rng, 2450, 3050);
    asteroids.push({
      x: Math.cos(a) * r,
      y: Math.sin(a) * r,
      radius: rangeRandom(rng, 9, 26),
      spin: rangeRandom(rng, -0.6, 0.6),
      seed: Math.floor(rng() * 100000),
    });
  }

  // Nebula clouds and background stars, fixed in world space.
  const nebulae = [];
  const nebulaHues = ['262, 80%, 60%', '190, 85%, 55%', '320, 70%, 60%', '25, 90%, 60%', '150, 70%, 50%'];
  for (let i = 0; i < 9; i++) {
    nebulae.push({
      x: rangeRandom(rng, -4800, 4800),
      y: rangeRandom(rng, -4800, 4800),
      radius: rangeRandom(rng, 700, 1500),
      hue: nebulaHues[i % nebulaHues.length],
    });
  }
  const stars = [];
  for (let i = 0; i < 520; i++) {
    stars.push({
      x: rangeRandom(rng, -5200, 5200),
      y: rangeRandom(rng, -5200, 5200),
      size: rangeRandom(rng, 0.6, 2.2),
      twinkle: rangeRandom(rng, 0, Math.PI * 2),
      layer: i % 3,
    });
  }

  return {
    station: { x: 0, y: 0, name: '曙光站', sub: '母港 · 免费加油与修理' },
    planets,
    anomaly,
    outposts,
    asteroids,
    nebulae,
    stars,
  };
}

function angularGap(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function resourceNameFor(kind) {
  const names = {
    moss: '苔原孢子', dunes: '琥珀沙晶', ocean: '深海藻油',
    ringed: '环带冰矿', lava: '熔岩铱矿', ice: '霜晶', hive: '蜂窝钛矿',
    crystal: '谐振水晶', ruins: '先民碑文', glow: '荧光菌丝',
    ember: '余烬核心', tide: '潮汐珊瑚', mist: '雾海氦-3', anomaly: '未知信号',
  };
  return names[kind] || '稀有矿物';
}

export function allBodies(chart) {
  return [...chart.planets, chart.anomaly];
}

export function findBodyById(chart, id) {
  if (id === 'anomaly') return chart.anomaly;
  return chart.planets.find((p) => p.id === id) || null;
}

export function distanceBetween(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

// Fuel a straight burn would need for a leg, in the same units as the gauge.
// v9 B线：210 → 60。三局无头实测（24 条航段）：每 45–73 距离烧 1 油，
// 中位约 55——站→潮汐（1493）烧 25、幽光（3945）烧 67、雾海（4575）
// 烧 91、幽灵信号（4022）烧 71；旧的 /210 把 1500 的航程报成 8 油，
// 不到实耗的三分之一，玩家按提示飞会半路断油。/60 报 1500→25、
// 4500→75，贴近实测中位，长途仍略乐观，提示行写的是“约需”。
export function fuelEstimateForLeg(distance) {
  return Math.ceil(distance / 60);
}
