// touch.js — 手机触屏操控：左下方向键 + 右下 E / R。
// 方向键按住连续推进、松开即停；每个触点单独跟踪，多指可同时按
// （比如同时按住上和左斜飞）；手指抬起、取消、窗口失焦都会立刻
// 松键，绝不粘住。C 线：手指在两键之间的死区里短暂保持原键——
// 斜滑切键不断推，滑出键外 30 px 以上才松开；否则一次斜滑就会
// 把整根手指废掉（旧代码一进死区就删映射，后面的滑动全不认）。
// 按钮只在第一次触摸（或 ?touch=1）后出现。

// v7 情境按钮：停靠时才出现的大圆钮，点一下触发一次动作——
// 停靠曙光站：下方出现「合同」（同 T 键，接下一份合同）和「商店」
// （打开改装面板，再点下方三个购买钮，同 1 / 2 / 3 键）；靠近补给
// 浮标：下方出现「加油」（同 F 键）。它们排在底部中央一排（y=560），
// 停靠时飞船在屏中、左右两边是方向键与 E / R，互不遮挡。
// v8：站内再加「修理」（同 F 键，修船 + 护盾充能），排在「商店」
// 右边 x=860；商店打开时它让位给三个购买钮，互不重叠。

// 坐标按 1280×720 的画布空间写，命中检测时按实际显示尺寸换算。
// 按钮特意做大：手机上画布按宽缩放约 0.3 倍，44 px 半径的键在屏上
// 仍有约 27 px 直径，E / R 58 px 半径约 35 px 直径，防误触。
// v6: 方向键组右移 190——原来左/下两键压在左下角星图上，星图
// 被挡住一半，键底下还穿着底行提示字。
export const TOUCH_BUTTONS = [
  { id: 'up', key: 'arrowup', x: 340, y: 476, r: 44, label: '▲' },
  { id: 'left', key: 'arrowleft', x: 246, y: 578, r: 44, label: '◀' },
  { id: 'down', key: 'arrowdown', x: 340, y: 674, r: 44, label: '▼' },
  { id: 'right', key: 'arrowright', x: 434, y: 578, r: 44, label: '▶' },
  { id: 'scan', action: 'scan', x: 1092, y: 592, r: 58, label: 'E', sub: '扫描' },
  { id: 'return', action: 'return', x: 1216, y: 592, r: 58, label: 'R', sub: '返航' },
];

// 情境按钮：when(state) 决定当下是否出现。购买价与 upgrades.js 的
// UPGRADES 保持一致（大油箱 300 / 扫描仪 250 / 护盾 400，加油 120）。
export const CONTEXT_BUTTONS = [
  { id: 'contract', action: 'contract', x: 620, y: 560, r: 46, label: '合同', sub: '接任务',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && !!s.contracts.offered && !s.shopOpen },
  { id: 'shop', action: 'shop', x: 740, y: 560, r: 46, label: '商店', sub: '改装',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && !s.shopOpen },
  { id: 'repair', action: 'repair', x: 860, y: 560, r: 46, label: '修理', sub: '修船·充能',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && !s.shopOpen },
  { id: 'buy-tank', action: 'buy', upgradeId: 'tank', x: 540, y: 560, r: 42, label: '大油箱', sub: '300 分',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && s.shopOpen },
  { id: 'buy-scanner', action: 'buy', upgradeId: 'scanner', x: 660, y: 560, r: 42, label: '扫描仪', sub: '250 分',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && s.shopOpen },
  { id: 'buy-shield', action: 'buy', upgradeId: 'shield', x: 780, y: 560, r: 42, label: '护盾', sub: '400 分',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && s.shopOpen },
  { id: 'close-shop', action: 'shop', x: 900, y: 560, r: 42, label: '✕', sub: '关闭',
    when: (s) => s.mode === 'play' && s.dockedAt === 'station' && s.shopOpen },
  { id: 'refuel', action: 'refuel', x: 700, y: 560, r: 46, label: '加油', sub: '120 分',
    when: (s) => s.mode === 'play' && s.dockedAt && s.dockedAt !== 'station' },
];

