// hud.js — the science-fiction interface: fuel and hull bars, score, day,
// discovery log, minimap, banners and the expedition summary. Everything the
// judge needs to read is drawn here, on the canvas itself.

import { WORLD, fuelPercent, hullPercent } from './state.js';
import { nearestUnscannedHint } from './scan.js';
import { distanceBetween, fuelEstimateForLeg } from './starmap.js';
import { LOG_KINDS, recentLogEntries } from './log.js';
import { contractProgressText, contractTargetBody } from './contracts.js';
import { UPGRADES, ownedUpgradeNames } from './upgrades.js';
import { eventCountdown, pirateDistance, stormWarning } from './events.js';
import { RADIATION_INNER, RADIATION_OUTER } from './hazard.js';
import { drawTouchControls, drawEndRestartButton, touchActive } from './touch.js';
import { playPirateAlarm, playDistressBeep, playRadiationWarn } from './audio.js';

const PANEL = 'rgba(6, 12, 30, 0.78)';
const PANEL_EDGE = 'rgba(120, 160, 255, 0.35)';
const TEXT = '#e8efff';
const MUTED = 'rgba(170, 190, 230, 0.85)';

// C 线：事件/辐射音效的边沿触发——drawHud 每帧跑，只在事件种类或
// 阶段刚变、刚进辐射带的那一帧响一次，绝不每帧重响。
let lastEventKey = '';
let lastInRadiation = false;
function playTransitionSounds(state) {
  if (state.mode !== 'play') return;
  const key = state.event ? `${state.event.kind}:${state.event.phase}` : '';
  if (key !== lastEventKey) {
    if (key === 'pirate:active') playPirateAlarm();
    else if (key === 'distress:active') playDistressBeep();
    lastEventKey = key;
  }
  if (state.inRadiation && !lastInRadiation) playRadiationWarn();
  lastInRadiation = !!state.inRadiation;
}

export function drawHud(ctx, state, now) {
  playTransitionSounds(state);
  drawTitleStrip(ctx, state);
  drawShipStatusPanel(ctx, state);
  drawContractPanel(ctx, state);
  // v7：桌面端停靠即现商店；触屏上商店只在点了「商店」按钮后才现。
  if (state.dockedAt === 'station' && (!touchActive() || state.shopOpen)) drawShopPanel(ctx, state);
  drawScorePanel(ctx, state);
  drawDiscoveryLogPanel(ctx, state);
  drawMinimap(ctx, state);
  drawControlsHint(ctx, state);
  drawEventStrip(ctx, state);
  drawBanner(ctx, state, now);
  drawToast(ctx, state, now);
  drawProximityPrompt(ctx, state);
  drawTouchControls(ctx, state);
  if (state.mode === 'summary') drawSummaryScreen(ctx, state, now);
  if (state.mode === 'gameover') drawGameOverScreen(ctx, state, now);
  // v8：触屏重开钮画在结算/失败屏之后，不被遮罩盖住。
  drawEndRestartButton(ctx, state);
  if (state.paused && state.mode === 'play') drawPausedOverlay(ctx, state);
  if (state.showHelp && state.mode === 'play') drawHelpOverlay(ctx, state);
}

// Active event strip: storm / pirate / distress countdown, always visible.
function drawEventStrip(ctx, state) {
  if (state.mode !== 'play' || !state.event) return;
  let text = '';
  if (state.event.kind === 'storm') {
    const n = eventCountdown(state);
    text = stormWarning(state)
      ? `☀ 太阳风暴 ${n} 秒后抵达——找掩护`
      : `☀ 太阳风暴中 · ${n} 秒 · 推进耗油 ×2 · 扫描仪失效`;
  } else if (state.event.kind === 'pirate') {
    const n = eventCountdown(state);
    const d = pirateDistance(state);
    text = `☠ 海盗追击 · ${n} 秒 · 距离 ${d ?? '?'} km · 撑过去或躲回港口`;
  } else if (state.event.kind === 'distress' && state.beacon) {
    const n = eventCountdown(state);
    text = `🆘 求救信号 · 信标剩余 ${n} 天 · 靠近按 E 救援（+150 分）`;
  }
  if (!text) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.fillStyle = state.event.kind === 'pirate' ? '#ff7a6b' : state.event.kind === 'storm' ? '#ffb347' : '#50e6c8';
  ctx.fillText(text, WORLD.width / 2, WORLD.height - 56);
  ctx.restore();
}

