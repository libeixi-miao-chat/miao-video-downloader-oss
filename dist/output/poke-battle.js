/* 戳一戳 12+ 超载暴雨与反噬 —— 双端共用特效/交互引擎（无外部依赖） */
(function (global) {
  'use strict';

  var TAUNTS = [
    { e: '🫠', t: '这就停了？', w: 5 },
    { e: '👀', t: '就这？', w: 1.5 },
    { e: '⏳', t: '继续啊', w: 1.3 },
    { e: '🌧️', t: '雨太小了', w: 1.2 },
    { e: '🍚', t: '没吃饭？', w: 1.2 },
    { e: '🪶', t: '挠痒痒呢？', w: 1 },
    { e: '☝️', t: '换我来？', w: 1 },
    { e: '💪', t: '再使点劲', w: 1 },
    { e: '😏', t: '别停呀', w: 1.1 }
  ];

  var RAIN_LAYERS = [
    { max: 155, rate: 132, sMin: 950, sMax: 1350, wMin: .4, wMax: .68, aMin: .07, aMax: .16, tMin: .013, tMax: .019 },
    { max: 96, rate: 82, sMin: 1450, sMax: 1950, wMin: .62, wMax: 1.0, aMin: .11, aMax: .22, tMin: .017, tMax: .024 },
    { max: 30, rate: 26, sMin: 2150, sMax: 2750, wMin: .92, wMax: 1.4, aMin: .17, aMax: .3, tMin: .025, tMax: .034 }
  ];

  var STORM_MS = 9800;
  var SLOT_COUNT = 3;
  var opts = {};
  var root, bannerEl, canvas, ctx, waterEl, rippleEl, tauntLayer, chainEl, counterBtn, counterTxtEl, remoteTauntEl;
  var domReady = false;
  var storm = {
    running: false,
    w: 0, h: 0, dpr: 1,
    elapsed: 0, intensity: 0, lastTs: 0,
    drops: [], beads: [], layerCount: [0, 0, 0], rainAcc: [0, 0, 0],
    timers: [], endTimer: null, fadeTimer: null, rippleLoop: null, raf: null,
    scene: null, rainSprite: null
  };
  var tauntVisible = false;
  var slotItems = [null, null, null];
  var counterArmed = false;
  var chainCount = 0;
  var chainAt = 0;
  var chainTimer = null;
  var remoteTauntTimer = null;
  var rectRaf = 0;

  function isRunning() { return !!storm.running; }
  function nowMs() { return (global.performance && performance.now) ? performance.now() : Date.now(); }

  function ensureDom() {
    if (domReady || typeof document === 'undefined') return;
    domReady = true;
    var holder = opts.container || document.body;
    root = document.createElement('div');
    root.id = 'pokeBattleLayer';
    root.className = 'poke-battle-layer';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML =
      '<div class="pb-sky"></div>' +
      '<div class="pb-clouds"><i></i><i></i><i></i></div>' +
      '<div class="pb-banner" id="pokeBattleBanner">12+ 超载 · 暴雨</div>' +
      '<canvas class="pb-canvas" id="pokeBattleCanvas"></canvas>' +
      '<div class="pb-water" id="pokeBattleWater"><i class="pb-wave"></i><div class="pb-ripples" id="pokeBattleRipples"></div></div>' +
      '<div class="pb-taunts" id="pokeBattleTaunts"></div>' +
      '<div class="pb-remote-taunt" id="pokeBattleRemoteTaunt"></div>' +
      '<div class="pb-chain" id="pokeBattleChain"></div>' +
      '<button type="button" class="pb-counter" id="pokeBattleCounter" title="回戳一次，触发反噬：对面继续下雨，你这里立刻停雨">' +
        '<span class="pb-counter-ico">↩</span>' +
        '<span class="pb-counter-txt"><b>回戳</b><small>点一次触发反噬</small></span>' +
      '</button>';
    holder.appendChild(root);
    bannerEl = root.querySelector('#pokeBattleBanner');
    canvas = root.querySelector('#pokeBattleCanvas');
    ctx = canvas.getContext('2d');
    waterEl = root.querySelector('#pokeBattleWater');
    rippleEl = root.querySelector('#pokeBattleRipples');
    tauntLayer = root.querySelector('#pokeBattleTaunts');
    remoteTauntEl = root.querySelector('#pokeBattleRemoteTaunt');
    chainEl = root.querySelector('#pokeBattleChain');
    counterBtn = root.querySelector('#pokeBattleCounter');
    counterTxtEl = counterBtn.querySelector('.pb-counter-txt small');
    counterBtn.addEventListener('click', onCounterClick, true);
    global.addEventListener('resize', function () {
      if (storm.running) {
        sizeStormCanvas();
        buildSceneBackdrop();
      }
      scheduleRects();
    });
  }

  function scheduleRects() {
    if (rectRaf) return;
    rectRaf = (global.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); })(function () {
      rectRaf = 0;
      reportRects();
    });
  }

  function reportRects() {
    try {
      var bridge = global.AndroidPokeBridge;
      if (!bridge || typeof bridge.setHitRects !== 'function') return;
      var rects = [];
      var nodes = root ? root.querySelectorAll('.pb-taunt-chip, .pb-counter.show') : [];
      for (var i = 0; i < nodes.length; i++) {
        var r = nodes[i].getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
      }
      bridge.setHitRects(JSON.stringify(rects));
    } catch (e) {}
  }

  /* ---------- 挑衅气泡：固定三个位置，文案随机，点击即发、可连发 ---------- */
  function weightedPick(used) {
    var total = 0, i;
    for (i = 0; i < TAUNTS.length; i++) {
      if (!used[TAUNTS[i].t]) total += TAUNTS[i].w;
    }
    if (total > 0) {
      var roll = Math.random() * total;
      for (i = 0; i < TAUNTS.length; i++) {
        if (used[TAUNTS[i].t]) continue;
        roll -= TAUNTS[i].w;
        if (roll <= 0) return TAUNTS[i];
      }
    }
    return TAUNTS[Math.floor(Math.random() * TAUNTS.length)];
  }

  function pickForSlot(slot) {
    var used = {};
    for (var i = 0; i < SLOT_COUNT; i++) {
      if (i !== slot && slotItems[i]) used[slotItems[i].t] = true;
    }
    return weightedPick(used);
  }

  function makeChip(slot) {
    var item = slotItems[slot] || pickForSlot(slot);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pb-taunt-chip';
    btn.setAttribute('data-slot', String(slot));
    btn.setAttribute('data-taunt', item.t);
    btn.textContent = item.e + ' ' + item.t;
    btn.addEventListener('click', function (ev) { onChipClick(ev, btn, slot); }, true);
    return btn;
  }

  function onChipClick(ev, btn, slot) {
    ev.preventDefault();
    ev.stopPropagation();
    if (!tauntVisible || !btn) return;
    var item = slotItems[slot];
    if (!item) return;
    // 固定位置不动：原地换一条新的挑衅文案，立刻可以再点
    var next = pickForSlot(slot);
    slotItems[slot] = next;
    btn.setAttribute('data-taunt', next.t);
    btn.textContent = next.e + ' ' + next.t;
    btn.classList.remove('pop');
    void btn.offsetWidth;
    btn.classList.add('pop');
    showTauntChain();
    scheduleRects();
    if (typeof opts.onTaunt === 'function') {
      try { opts.onTaunt(item.e + ' ' + item.t); } catch (e) {}
    }
  }

  function showTauntChain() {
    if (!chainEl) return;
    var now = nowMs();
    if (now - chainAt <= 1600) chainCount += 1; else chainCount = 1;
    chainAt = now;
    chainEl.textContent = chainCount > 1 ? ('挑衅连发 ×' + chainCount) : '挑衅已发出';
    chainEl.classList.remove('show');
    void chainEl.offsetWidth;
    chainEl.classList.add('show');
    if (chainTimer) clearTimeout(chainTimer);
    chainTimer = setTimeout(function () {
      chainTimer = null;
      if (chainEl) chainEl.classList.remove('show');
      chainCount = 0;
    }, 1500);
  }

  function setTaunts(show) {
    ensureDom();
    if (!tauntLayer) return;
    if (!show) {
      tauntVisible = false;
      slotItems = [null, null, null];
      tauntLayer.innerHTML = '';
      if (chainEl) chainEl.classList.remove('show');
      if (chainTimer) { clearTimeout(chainTimer); chainTimer = null; }
      chainCount = 0;
      scheduleRects();
      return;
    }
    if (tauntVisible) { scheduleRects(); return; }
    tauntVisible = true;
    tauntLayer.innerHTML = '';
    var i;
    for (i = 0; i < SLOT_COUNT; i++) {
      var item = pickForSlot(i);
      slotItems[i] = item;
      tauntLayer.appendChild(makeChip(i));
    }
    scheduleRects();
    // 入场弹入动画结束后再上报一次最终命中区域，避免 Android 触摸热区偏小
    setTimeout(scheduleRects, 420);
  }

  /* ---------- 对面屏幕收到挑衅：固定同一个位置弹出，可连续刷新 ---------- */
  function matchTauntText(text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return null;
    for (var i = 0; i < TAUNTS.length; i++) {
      if (s === (TAUNTS[i].e + ' ' + TAUNTS[i].t)) return TAUNTS[i];
    }
    return null;
  }

  function hideRemoteTaunt() {
    if (remoteTauntTimer) {
      clearTimeout(remoteTauntTimer);
      remoteTauntTimer = null;
    }
    if (remoteTauntEl) {
      remoteTauntEl.classList.remove('show');
      remoteTauntEl.textContent = '';
    }
    if (root) root.classList.remove('remote-taunt-on');
  }

  function showRemoteTaunt(text) {
    ensureDom();
    var item = matchTauntText(text);
    if (!item || !remoteTauntEl) return false;
    remoteTauntEl.textContent = item.e + ' ' + item.t;
    remoteTauntEl.classList.remove('show');
    void remoteTauntEl.offsetWidth;
    remoteTauntEl.classList.add('show');
    if (root) root.classList.add('remote-taunt-on');
    if (remoteTauntTimer) clearTimeout(remoteTauntTimer);
    remoteTauntTimer = setTimeout(function () {
      remoteTauntTimer = null;
      if (remoteTauntEl) remoteTauntEl.classList.remove('show');
      if (root) root.classList.remove('remote-taunt-on');
    }, 3600);
    return true;
  }

  function isTauntText(text) {
    return !!matchTauntText(text);
  }

  /* ---------- 一次点击回戳：触发反噬 ---------- */
  function onCounterClick(ev) {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (!counterArmed || !counterBtn) return;
    counterArmed = false;
    counterBtn.classList.remove('show');
    counterBtn.classList.add('hit');
    setTimeout(function () { if (counterBtn) counterBtn.classList.remove('hit'); }, 220);
    try {
      counterBtn.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(.9)' },
        { transform: 'scale(1.06)' },
        { transform: 'scale(1)' }
      ], { duration: 210, easing: 'ease-out' });
    } catch (e) {}
    scheduleRects();
    if (typeof opts.onCounter === 'function') {
      try { opts.onCounter(); } catch (e) {}
    }
  }

  function setCounter(show) {
    ensureDom();
    if (!counterBtn) return;
    if (show) {
      counterArmed = true;
      counterBtn.classList.add('show');
      counterBtn.classList.remove('hit');
    } else {
      counterArmed = false;
      counterBtn.classList.remove('show', 'hit');
    }
    scheduleRects();
  }

  /* ---------- 暴雨 Canvas：雨线 / 玻璃水滴 / 底部积水 ---------- */
  function stopRippleLoop() {
    if (storm.rippleLoop) {
      clearInterval(storm.rippleLoop);
      storm.rippleLoop = null;
    }
  }

  function cancelStormAnim() {
    if (storm.raf) {
      (global.cancelAnimationFrame || clearTimeout)(storm.raf);
      storm.raf = null;
    }
    storm.lastTs = 0;
  }

  function clearStormTimers() {
    for (var i = 0; i < storm.timers.length; i++) clearTimeout(storm.timers[i]);
    storm.timers = [];
    stopRippleLoop();
    if (storm.endTimer) { clearTimeout(storm.endTimer); storm.endTimer = null; }
    if (storm.fadeTimer) { clearTimeout(storm.fadeTimer); storm.fadeTimer = null; }
  }

  function clearStormCanvas() {
    if (ctx) ctx.clearRect(0, 0, storm.w || 1, storm.h || 1);
  }

  function sizeStormCanvas() {
    if (!canvas || !root) return;
    var rect = root.getBoundingClientRect();
    storm.w = Math.max(1, Math.round(rect.width));
    storm.h = Math.max(1, Math.round(rect.height));
    storm.dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = Math.round(storm.w * storm.dpr);
    canvas.height = Math.round(storm.h * storm.dpr);
    if (ctx) ctx.setTransform(storm.dpr, 0, 0, storm.dpr, 0, 0);
  }

  function resetDropToTop(d) {
    var L = RAIN_LAYERS[d.layer];
    var speed = L.sMin + Math.random() * (L.sMax - L.sMin);
    var wind = 0.082 + Math.random() * 0.024;
    d.vx = speed * wind;
    d.vy = Math.sqrt(Math.max(1, speed * speed - d.vx * d.vx));
    d.tunit = L.tMin + Math.random() * (L.tMax - L.tMin);
    d.len = d.vy * d.tunit;
    d.angle = -Math.atan2(d.vx, d.vy);
    d.w = L.wMin + Math.random() * (L.wMax - L.wMin);
    d.a = L.aMin + Math.random() * (L.aMax - L.aMin);
    d.x = -18 + Math.random() * (storm.w * 0.97);
    d.y = -d.len - Math.random() * 70;
  }

  function makeDrop(layer) {
    var d = { layer: layer };
    resetDropToTop(d);
    return d;
  }

  function buildRainSprite() {
    if (storm.rainSprite) return;
    var c = document.createElement('canvas');
    c.width = 32; c.height = 160;
    var x = c.getContext('2d');
    var grad = x.createLinearGradient(0, 0, 0, 160);
    grad.addColorStop(0, 'rgba(205,232,255,0)');
    grad.addColorStop(0.35, 'rgba(208,234,255,0.13)');
    grad.addColorStop(0.68, 'rgba(222,242,255,0.46)');
    grad.addColorStop(0.9, 'rgba(246,252,255,1)');
    grad.addColorStop(0.985, 'rgba(255,255,255,0.78)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = grad;
    try { x.filter = 'blur(2.4px)'; } catch (e) {}
    x.fillRect(13, 0, 6, 160);
    try { x.filter = 'blur(0.6px)'; } catch (e) {}
    x.fillRect(14.8, 0, 2.4, 160);
    try { x.filter = 'none'; } catch (e) {}
    storm.rainSprite = c;
  }

  // 把界面压暗成一张柔化底图，供屏幕水珠做翻转放大折射
  function buildSceneBackdrop() {
    if (!root || !storm.w || !storm.h) { storm.scene = null; return; }
    var c = document.createElement('canvas');
    c.width = storm.w; c.height = storm.h;
    var x = c.getContext('2d');
    function rr(px, py, w, h, radius, color, alpha, blur) {
      x.save();
      x.globalAlpha = alpha == null ? 1 : alpha;
      if (blur) { try { x.filter = 'blur(' + blur + 'px)'; } catch (e) {} }
      x.fillStyle = color;
      var r = Math.min(radius || 0, w / 2, h / 2);
      if (x.roundRect) {
        x.beginPath(); x.roundRect(px, py, w, h, r); x.fill();
      } else {
        x.fillRect(px, py, w, h);
      }
      x.restore();
    }
    var w = storm.w, h = storm.h;
    x.fillStyle = '#edf5ff';
    x.fillRect(0, 0, w, h);
    var sideW = Math.min(230, Math.max(120, w * 0.24));
    rr(0, 0, sideW, h, 0, '#f7fbff', 1, 3);
    rr(sideW, 0, w - sideW, h, 0, '#f2f8ff', 1, 3);
    rr(sideW, 0, w - sideW, 74, 0, '#ecf5ff', 1, 3);
    // 侧栏条目
    rr(12, 84, sideW - 24, 42, 12, '#e1efff', 1, 2);
    for (var s = 1; s < 5; s++) rr(12, 84 + s * 52, sideW - 24, 40, 12, '#ffffff', 0.9, 2);
    // 聊天区气泡
    var cx = sideW + 26, cw = Math.max(120, (w - sideW) * 0.58);
    rr(cx, 94, cw * 0.72, 34, 14, '#ffffff', 1, 2);
    rr(cx + cw * 0.28, 140, cw * 0.72, 34, 14, '#cfe5ff', 1, 2);
    rr(cx, 186, cw * 0.62, 34, 14, '#ffffff', 1, 2);
    rr(cx + cw * 0.34, 232, cw * 0.66, 34, 14, '#cfe5ff', 1, 2);
    rr(cx, 278, cw * 0.55, 34, 14, '#ffffff', 1, 2);
    // 右侧表情/工具面板
    var panelX = sideW + (w - sideW) * 0.63;
    if (w - sideW > 520) rr(panelX, 84, w - panelX - 16, Math.max(180, h * 0.55), 18, '#ffffff', 1, 2);
    // 输入栏
    rr(cx, h - 62, Math.max(120, (w - sideW) * (w - sideW > 520 ? 0.58 : 0.84)), 42, 16, '#ffffff', 1, 2);
    // 蓝色按钮与小色块
    rr(cx + cw * 0.4, 300, 104, 34, 14, '#3f86f7', 1, 2);
    rr(sideW + 18, 92, 34, 34, 17, '#7db2ff', 1, 1.5);
    var dark = 'rgba(8,24,54,0.58)';
    x.fillStyle = dark;
    x.fillRect(0, 0, w, h);
    storm.scene = c;
  }

  function spawnRainCanvas(dt) {
    if (!storm.running) return;
    var ramp = 0.4 + 0.6 * storm.intensity;
    for (var i = 0; i < RAIN_LAYERS.length; i++) {
      var L = RAIN_LAYERS[i];
      if (storm.layerCount[i] >= L.max) { storm.rainAcc[i] = 0; continue; }
      storm.rainAcc[i] += L.rate * dt * ramp;
      while (storm.rainAcc[i] >= 1 && storm.layerCount[i] < L.max) {
        storm.rainAcc[i] -= 1;
        storm.drops.push(makeDrop(i));
        storm.layerCount[i]++;
      }
      if (storm.layerCount[i] >= L.max) storm.rainAcc[i] = 0;
    }
  }

  function updateAndDrawRain(dt, c, fade) {
    var sprite = storm.rainSprite;
    for (var i = 0; i < storm.drops.length; i++) {
      var d = storm.drops[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y - d.len > storm.h + 14 || d.x > storm.w + 70) resetDropToTop(d);
      if (!sprite) continue;
      var sw = d.w * (32 / 2.4);
      c.save();
      c.globalAlpha = d.a * fade;
      c.translate(d.x, d.y);
      c.rotate(d.angle);
      c.drawImage(sprite, -sw / 2, -d.len, sw, d.len);
      c.restore();
    }
    c.globalAlpha = 1;
  }

  function spawnBeads(count, zone, tiny) {
    if (!storm.w || !storm.h) return;
    var tMin = 4, tMax = 78;
    if (zone === 'upper') { tMin = 4; tMax = 34; }
    else if (zone === 'lower') { tMin = 46; tMax = 80; }
    for (var i = 0; i < count; i++) {
      var r;
      if (tiny) r = 0.9 + Math.random() * 1.4;
      else {
        r = 2.8 + Math.random() * 5.4;
        if (Math.random() < 0.16) r += 2.0;
        r = Math.min(r, 11.2);
      }
      var slide = !tiny && r > 3 && Math.random() < (r > 7 ? 0.72 : 0.58);
      storm.beads.push({
        x: 8 + Math.random() * Math.max(1, storm.w - 16),
        y: storm.h * ((tMin + Math.random() * (tMax - tMin)) / 100),
        r: r,
        tiny: !!tiny,
        tilt: (Math.random() - 0.5) * 0.3,
        slide: slide,
        vy: slide ? (6 + r * 2.35 + Math.random() * 10) : 0,
        age: -Math.random() * 0.28,
        appear: 0.5 + Math.random() * 0.4,
        phase: Math.random() * 6.283,
        trail: [],
        trailClock: Math.random() * 0.2
      });
    }
  }

  function traceBeadPath(c, r, point) {
    c.beginPath();
    c.moveTo(0, -r * point);
    c.bezierCurveTo(r * 0.94, -r * 0.58, r * 1.06, r * 0.6, 0, r * 1.03);
    c.bezierCurveTo(-r * 1.06, r * 0.6, -r * 0.94, -r * 0.58, 0, -r * point);
    c.closePath();
  }

  function drawBead(c, b, alpha) {
    var p = Math.min(1, b.age / b.appear);
    var scale = 1 - Math.pow(1 - p, 3);
    var r = b.r * scale;
    if (r < 0.2) return;

    if (b.tiny) {
      c.save();
      c.translate(b.x, b.y);
      c.globalAlpha = alpha * 0.9;
      c.fillStyle = 'rgba(16,58,124,0.22)';
      c.beginPath();
      c.ellipse(0, r * 0.24, r * 1.02, r * 0.9, 0, 0, Math.PI * 2);
      c.fill();
      var tg = c.createRadialGradient(-r * 0.34, -r * 0.38, 0, 0, 0, r * 1.15);
      tg.addColorStop(0, 'rgba(255,255,255,0.98)');
      tg.addColorStop(0.42, 'rgba(212,240,255,0.78)');
      tg.addColorStop(0.78, 'rgba(92,158,232,0.52)');
      tg.addColorStop(1, 'rgba(22,72,148,0.62)');
      c.fillStyle = tg;
      c.beginPath();
      c.ellipse(0, 0, r, r * 1.06, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.96)';
      c.beginPath();
      c.arc(-r * 0.34, -r * 0.36, Math.max(0.32, r * 0.28), 0, Math.PI * 2);
      c.fill();
      c.restore();
      return;
    }

    var point = b.slide ? 1.22 : 1.04;
    c.save();
    c.translate(b.x, b.y);
    c.rotate(b.tilt || 0);

    c.save();
    c.shadowColor = 'rgba(2,14,40,0.42)';
    c.shadowBlur = Math.max(1.8, r * 0.95);
    c.shadowOffsetY = r * 0.5;
    c.fillStyle = 'rgba(36,88,152,0.34)';
    traceBeadPath(c, r, point);
    c.fill();
    c.restore();

    c.save();
    traceBeadPath(c, r, point);
    c.clip();
    c.globalAlpha = alpha;
    c.fillStyle = 'rgba(88,150,220,0.16)';
    c.fillRect(-r * 1.2, -r * 1.3, r * 2.4, r * 2.6);
    if (storm.scene && r > 2.0) {
      c.save();
      c.globalAlpha = alpha;
      try { c.filter = 'brightness(1.08) contrast(1.12) saturate(1.25)'; } catch (e) {}
      c.translate(0.5, 0.7);
      c.scale(-1.28, 1.38);
      c.drawImage(storm.scene, -b.x, -b.y);
      c.restore();
    }
    var tint = c.createRadialGradient(-r * 0.28, -r * 0.34, r * 0.05, 0, 0, r * 1.24);
    tint.addColorStop(0, 'rgba(255,255,255,0.07)');
    tint.addColorStop(0.45, 'rgba(150,205,255,0.05)');
    tint.addColorStop(0.78, 'rgba(12,58,130,0.22)');
    tint.addColorStop(1, 'rgba(2,16,52,0.72)');
    c.fillStyle = tint;
    c.fillRect(-r * 1.2, -r * 1.3, r * 2.4, r * 2.6);
    c.restore();

    c.save();
    c.globalAlpha = alpha;
    traceBeadPath(c, r, point);
    c.lineWidth = Math.max(0.5, r * 0.07);
    c.strokeStyle = 'rgba(226,246,255,0.6)';
    c.stroke();
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-r * 0.86, r * 0.1);
    c.bezierCurveTo(-r * 0.58, r * 0.86, r * 0.58, r * 0.86, r * 0.86, r * 0.1);
    c.lineWidth = Math.max(0.65, r * 0.13);
    c.strokeStyle = 'rgba(2,16,50,0.5)';
    c.stroke();
    c.lineWidth = Math.max(0.55, r * 0.11);
    c.strokeStyle = 'rgba(255,255,255,0.88)';
    c.beginPath();
    c.ellipse(-r * 0.04, -r * 0.02, r * 0.72, r * 0.82, 0, Math.PI * 1.02, Math.PI * 1.58);
    c.stroke();
    c.restore();

    c.save();
    c.globalAlpha = alpha;
    c.translate(-r * 0.32, -r * 0.43);
    c.rotate(-0.35);
    var hg = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.32);
    hg.addColorStop(0, 'rgba(255,255,255,1)');
    hg.addColorStop(0.42, 'rgba(255,255,255,0.52)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = hg;
    c.beginPath();
    c.ellipse(0, 0, r * 0.22, r * 0.34, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.98)';
    c.beginPath();
    c.ellipse(-r * 0.06, -r * 0.08, r * 0.095, r * 0.15, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.globalAlpha = alpha * 0.72;
    c.fillStyle = 'rgba(224,247,255,0.68)';
    c.beginPath();
    c.ellipse(r * 0.24, r * 0.64, r * 0.24, r * 0.12, 0.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function updateAndDrawBeads(dt, c, fade, surfaceY) {
    for (var i = 0; i < storm.beads.length; i++) {
      var b = storm.beads[i];
      b.age += dt;
      if (b.slide && b.age > 0) {
        var creep = 0.28 + 0.72 * Math.pow(Math.sin(b.age * 1.85 + b.phase), 2);
        b.y += b.vy * creep * dt;
        b.x += Math.sin(b.age * 1.25 + b.phase) * 2.6 * dt;
        b.trailClock += dt;
        if (b.trailClock > 0.17 && b.y > 0) {
          b.trailClock = 0;
          b.trail.push({
            x: b.x + (Math.random() - 0.5) * b.r * 0.5,
            y: b.y + b.r * (0.32 + Math.random() * 0.35),
            r: b.r * (0.16 + Math.random() * 0.18),
            a: 0.68
          });
          if (b.trail.length > 16) b.trail.shift();
        }
      }
      if (b.trail.length) {
        for (var t = 0; t < b.trail.length; t++) b.trail[t].a *= Math.pow(0.76, dt * 10);
      }
    }

    for (var mi = 0; mi < storm.beads.length; mi++) {
      var mb = storm.beads[mi];
      if (!mb.slide || mb.age <= 0 || mb.dead) continue;
      for (var mj = 0; mj < storm.beads.length; mj++) {
        if (mj === mi) continue;
        var nb = storm.beads[mj];
        if (nb.dead || nb.age < 0 || nb.r > mb.r * 0.86) continue;
        var ddx = nb.x - mb.x, ddy = nb.y - mb.y;
        var reach = (mb.r + nb.r) * 0.8;
        if (ddx * ddx + ddy * ddy < reach * reach) {
          nb.dead = true;
          mb.r = Math.min(12.6, Math.sqrt(mb.r * mb.r + nb.r * nb.r * 0.72));
          mb.y += 1.1;
        }
      }
    }
    for (var md = storm.beads.length - 1; md >= 0; md--) {
      if (storm.beads[md].dead) storm.beads.splice(md, 1);
    }
    for (var j = storm.beads.length - 1; j >= 0; j--) {
      if (storm.beads[j].y > surfaceY + 3) storm.beads.splice(j, 1);
    }

    for (var k = 0; k < storm.beads.length; k++) {
      var b2 = storm.beads[k];
      if (b2.age < 0) continue;
      var p = Math.min(1, b2.age / b2.appear);
      var scale = 1 - Math.pow(1 - p, 3);
      var alpha = fade * Math.min(1, p * 1.5);
      var r = b2.r * scale;
      if (r < 0.2) continue;

      if (b2.slide && b2.trail.length > 1) {
        c.save();
        c.globalAlpha = alpha;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(b2.trail[0].x, b2.trail[0].y);
        for (var q = 1; q < b2.trail.length; q++) c.lineTo(b2.trail[q].x, b2.trail[q].y);
        c.strokeStyle = 'rgba(126,184,244,0.14)';
        c.lineWidth = Math.max(1.4, r * 0.78);
        c.stroke();
        c.strokeStyle = 'rgba(214,242,255,0.26)';
        c.lineWidth = Math.max(0.6, r * 0.23);
        c.stroke();
        c.restore();
      }

      for (var m = 0; m < b2.trail.length; m++) {
        var tr = b2.trail[m];
        var ta = alpha * tr.a;
        if (ta < 0.03) continue;
        var rr = Math.max(0.7, tr.r * scale);
        c.globalAlpha = ta * 0.7;
        c.fillStyle = 'rgba(24,72,148,0.3)';
        c.beginPath();
        c.ellipse(tr.x, tr.y + rr * 0.24, rr, rr * 0.9, 0, 0, Math.PI * 2);
        c.fill();
        var rgr = c.createRadialGradient(tr.x - rr * 0.3, tr.y - rr * 0.34, 0, tr.x, tr.y, rr * 1.15);
        rgr.addColorStop(0, 'rgba(255,255,255,0.92)');
        rgr.addColorStop(0.55, 'rgba(170,222,255,0.66)');
        rgr.addColorStop(1, 'rgba(36,100,190,0.62)');
        c.globalAlpha = ta * 0.92;
        c.fillStyle = rgr;
        c.beginPath();
        c.arc(tr.x, tr.y, rr, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = ta;
        c.fillStyle = 'rgba(255,255,255,0.9)';
        c.beginPath();
        c.arc(tr.x - rr * 0.3, tr.y - rr * 0.32, Math.max(0.24, rr * 0.28), 0, Math.PI * 2);
        c.fill();
      }

      drawBead(c, b2, alpha);
    }
    c.globalAlpha = 1;
  }

  function spawnSurfaceRipple() {
    if (!rippleEl) return;
    var ripple = document.createElement('i');
    ripple.className = 'pb-ripple';
    ripple.style.left = (3 + Math.random() * 94) + '%';
    ripple.style.top = (Math.random() * 8) + 'px';
    var scale = 0.7 + Math.random() * 0.9;
    ripple.style.width = (22 * scale) + 'px';
    ripple.style.height = (6 * scale) + 'px';
    rippleEl.appendChild(ripple);
    setTimeout(function () { if (ripple.parentNode) ripple.remove(); }, 1400);
  }

  function startRippleLoop() {
    if (storm.rippleLoop) return;
    storm.rippleLoop = setInterval(function () {
      if (!storm.running) return;
      spawnSurfaceRipple();
      if (Math.random() < 0.7) spawnSurfaceRipple();
    }, 170);
  }

  var rafFn = (global.requestAnimationFrame || function (fn) { return setTimeout(function () { fn(nowMs()); }, 16); }).bind(global);

  function stormFrame(ts) {
    if (!ctx || !canvas) return;
    if (!ts) ts = nowMs();
    if (!storm.lastTs) storm.lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - storm.lastTs) / 1000));
    storm.lastTs = ts;
    storm.elapsed += dt;
    if (storm.running) {
      storm.intensity = Math.min(1, storm.intensity + dt / 1.1);
    } else {
      storm.intensity += (0 - storm.intensity) * Math.min(1, dt * 6);
    }
    var fade = storm.intensity;
    if (!storm.running && fade < 0.03) {
      storm.intensity = 0;
      clearStormCanvas();
      storm.raf = null;
      return;
    }
    var c = ctx;
    c.clearRect(0, 0, storm.w, storm.h);
    spawnRainCanvas(dt);
    updateAndDrawRain(dt, c, fade);
    var surfaceY = storm.h;
    if (waterEl && root) {
      var wr = waterEl.getBoundingClientRect();
      var lr = root.getBoundingClientRect();
      surfaceY = wr.top - lr.top + 4;
    }
    updateAndDrawBeads(dt, c, fade, surfaceY);
    storm.raf = rafFn(stormFrame);
  }

  function startStorm(o) {
    ensureDom();
    o = o || {};
    var duration = Number(o.duration) > 0 ? Number(o.duration) : STORM_MS;
    if (!root || !ctx) return;
    clearStormTimers();
    cancelStormAnim();
    storm.running = true;
    storm.elapsed = 0;
    storm.intensity = 0.38;
    storm.lastTs = 0;
    storm.drops = [];
    storm.beads = [];
    storm.layerCount = [0, 0, 0];
    storm.rainAcc = [0, 0, 0];
    sizeStormCanvas();
    buildRainSprite();
    buildSceneBackdrop();
    if (rippleEl) rippleEl.innerHTML = '';
    root.classList.remove('water');
    root.classList.add('on');
    if (bannerEl) bannerEl.textContent = o.kind === 'backfire' ? '反噬暴雨 · 你正在淋雨' : '12+ 超载 · 暴雨';
    storm.raf = rafFn(stormFrame);

    storm.timers.push(setTimeout(function () { spawnBeads(14, 'upper'); }, 450));
    storm.timers.push(setTimeout(function () { spawnBeads(20, 'upper', true); }, 850));
    storm.timers.push(setTimeout(function () { spawnBeads(18, 'all'); }, 1150));
    storm.timers.push(setTimeout(function () { spawnBeads(22, 'all', true); }, 1750));
    storm.timers.push(setTimeout(function () { spawnBeads(18, 'all'); }, 2350));
    storm.timers.push(setTimeout(function () { spawnBeads(16, 'all', true); }, 2950));
    storm.timers.push(setTimeout(function () { spawnBeads(14, 'lower'); }, 3550));
    storm.timers.push(setTimeout(function () { spawnBeads(8, 'lower'); }, 4400));
    storm.timers.push(setTimeout(function () {
      if (!storm.running || !root) return;
      root.classList.add('water');
      spawnSurfaceRipple();
      startRippleLoop();
    }, 2100));

    storm.endTimer = setTimeout(function () {
      storm.endTimer = null;
      endStormNatural();
    }, duration);
  }

  function extendStorm(duration) {
    if (!storm.running) { startStorm({ duration: duration }); return; }
    var ms = Number(duration) > 0 ? Number(duration) : STORM_MS;
    if (storm.endTimer) clearTimeout(storm.endTimer);
    storm.endTimer = setTimeout(function () {
      storm.endTimer = null;
      endStormNatural();
    }, ms);
  }

  function endStormNatural() {
    if (!storm.running) return;
    storm.running = false;
    stopRippleLoop();
    for (var i = 0; i < storm.timers.length; i++) clearTimeout(storm.timers[i]);
    storm.timers = [];
    if (storm.fadeTimer) clearTimeout(storm.fadeTimer);
    if (root) root.classList.remove('water', 'on');
    storm.fadeTimer = setTimeout(function () {
      storm.fadeTimer = null;
      if (!storm.running) {
        cancelStormAnim();
        clearStormCanvas();
        storm.drops = [];
        storm.beads = [];
        if (rippleEl) rippleEl.innerHTML = '';
      }
    }, 720);
    if (typeof opts.onStormEnd === 'function') {
      try { opts.onStormEnd(); } catch (e) {}
    }
  }

  function stopStorm() {
    ensureDom();
    clearStormTimers();
    cancelStormAnim();
    storm.running = false;
    storm.drops = [];
    storm.beads = [];
    storm.layerCount = [0, 0, 0];
    storm.rainAcc = [0, 0, 0];
    clearStormCanvas();
    if (rippleEl) rippleEl.innerHTML = '';
    if (root) root.classList.remove('on', 'water');
  }

  function reset() {
    stopStorm();
    setTaunts(false);
    setCounter(false);
    hideRemoteTaunt();
    if (bannerEl) bannerEl.textContent = '12+ 超载 · 暴雨';
  }

  function init(options) {
    opts = options || {};
    ensureDom();
    return api;
  }

  var api = {
    init: init,
    startStorm: startStorm,
    extendStorm: extendStorm,
    stopStorm: stopStorm,
    endStorm: stopStorm,
    isRunning: isRunning,
    setTaunts: setTaunts,
    setCounter: setCounter,
    showRemoteTaunt: showRemoteTaunt,
    isTauntText: isTauntText,
    reset: reset,
    reportRects: reportRects,
    STORM_MS: STORM_MS
  };

  global.PokeBattle = api;
})(window);