// v8：结算/失败画面的重开钮：面板下方金边大按钮，同 R 键。画在面板
// 外面（结算面板底边 634、失败面板底边 570），不挡面板里的分数和日志。
export const RESTART_BUTTON = { id: 'restart', action: 'restart', x: 640, w: 280, h: 54, label: '再来一局' };
function restartButtonY(state) {
  return state.mode === 'summary' ? 668 : 624;
}
function restartButtonRect(state) {
  const y = restartButtonY(state);
  return { x: RESTART_BUTTON.x - RESTART_BUTTON.w / 2, y: y - RESTART_BUTTON.h / 2, w: RESTART_BUTTON.w, h: RESTART_BUTTON.h };
}
function hitRestartButton(state, x, y) {
  if (!state || (state.mode !== 'summary' && state.mode !== 'gameover')) return null;
  const r = restartButtonRect(state);
  if (x >= r.x - 6 && x <= r.x + r.w + 6 && y >= r.y - 6 && y <= r.y + r.h + 6) {
    return { ...RESTART_BUTTON, y: restartButtonY(state) };
  }
  return null;
}

// 此刻可见的全部触屏按钮：常驻键 + 符合情境的情境钮。
export function visibleTouchButtons(state) {
  const list = [...TOUCH_BUTTONS];
  if (state) {
    for (const b of CONTEXT_BUTTONS) {
      try {
        if (b.when(state)) list.push(b);
      } catch (err) { /* 状态不全时情境钮不出，不影响常驻键 */ }
    }
  }
  return list;
}

function findTouchButton(id, state) {
  if (id === 'restart') return { ...RESTART_BUTTON, y: restartButtonY(state) };
  return visibleTouchButtons(state).find((b) => b.id === id) || null;
}

let touchSeen = false;
const pressed = new Set(); // 正被按住的按钮 id（画按下态用）
const pointerMap = new Map(); // pointerId -> 按钮 id

export function touchActive() {
  if (touchSeen) return true;
  try {
    return new URLSearchParams(window.location.search).has('touch');
  } catch (err) {
    return false;
  }
}

export function touchPressedIds() {
  return pressed;
}

// 屏幕坐标换算到画布坐标（1280×720 空间）。
function canvasPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  return { x: ((clientX - rect.left) / rect.width) * 1280, y: ((clientY - rect.top) / rect.height) * 720 };
}

// 屏幕坐标换算到画布坐标后命中按钮；main.js 的点击选目标也要先过这里。
// 传 state 才能命中情境钮（不传时只按常驻键算）。
// pad 是命中半径余量：点按用 6（准），手指滑动切键用 16——方向键
// 之间本来有约 38 px 的死区，滑对角线会断一下推力，余量放大后
// 死区只剩约 19 px，拇指一滑就切过去不断推。
export function hitTouchButton(canvas, clientX, clientY, state, pad = 6) {
  if (!touchActive()) return null;
  const p = canvasPoint(canvas, clientX, clientY);
  if (!p) return null;
  const x = p.x;
  const y = p.y;
  // v8：结算/失败画面常驻键不画也不应响应，只判重开钮。
  if (state && (state.mode === 'summary' || state.mode === 'gameover')) {
    return hitRestartButton(state, x, y);
  }
  for (const b of visibleTouchButtons(state)) {
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy <= (b.r + pad) * (b.r + pad)) return b;
  }
  // 结算/失败画面的重开钮是矩形，单独判。
  return hitRestartButton(state, x, y);
}

function pressButton(button, keys, actions) {
  pressed.add(button.id);
  if (button.key) keys.add(button.key);
  if (button.action === 'scan' && actions.scan) actions.scan();
  if (button.action === 'return' && actions.ret) actions.ret();
  if (button.action === 'contract' && actions.contract) actions.contract();
  if (button.action === 'shop' && actions.shop) actions.shop();
  if (button.action === 'refuel' && actions.refuel) actions.refuel();
  if (button.action === 'repair' && actions.repair) actions.repair();
  if (button.action === 'restart' && actions.restart) actions.restart();
  if (button.action === 'buy' && actions.buy) actions.buy(button.upgradeId);
}

function releaseButton(button, keys) {
  pressed.delete(button.id);
  if (button.key) keys.delete(button.key);
}

// 松开所有触屏键：窗口失焦、页面隐藏时调用，防止切后台回来还粘着。
export function clearTouchKeys(keys) {
  for (const b of TOUCH_BUTTONS) {
    if (b.key) keys.delete(b.key);
  }
  pressed.clear();
  pointerMap.clear();
}