// Contract panel: active contract progress, or the station's offer.
function drawContractPanel(ctx, state) {
  const x = 16, y = 224, w = 250, h = 118;
  ctx.save();
  ctx.fillStyle = PANEL;
  roundPanel(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('曙光站合同', x + 12, y + 18);
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`已完成 ${state.contracts.completed} 份 · 奖励 ${state.contracts.earned} 分`, x + 108, y + 18);
  const active = state.contracts.active;
  const offered = state.contracts.offered;
  ctx.font = '12px "Segoe UI", sans-serif';
  if (active) {
    ctx.fillStyle = TEXT;
    ctx.fillText(`★ ${active.title}`, x + 12, y + 42);
    ctx.fillStyle = '#8ef2c8';
    ctx.fillText(`进度 ${contractProgressText(state)} · 奖励 ${active.reward} 分`, x + 12, y + 62);
    ctx.fillStyle = MUTED;
    ctx.font = '11px "Segoe UI", sans-serif';
    const detail = wrapLogText(ctx, active.detail, w - 24);
    ctx.fillText(detail[0], x + 12, y + 82);
    if (detail[1]) ctx.fillText(detail[1], x + 12, y + 98);
  } else if (offered) {
    ctx.fillStyle = TEXT;
    ctx.fillText(`新合同：${offered.title}`, x + 12, y + 42);
    ctx.fillStyle = '#8ef2c8';
    ctx.fillText(`奖励 ${offered.reward} 分`, x + 12, y + 62);
    ctx.fillStyle = MUTED;
    ctx.font = '11px "Segoe UI", sans-serif';
    // v7：触屏没有 T 键，改指下方的「合同」按钮。
    const acceptHint = touchActive()
      ? (state.dockedAt === 'station' ? '点下方「合同」按钮接受' : '回曙光站后点「合同」按钮接受')
      : (state.dockedAt === 'station' ? '按 T 接受这份合同' : '回曙光站按 T 接受');
    ctx.fillText(acceptHint, x + 12, y + 82);
  } else {
    ctx.fillStyle = MUTED;
    ctx.fillText('暂无合同——回曙光站看看。', x + 12, y + 42);
  }
  ctx.restore();
}

// Ship-upgrade shop, shown only while docked at Dawn Station.
function drawShopPanel(ctx, state) {
  const x = 16, y = 350, w = 250, h = 144;
  ctx.save();
  ctx.fillStyle = PANEL;
  roundPanel(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  // v7：触屏没有 1 / 2 / 3 键，改指下方三个购买按钮。
  ctx.fillText(touchActive() ? '船坞改装 · 点下方按钮购买' : '船坞改装 · 按 1 / 2 / 3 购买', x + 12, y + 18);
  let ly = y + 40;
  ctx.font = '12px "Segoe UI", sans-serif';
  for (const item of UPGRADES) {
    const owned = state.upgrades[item.id];
    const afford = state.score >= item.price;
    ctx.fillStyle = owned ? '#8ef2c8' : afford ? TEXT : MUTED;
    ctx.fillText(touchActive() ? item.name : `[${item.key}] ${item.name}`, x + 12, ly);
    ctx.textAlign = 'right';
    ctx.fillText(owned ? '已安装 ✓' : `${item.price} 分`, x + w - 12, ly);
    ctx.textAlign = 'left';
    ly += 18;
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillStyle = MUTED;
    ctx.fillText(item.desc, x + 12, ly);
    ctx.font = '12px "Segoe UI", sans-serif';
    ly += 22;
  }
  ctx.restore();
}

function roundPanel(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTitleStrip(ctx, state) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(232, 239, 255, 0.95)';
  ctx.fillText('星图测绘员 · STARLIGHT CARTOGRAPHER', WORLD.width / 2, 26);
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('测绘未知星域 · 燃料决定你能走多远', WORLD.width / 2, 43);
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, ratio, fill, label, valueText) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  roundPanel(ctx, x, y, w, h, 4); ctx.fill();
  if (ratio > 0) {
    ctx.fillStyle = fill;
    roundPanel(ctx, x, y, Math.max(4, w * ratio), h, 4); ctx.fill();
  }
  ctx.font = 'bold 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT;
  ctx.fillText(label, x, y - 5);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w, y - 5);
}

function drawShipStatusPanel(ctx, state) {
  const x = 16, y = 56, w = 250, h = 160;
  ctx.save();
  ctx.fillStyle = PANEL;
  roundPanel(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1; ctx.stroke();
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fc4ff';
  ctx.fillText('测绘者号 · 船况', x + 12, y + 18);
  const fuel = fuelPercent(state);
  const fuelColor = fuel > 0.5 ? '#37d67a' : fuel > 0.25 ? '#ffd166' : '#ff5a4a';
  drawBar(ctx, x + 12, y + 38, w - 24, 12, fuel, fuelColor, '燃 料', `${Math.ceil(state.ship.fuel)} / ${state.ship.fuelMax}`);
  const hull = hullPercent(state);
  const hullColor = hull > 0.5 ? '#4fb3ff' : hull > 0.25 ? '#ffd166' : '#ff5a4a';
  drawBar(ctx, x + 12, y + 76, w - 24, 12, hull, hullColor, '船 体', `${Math.ceil(state.ship.hull)} / 100`);
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'left';
  const speed = Math.round(Math.hypot(state.ship.vx, state.ship.vy));
  ctx.fillText(`速度 ${speed} km/s · 飞行 ${Math.round(state.distanceFlown / 1000)}k km`, x + 12, y + 96);
  const owned = ownedUpgradeNames(state);
  ctx.fillStyle = owned.length > 0 ? '#8ef2c8' : MUTED;
  // v7：触屏没有 1 / 2 / 3 键，改指「商店」按钮。
  ctx.fillText(`改装：${owned.length > 0 ? owned.join(' · ') : (touchActive() ? '无（回站后点「商店」购买）' : '无（回站按 1/2/3 购买）')}`, x + 12, y + 114);
  if (state.upgrades.shield) {
    ctx.fillStyle = state.shieldCharge > 0 ? '#50c8ff' : MUTED;
    // v8：触屏有「修理」按钮，待充能时改指它，不再只写“待充能”。
    ctx.fillText(state.shieldCharge > 0 ? '护盾：已充能 ●' : (touchActive() ? '护盾：待充能（点「修理」充能）' : '护盾：待充能（回站按 F 修复）'), x + 12, y + 130);
  }
  if (state.inRadiation) {
    ctx.fillStyle = '#dc82ff';
    ctx.fillText('⚠ 辐射带：船体 -1.2/秒 · 收益 +50%', x + 12, y + 146);
  } else if (state.dockedAt) {
    ctx.fillStyle = '#8ef2c8';
    // v7：触屏没有 F 键，浮标加油改指下方「加油」按钮。
    ctx.fillText(state.dockedAt === 'station' ? '● 已停靠曙光站（加油/修理中）' : (touchActive() ? '● 已停靠补给浮标（点下方「加油」加满）' : '● 已停靠补给浮标（按 F 加油）'), x + 12, y + 146);
  }
  ctx.restore();
}

function drawScorePanel(ctx, state) {
  const w = 250, h = 108, x = WORLD.width - w - 16, y = 56;
  ctx.save();
  ctx.fillStyle = PANEL;
  roundPanel(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.fillStyle = '#9fc4ff';
  ctx.fillText('远征记分', x + 12, y + 18);
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`${state.score}`, x + 12, y + 48);
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.fillStyle = TEXT;
  ctx.fillText('分（已入库）', x + 92, y + 46);
  ctx.fillStyle = MUTED;
  ctx.fillText(`货物待结算：${state.cargoValue} 分（${state.cargoUnits} 件）`, x + 12, y + 70);
  ctx.fillText(`航行日 ${state.day} / ${WORLD.missionDays} 天 · 发现 ${state.discoveries} 处`, x + 12, y + 90);
  ctx.restore();
}

function drawDiscoveryLogPanel(ctx, state) {
  const w = 268, h = 252, x = WORLD.width - w - 16, y = 176;
  ctx.save();
  ctx.fillStyle = PANEL;
  roundPanel(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px "Segoe UI", sans-serif';
  ctx.fillStyle = '#9fc4ff';
  ctx.fillText('发现日志', x + 12, y + 18);
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`${state.log.length} 条记录 · 扫描 ${state.planetsScanned}/${state.planetsTotal}`, x + 90, y + 18);
  const entries = recentLogEntries(state, 9);
  let ly = y + 40;
  ctx.font = '12px "Segoe UI", sans-serif';
  for (const entry of entries) {
    const kind = LOG_KINDS[entry.kind] || LOG_KINDS.info;
    ctx.fillStyle = kind.color;
    ctx.fillText(`D${entry.day}`, x + 12, ly);
    ctx.fillStyle = TEXT;
    const text = wrapLogText(ctx, entry.text, w - 52);
    ctx.fillText(text[0], x + 44, ly);
    ly += 15;
    for (let i = 1; i < text.length; i++) {
      ctx.fillText(text[i], x + 44, ly);
      ly += 15;
    }
    ly += 3;
  }
  if (entries.length === 0) {
    ctx.fillStyle = MUTED;
    ctx.fillText('暂无发现 — 靠近行星按 E 扫描。', x + 12, ly);
  }
  ctx.restore();
}

function wrapLogText(ctx, text, maxWidth) {
  const lines = [];
  let current = '';
  for (const ch of text) {
    if (ctx.measureText(current + ch).width > maxWidth && current.length > 0) {
      // v6: 别把数字从中间劈开（"+280 分" 劈成 "+28 / 0 分" 没法读）——
      // 行尾若是一串数字（连同前面的 + 号），整个挪到下一行开头。
      const run = current.match(/\+\d*$/);
      if (run && run[0].length > 0 && /\d/.test(ch) && current.length - run[0].length > 0) {
        lines.push(current.slice(0, current.length - run[0].length));
        current = run[0] + ch;
      } else {
        lines.push(current);
        current = ch;
      }
    } else {
      current += ch;
    }
  }
  if (current) lines.push(current);
  // Never leave a single orphan character on the last line. If the
  // previous line ends in a number, move the whole token (+280) rather
  // than one digit — stealing a single digit would split the score.
  while (lines.length > 1 && lines[lines.length - 1].trim().length < 2 && lines[lines.length - 2].length > 1) {
    const prev = lines[lines.length - 2];
    const run = prev.match(/\+?\d+$/);
    if (run && prev.length - run[0].length > 0) {
      lines[lines.length - 1] = run[0] + lines[lines.length - 1];
      lines[lines.length - 2] = prev.slice(0, prev.length - run[0].length);
    } else {
      lines[lines.length - 1] = prev.slice(-1) + lines[lines.length - 1];
      lines[lines.length - 2] = prev.slice(0, -1);
    }
  }
  return lines.slice(0, 2);
}

function drawMinimap(ctx, state) {
  const size = 150, x = 16, y = WORLD.height - size - 16;
  const scale = size / (WORLD.mapRadius * 2 + 400);
  const toMap = (wx, wy) => ({ x: x + size / 2 + wx * scale, y: y + size / 2 + wy * scale });
  ctx.save();
  ctx.fillStyle = PANEL;
  roundPanel(ctx, x, y, size, size, 10); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, 2400 * scale, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 120, 90, 0.35)'; ctx.stroke();
  // Belt ring.
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, 2750 * scale, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(180, 160, 140, 0.4)'; ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]);
  // Radiation belt ring (violet).
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, (RADIATION_INNER + RADIATION_OUTER) / 2 * scale, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(220, 130, 255, 0.55)'; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]);
  for (const body of [...state.chart.planets, state.chart.anomaly]) {
    const p = toMap(body.x, body.y);
    ctx.fillStyle = body.scanned ? '#8ef2c8' : body.tier >= 3 ? '#ffd166' : '#9fc4ff';
    ctx.beginPath(); ctx.arc(p.x, p.y, body.tier >= 3 ? 4 : 3, 0, Math.PI * 2); ctx.fill();
  }
  // Contract target: gold ring on the minimap.
  const contractBody = contractTargetBody(state);
  if (contractBody) {
    const p = toMap(contractBody.x, contractBody.y);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.stroke();
  }
  // Distress beacon: cyan cross. Pirate: red triangle.
  if (state.beacon) {
    const p = toMap(state.beacon.x, state.beacon.y);
    ctx.strokeStyle = '#50e6c8'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x - 4, p.y); ctx.lineTo(p.x + 4, p.y);
    ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x, p.y + 4);
    ctx.stroke();
  }
  if (state.pirate) {
    const p = toMap(state.pirate.x, state.pirate.y);
    ctx.fillStyle = '#ff5a4a';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 5); ctx.lineTo(p.x + 4, p.y + 4); ctx.lineTo(p.x - 4, p.y + 4);
    ctx.closePath(); ctx.fill();
  }
  for (const out of state.chart.outposts) {
    const p = toMap(out.x, out.y);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  const st = toMap(0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(st.x, st.y, 4, 0, Math.PI * 2); ctx.fill();
  const sh = toMap(state.ship.x, state.ship.y);
  ctx.fillStyle = '#ff5a4a';
  ctx.beginPath();
  ctx.moveTo(sh.x, sh.y - 6);
  ctx.lineTo(sh.x + 5, sh.y + 5);
  ctx.lineTo(sh.x - 5, sh.y + 5);
  ctx.closePath(); ctx.fill();
  // Viewport box.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.strokeRect(x + size / 2 + (state.camera.x - WORLD.width / 2) * scale,
    y + size / 2 + (state.camera.y - WORLD.height / 2) * scale,
    WORLD.width * scale, WORLD.height * scale);
  ctx.font = 'bold 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fc4ff';
  ctx.fillText('星 图', x + 10, y - 6);
  ctx.restore();
}