export function setupTouch(canvas, keys, actions, state) {
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    touchSeen = true;
    const button = hitTouchButton(canvas, event.clientX, event.clientY, state);
    if (!button) return;
    event.preventDefault();
    try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* 旧浏览器没有捕获也照常工作 */ }
    pointerMap.set(event.pointerId, button.id);
    pressButton(button, keys, actions);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!pointerMap.has(event.pointerId)) return;
    const oldId = pointerMap.get(event.pointerId);
    const button = hitTouchButton(canvas, event.clientX, event.clientY, state, 16);
    if (button && button.id === oldId) return;
    const old = findTouchButton(oldId, state);
    if (!button) {
      // C 线：滑进死区先别松——手指还在原键 30 px 内就保持原键，
      // 斜滑不断推；滑远了才算真的离开，松键并结束这次触摸。
      const p = canvasPoint(canvas, event.clientX, event.clientY);
      if (old && p) {
        const dx = p.x - old.x;
        const dy = p.y - old.y;
        const keep = (old.r || 27) + 30;
        if (dx * dx + dy * dy <= keep * keep) return;
      }
      if (old) releaseButton(old, keys);
      pointerMap.delete(event.pointerId);
      return;
    }
    if (old) releaseButton(old, keys);
    pointerMap.set(event.pointerId, button.id);
    pressButton(button, keys, actions);
  });

  const releasePointer = (event) => {
    const id = pointerMap.get(event.pointerId);
    if (!id) return;
    pointerMap.delete(event.pointerId);
    const button = findTouchButton(id, state);
    if (button) releaseButton(button, keys);
  };
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  // 兜底防粘：最后一根手指抬起时（touchend 的 touches 为空），无论
  // 哪个 pointerup 丢了，都把触屏键一次清干净。
  const releaseAllOnTouchEnd = (event) => {
    if (event.touches.length === 0) clearTouchKeys(keys);
  };
  canvas.addEventListener('touchend', releaseAllOnTouchEnd);
  canvas.addEventListener('touchcancel', releaseAllOnTouchEnd);
  window.addEventListener('blur', () => clearTouchKeys(keys));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTouchKeys(keys);
  });
}

// 触屏按钮画在 HUD 最上层：半透明圆钮，按下时亮起 + 加粗描边。
// 情境钮和常驻键一起画，都是同一套按下态。
// C 线：按下态再明确一级——圆钮放大 4 px、描边加到 4 px、外面再
// 套一圈金色光环，拇指盖住半个钮也能一眼看出按住了。
export function drawTouchControls(ctx, state) {
  if (!touchActive() || state.mode !== 'play') return;
  ctx.save();
  for (const b of visibleTouchButtons(state)) {
    const down = pressed.has(b.id);
    const r = down ? b.r + 4 : b.r;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fillStyle = down ? 'rgba(120, 180, 255, 0.6)' : 'rgba(10, 20, 50, 0.55)';
    ctx.fill();
    ctx.lineWidth = down ? 4 : 2;
    ctx.strokeStyle = down ? '#ffd166' : 'rgba(140, 180, 255, 0.55)';
    ctx.stroke();
    if (down) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, r + 5, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.stroke();
    }
    ctx.fillStyle = down ? '#0a1030' : 'rgba(230, 238, 255, 0.92)';
    ctx.font = 'bold 24px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x, b.y + 1);
    if (b.sub) {
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(200, 215, 245, 0.85)';
      ctx.fillText(b.sub, b.x, b.y + b.r + 13);
    }
  }
  ctx.restore();
}

// v8：结算/失败画面的重开钮。drawHud 在结算屏画完之后才调用它，
// 不会被结算屏的遮罩盖住；平时（play 模式）不画。
export function drawEndRestartButton(ctx, state) {
  if (!touchActive() || (state.mode !== 'summary' && state.mode !== 'gameover')) return;
  const y = restartButtonY(state);
  const down = pressed.has('restart');
  const x = RESTART_BUTTON.x - RESTART_BUTTON.w / 2;
  const top = y - RESTART_BUTTON.h / 2;
  const r = 27;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, top);
  ctx.arcTo(x + RESTART_BUTTON.w, top, x + RESTART_BUTTON.w, top + RESTART_BUTTON.h, r);
  ctx.arcTo(x + RESTART_BUTTON.w, top + RESTART_BUTTON.h, x, top + RESTART_BUTTON.h, r);
  ctx.arcTo(x, top + RESTART_BUTTON.h, x, top, r);
  ctx.arcTo(x, top, x + RESTART_BUTTON.w, top, r);
  ctx.closePath();
  ctx.fillStyle = down ? 'rgba(255, 209, 102, 0.9)' : 'rgba(255, 209, 102, 0.14)';
  ctx.fill();
  ctx.lineWidth = down ? 3 : 2;
  ctx.strokeStyle = '#ffd166';
  ctx.stroke();
  ctx.fillStyle = down ? '#0a1030' : '#ffd166';
  ctx.font = 'bold 22px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('再来一局 · R', RESTART_BUTTON.x, y + 1);
  ctx.restore();
}