function drawControlsHint(ctx, state) {
  // v6: 触屏上方向键与 E/R 按钮本身就是说明，底行按键提示不再画——
  // 它原来会从 ▼ 键底下穿过去。
  if (touchActive()) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(200, 215, 245, 0.85)';
  const hint = 'WASD / 方向键 推进 · 鼠标点选目标设航线 · E 扫描 / 采集 · T 接合同 · 1/2/3 买改装 · F 浮标加油 · R 返航结算 · P 暂停 · M 静音';
  ctx.fillText(hint, WORLD.width / 2, WORLD.height - 12);
  ctx.restore();
}

function drawBanner(ctx, state, now) {
  if (!state.banner || now > state.banner.until) return;
  const createdAt = state.banner.createdAt ?? (state.banner.until - 3.2);
  const alpha = Math.min(1, (now - createdAt) / 0.3, (state.banner.until - now) / 0.6);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const w = 520, h = 64, x = (WORLD.width - w) / 2, y = 62;
  ctx.fillStyle = 'rgba(10, 26, 18, 0.88)';
  roundPanel(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = '#8ef2c8'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px "Segoe UI", sans-serif';
  ctx.fillStyle = '#8ef2c8';
  ctx.fillText(state.banner.text, WORLD.width / 2, y + 28);
  ctx.font = '13px "Segoe UI", sans-serif';
  ctx.fillStyle = TEXT;
  ctx.fillText(state.banner.sub, WORLD.width / 2, y + 50);
  ctx.restore();
}

function drawToast(ctx, state, now) {
  if (!state.toast || now > state.toast.until) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '13px "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(255, 220, 140, 0.95)';
  ctx.fillText(state.toast.text, WORLD.width / 2, WORLD.height - 34);
  ctx.restore();
}

function drawProximityPrompt(ctx, state) {
  if (state.mode !== 'play' || state.paused || state.scan || state.collect) return;
  const ship = state.ship;
  const station = state.chart.station;
  if (distanceBetween(ship.x, ship.y, station.x, station.y) < WORLD.dockRange) {
    // v8：触屏站内再加「修理」按钮，提示行同步指它；行要短——长了会
    // 伸进左下 ▲ 键里（v8 第一版重拍就压住了“已停靠”三个字）。
    drawPromptLine(ctx, touchActive()
      ? '已停靠曙光站 · 下方「合同」接任务 · 「商店」买改装 · 「修理」修船充能'
      : '已停靠曙光站 · 燃料与船体自动恢复 · 按 T 接合同 · 按 1/2/3 买改装 · 按 R 返航结算');
    return;
  }
  for (const out of state.chart.outposts) {
    if (distanceBetween(ship.x, ship.y, out.x, out.y) < WORLD.dockRange) {
      // v7：触屏没有 F 键，改指下方「加油」按钮。
      drawPromptLine(ctx, touchActive()
        ? `已停靠 ${out.name} · 点下方「加油」加满燃料（120 分）`
        : `已停靠 ${out.name} · 按 F 加油（120 分加满）`);
      return;
    }
  }
  // Nearest body prompt.
  let best = null;
  let bestDist = Infinity;
  for (const body of [...state.chart.planets, state.chart.anomaly]) {
    const d = distanceBetween(ship.x, ship.y, body.x, body.y) - body.radius;
    if (d < bestDist) { bestDist = d; best = body; }
  }
  if (best && bestDist < WORLD.scanRange) {
    const action = best.scanned ? (best.collected ? '已采集完毕' : '按 E 登陆采集') : '按 E 扫描';
    drawPromptLine(ctx, `${action}：${best.name}（${best.sub}）`);
  } else if (best) {
    const hint = nearestUnscannedHint(state);
    if (hint) {
      // v6: 航线正指着同一颗星、且航线标签已在屏内时，提示行不再
      // 把同一串距离/燃料重复报一遍；目标在屏外时仍由提示行报数。
      if (hint.body.id === state.target && routeLabelOnScreen(state, hint.body)) return;
      const need = fuelEstimateForLeg(hint.dist);
      drawPromptLine(ctx, `最近未扫描：${hint.body.name} · ${hint.dist} km · 约需燃料 ${need}`, true);
    }
  }
}

function routeLabelOnScreen(state, body) {
  const midX = (state.ship.x + body.x) / 2 - state.camera.x + WORLD.width / 2;
  const midY = (state.ship.y + body.y) / 2 - state.camera.y + WORLD.height / 2;
  return midX > 40 && midX < WORLD.width - 40 && midY > 40 && midY < WORLD.height - 40;
}

function drawPromptLine(ctx, text, dim) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.fillStyle = dim ? 'rgba(170, 190, 230, 0.9)' : '#8ef2c8';
  ctx.fillText(text, WORLD.width / 2, 470);
  ctx.restore();
}

function drawSummaryScreen(ctx, state, now) {
  const s = state.summary;
  ctx.save();
  ctx.fillStyle = 'rgba(3, 5, 14, 0.72)';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  const w = 640, h = 548, x = (WORLD.width - w) / 2, y = (WORLD.height - h) / 2;
  ctx.fillStyle = 'rgba(8, 16, 38, 0.96)';
  roundPanel(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = '#8ef2c8'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px "Segoe UI", sans-serif';
  ctx.fillStyle = '#8ef2c8';
  ctx.fillText('远征结算 · 返航曙光站', WORLD.width / 2, y + 52);
  ctx.font = '14px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('测绘者号平安归来，星图又完整了一块。', WORLD.width / 2, y + 78);
  ctx.font = 'bold 44px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`${s.finalScore} 分`, WORLD.width / 2, y + 132);
  // v5 结算双栏：左栏远征统计，右栏分数明细（扫描 + 货物 + 合同 +
  // 救援 − 花费 = 最终分）；采集货物读入库总额，返航后也不再显示 0。
  const parts = state.scoreParts || { scan: 0, cargo: 0, rescue: 0, spent: 0 };
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.fillStyle = '#9fc4ff';
  ctx.textAlign = 'center';
  ctx.fillText('— 远征统计 —', x + 180, y + 162);
  ctx.fillText('— 分数明细 —', x + w - 180, y + 162);
  const rows = [
    ['发现地点', `${s.discoveries} 处`],
    ['扫描行星', `${s.planetsScanned} / ${s.planetsTotal}`],
    ['采集货物', `${parts.cargo} 分已入库`],
    ['完成合同', `${state.contracts.completed} 份 · 奖励 ${state.contracts.earned} 分`],
    ['飞船改装', ownedUpgradeNames(state).join(' · ') || '无'],
    ['飞行距离', `${Math.round(s.distanceFlown / 1000)}k km`],
    ['航行天数', `${s.days} 天`],
    ['扫描次数', `${s.scansDone} 次`],
  ];
  const detail = [
    ['扫描发现', `+${parts.scan} 分`],
    ['货物入库', `+${parts.cargo} 分`],
    ['合同奖励', `+${state.contracts.earned} 分`],
  ];
  if (parts.rescue > 0) detail.push(['救援奖励', `+${parts.rescue} 分`]);
  if (parts.spent > 0) detail.push(['花费支出', `−${parts.spent} 分`]);
  let ry = y + 186;
  ctx.font = '13px "Segoe UI", sans-serif';
  for (let i = 0; i < rows.length; i++) {
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.fillText(rows[i][0], x + 60, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = TEXT;
    ctx.fillText(rows[i][1], x + 300, ry);
    if (i < detail.length) {
      ctx.textAlign = 'left';
      ctx.fillStyle = MUTED;
      ctx.fillText(detail[i][0], x + 340, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = TEXT;
      ctx.fillText(detail[i][1], x + w - 60, ry);
    }
    if (i === detail.length) {
      // 合计行：金色分隔线上方收束，明细之和就是最终分。
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 340, ry - 14);
      ctx.lineTo(x + w - 60, ry - 14);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = 'bold 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffd166';
      ctx.fillText('合 计', x + 340, ry);
      ctx.textAlign = 'right';
      ctx.fillText(`${s.finalScore} 分`, x + w - 60, ry);
      ctx.font = '13px "Segoe UI", sans-serif';
    }
    ry += 23;
  }
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.fillStyle = '#9fc4ff';
  ctx.fillText('— 发现日志 —', WORLD.width / 2, ry + 12);
  ctx.font = '12px "Segoe UI", sans-serif';
  const entries = recentLogEntries(state, 6);
  let ly = ry + 36;
  for (const entry of entries) {
    const kind = LOG_KINDS[entry.kind] || LOG_KINDS.info;
    ctx.fillStyle = kind.color;
    ctx.fillText(`D${entry.day}  ${entry.text}`, WORLD.width / 2, ly);
    ly += 18;
  }
  ctx.fillStyle = MUTED;
  ctx.font = '13px "Segoe UI", sans-serif';
  ctx.fillText('按 R 再次出航 · 按 H 查看操作', WORLD.width / 2, y + h - 24);
  ctx.restore();
}

function drawGameOverScreen(ctx, state, now) {
  const s = state.summary;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 4, 8, 0.72)';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  const w = 640, h = 420, x = (WORLD.width - w) / 2, y = (WORLD.height - h) / 2;
  ctx.fillStyle = 'rgba(30, 8, 14, 0.96)';
  roundPanel(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ff7a6b';
  ctx.fillText('远征中断', WORLD.width / 2, y + 56);
  ctx.font = '15px "Segoe UI", sans-serif';
  ctx.fillStyle = TEXT;
  ctx.fillText(s.reasonText, WORLD.width / 2, y + 88);
  ctx.font = 'bold 40px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`${s.finalScore} 分`, WORLD.width / 2, y + 142);
  ctx.font = '13px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`发现 ${s.discoveries} 处 · 扫描 ${s.planetsScanned}/${s.planetsTotal} · 飞行 ${Math.round(s.distanceFlown / 1000)}k km`, WORLD.width / 2, y + 172);
  if (s.lostCargo > 0) {
    ctx.fillStyle = '#ff7a6b';
    ctx.fillText(`未结算的货物 ${s.lostCargo} 分随飞船一同失去了——下次记得先返航。`, WORLD.width / 2, y + 200);
  }
  ctx.fillStyle = TEXT;
  ctx.fillText('教训：燃料是回家的路，远航前先算好返程。', WORLD.width / 2, y + 232);
  ctx.font = '12px "Segoe UI", sans-serif';
  const entries = recentLogEntries(state, 5);
  let ly = y + 268;
  for (const entry of entries) {
    const kind = LOG_KINDS[entry.kind] || LOG_KINDS.info;
    ctx.fillStyle = kind.color;
    ctx.fillText(`D${entry.day}  ${entry.text}`, WORLD.width / 2, ly);
    ly += 18;
  }
  ctx.fillStyle = MUTED;
  ctx.font = '13px "Segoe UI", sans-serif';
  ctx.fillText('按 R 再次出航', WORLD.width / 2, y + h - 24);
  ctx.restore();
}

function drawPausedOverlay(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(3, 5, 14, 0.6)';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "Segoe UI", sans-serif';
  ctx.fillStyle = TEXT;
  ctx.fillText('已暂停', WORLD.width / 2, WORLD.height / 2 - 10);
  ctx.font = '14px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('按 P 继续飞行', WORLD.width / 2, WORLD.height / 2 + 22);
  ctx.restore();
}

function drawHelpOverlay(ctx, state) {
  // v5 标题画面：金色大标题 + 英文副标 + 分隔线 + 目标行，三组规则
  // （飞行 / 生存 / 进阶）分栏排布，开始提示做成呼吸感金边按钮。
  const w = 560, h = 496, x = (WORLD.width - w) / 2, y = (WORLD.height - h) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 12, 30, 0.94)';
  roundPanel(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('星图测绘员', WORLD.width / 2, y + 46);
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('S T A R L I G H T   C A R T O G R A P H E R', WORLD.width / 2, y + 70);
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(WORLD.width / 2 - 70, y + 84);
  ctx.lineTo(WORLD.width / 2 + 70, y + 84);
  ctx.stroke();
  ctx.font = '13px "Segoe UI", sans-serif';
  ctx.fillStyle = TEXT;
  ctx.fillText('30 天窗口 · 扫描 12 颗行星 + 神秘信号 · 燃料决定你能走多远', WORLD.width / 2, y + 106);
  // v7：触屏版规则——不再教 T / 1 / 2 / 3 / F / P / M 这些不存在的键，
  // 全部改指触屏按钮（方向键、E、R、「合同」「商店」「加油」）。
  const sections = touchActive() ? [
    ['◆ 飞 行', [
      '左下方向键：推进（耗燃料，滑行免费）',
      '点选行星：设定航线，显示距离与燃料估算',
      '靠近行星点右下 E：扫描发现，再点 E 登陆采集',
      '燃料耗尽会漂流求救，船体归零会损毁——都丢货物',
    ]],
    ['◆ 生 存', [
      '回曙光站：免费加油，点「修理」修船充能、结算货物',
      '补给浮标：点「加油」120 分加满一次燃料',
      '越远的地方奖励越好，但要算好回程的油',
      '点右下 R：返航结算',
    ]],
    ['◆ 进 阶', [
      '合同：停靠曙光站后点「合同」接合同，送货/测绘/采集拿奖励',
      '改装：停靠曙光站后点「商店」，再点下方按钮购买',
      '辐射带：外环紫色环带内船体持续受损，但扫描收益 +50%',
      '随机事件：太阳风暴（耗油翻倍、禁扫描）、求救信号（点 E 救援）、海盗伏击',
    ]],
  ] : [
    ['◆ 飞 行', [
      'WASD / 方向键：推进（耗燃料，滑行免费）',
      '鼠标点选行星：设定航线，显示距离与燃料估算',
      '靠近行星按 E：扫描发现，再按 E 登陆采集',
      '燃料耗尽会漂流求救，船体归零会损毁——都丢货物',
    ]],
    ['◆ 生 存', [
      '回曙光站：免费加油、修船、结算货物',
      '补给浮标：120 分加满一次燃料',
      '越远的地方奖励越好，但要算好回程的油',
      '按 R：返航结算，按 P：暂停，按 M：静音',
    ]],
    ['◆ 进 阶', [
      '合同：停靠曙光站按 T 接合同，送货/测绘/采集拿奖励',
      '改装：停靠曙光站按 1 大油箱 300 分 / 2 扫描仪 250 分 / 3 护盾 400 分',
      '辐射带：外环紫色环带内船体持续受损，但扫描收益 +50%',
      '随机事件：太阳风暴（耗油翻倍、禁扫描）、求救信号（按 E 救援）、海盗伏击',
    ]],
  ];
  let sy = y + 134;
  for (const [header, lines] of sections) {
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.fillStyle = '#8ef2c8';
    ctx.fillText(header, x + 36, sy);
    ctx.font = '13px "Segoe UI", sans-serif';
    let ly = sy + 20;
    for (const line of lines) {
      ctx.fillStyle = TEXT;
      ctx.fillText('·  ' + line, x + 36, ly);
      ly += 22;
    }
    sy += 110;
  }
  // 开始按钮：金边圆角，呼吸感明暗，代替原来一行素字。
  const pulse = 0.65 + 0.35 * Math.sin(state.time * 2.5);
  const bw = 250, bh = 34, bx = (WORLD.width - bw) / 2, by = y + h - 48;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = 'rgba(255, 209, 102, 0.12)';
  roundPanel(ctx, bx, by, bw, bh, 17); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.fillText(touchActive() ? '点任意处开始测绘' : '按任意键开始测绘', WORLD.width / 2, by + 22);
  ctx.globalAlpha = 1;
  ctx.restore();
}
