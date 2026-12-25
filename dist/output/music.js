/* 视频下载喵喵酱 · 原生音乐页（电脑版）
 * 仿 EchoMusic：左侧歌单侧栏 + 发现页（每日推荐/排行榜/风格推荐歌曲卡片） + 底部播放条
 * 数据走主进程 music.cjs（酷狗概念版通道），本地 <audio> 通过 127.0.0.1:17891 代理播放
 */
(function () {
  'use strict';

  var api = window.electronAPI && window.electronAPI.music;
  var $ = function (id) { return document.getElementById(id); };
  var content = $('musicContent');
  var audio = $('musicAudio');
  var musicView = $('musicView');
  if (!content || !audio) return;

  var QUALITY_LABELS = { '128': '标准', '320': '高品', 'flac': '无损' };
  var QUALITY_ORDER = ['128', '320', 'flac'];
  var LS_FAV = 'miao_music_favs';
  var LS_HISTORY = 'miao_music_history';
  var LS_QUALITY = 'miao_music_quality';
  var LS_VOLUME = 'miao_music_volume';
  var LS_AUTO_NEXT = 'miao_music_auto_next';
  var LS_AUTO_FALLBACK = 'miao_music_auto_fallback';
  var LS_TASKBAR_PROGRESS = 'miao_music_taskbar_progress_v1';
  var LS_LOAD_QUEUE = 'miao_music_load_queue_v1';
  var LS_PAUSE_ON_BUFFER = 'miao_music_pause_on_buffer_v1';
  var LS_STALL_TIMEOUT = 'miao_music_stall_timeout_v1';
  var LS_MAX_RECOVER = 'miao_music_max_recover_v1';
  var LS_RESUME_TIMEOUT = 'miao_music_resume_timeout_v1';
  var LS_BTN_POS = 'miao_music_btn_pos_v1';

  var state = {
    ready: false,
    entered: false,
    page: 'home',
    stack: [],
    auth: { loggedIn: false, profile: null, vipType: 0 },
    proxyPort: 17891,
    quality: localStorage.getItem(LS_QUALITY) || '320',
    autoNext: localStorage.getItem(LS_AUTO_NEXT) !== '0',
    autoFallback: localStorage.getItem(LS_AUTO_FALLBACK) !== '0',
    taskbarProgress: localStorage.getItem(LS_TASKBAR_PROGRESS) !== '0',
    loadQueueMode: localStorage.getItem(LS_LOAD_QUEUE) === 'list' ? 'list' : 'current',
    pauseOnBuffer: localStorage.getItem(LS_PAUSE_ON_BUFFER) !== '0',
    stallTimeout: readIntSetting(LS_STALL_TIMEOUT, 8, 0, 60),
    maxRecover: readIntSetting(LS_MAX_RECOVER, 3, 0, 10),
    resumeTimeout: readIntSetting(LS_RESUME_TIMEOUT, 5, 0, 60),
    recoverCount: 0,
    recoverHash: '',
    _stallTimer: null,
    _stallSince: 0,
    _lastPos: 0,
    _goodSince: 0,
    _pausedAt: 0,
    _resumeWatch: null,
    _bufferPaused: false,
    favorites: readLS(LS_FAV, []),
    history: readLS(LS_HISTORY, []),
    home: {
      loaded: false,
      loading: false,
      daily: null,
      styles: null,
      ranks: null,
      styleTags: null,
      styleSelected: [],
      styleGroup: 0,
    },
    search: { keyword: '', loading: false, list: [], total: 0 },
    ranks: { loading: false, list: [], selectedId: '', songsLoading: false, cache: {} },
    lists: {},
    queue: [],
    index: -1,
    current: null,
    playing: false,
    loadingUrl: false,
    retry128: false,
    playSeq: 0,
    urlCache: {},
    qr: { timer: null, key: '', seq: 0, modalOpen: false },
  };

  /* ---------- 小工具 ---------- */
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function readIntSetting(key, fallback, min, max) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null || raw === '') return fallback;
      var n = Math.round(Number(raw));
      if (!isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, n));
    } catch (e) { return fallback; }
  }
  function readLS(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return Array.isArray(v) ? v : fallback;
    } catch (e) { return fallback; }
  }
  function saveLS(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function notifySettingsChanged() {
    try { if (typeof window.__musicSettingsChanged === 'function') window.__musicSettingsChanged(); } catch (e) {}
  }
  function fmtTime(sec) {
    var n = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(n / 60);
    var s = n % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtDate(yyyymmdd) {
    var s = String(yyyymmdd || '');
    if (/^\d{8}$/.test(s)) return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
    return s;
  }
  function hqCover(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    return s.replace('{size}', '400').replace(/^http:\/\//i, 'https://');
  }
  function toast(msg) {
    var el = $('musicToast');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function unwrap(res) {
    if (!res || res.ok === false) return null;
    return res.data != null ? res.data : res;
  }
  function errOf(res) {
    return (res && (res.error || res.message)) || '操作失败';
  }

  var ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 5.8v12.4a.7.7 0 0 0 1.06.6l10.2-6.2a.7.7 0 0 0 0-1.2L9.56 5.2a.7.7 0 0 0-1.06.6Z"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.1"/><rect x="13.5" y="5" width="4" height="14" rx="1.1"/></svg>';
  var ICON_HEART = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 20.5s-7.8-4.6-7.8-10.4a4.5 4.5 0 0 1 7.8-3 4.5 4.5 0 0 1 7.8 3c0 5.8-7.8 10.4-7.8 10.4Z"/></svg>';
  var ICON_HEART_LINE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z"/></svg>';

  function badgesHtml(s) {
    var h = '';
    if (s.vip) h += '<span class="m-badge">VIP</span>';
    if (s.sq) h += '<span class="m-badge sq">SQ</span>';
    return h ? '<div class="m-badges">' + h + '</div>' : '';
  }
  function coverInner(url, fallbackGlyph) {
    var img = url ? '<img src="' + esc(url) + '" alt="" onerror="this.style.display=\'none\'">' : '';
    return img + '<span class="m-cover-empty">' + (fallbackGlyph || '♪') + '</span>';
  }

  /* ---------- 登录态 ---------- */
  function setAuthFromState(d) {
    if (!d) return;
    state.auth.loggedIn = !!d.loggedIn;
    state.auth.profile = d.profile || null;
    state.auth.vipType = Number(d.vipType) || 0;
    if (d.proxyPort) state.proxyPort = Number(d.proxyPort) || state.proxyPort;
    applyAuthUI();
  }

  function applyAuthUI() {
    var logged = state.auth.loggedIn;
    var p = state.auth.profile || {};
    var name = logged ? (p.nickname || '酷狗用户') : '未登录';
    var nameEl = $('mUserName');
    var badgeEl = $('mUserBadge');
    var avEl = $('mUserAvatar');
    var pill = $('mLoginPill');
    if (nameEl) nameEl.textContent = name;
    if (badgeEl) {
      if (logged && (p.vip || state.auth.vipType)) {
        badgeEl.textContent = p.vipLabel || '畅听VIP';
        badgeEl.className = 'm-user-badge vip';
      } else if (logged) {
        badgeEl.textContent = '已登录';
        badgeEl.className = 'm-user-badge';
      } else {
        badgeEl.textContent = '点击登录';
        badgeEl.className = 'm-user-badge';
      }
    }
    if (avEl) {
      if (logged && p.avatar) avEl.innerHTML = '<img src="' + esc(p.avatar) + '" alt="">';
      else avEl.textContent = logged ? name.slice(0, 1) : '喵';
    }
    if (pill) {
      if (logged) pill.textContent = (p.vip || state.auth.vipType) ? (p.vipLabel || '畅听VIP') : ('已登录 · ' + name);
      else pill.textContent = '登录酷狗概念版';
    }
    notifySettingsChanged();
  }

  /* ---------- 页面切换 ---------- */
  function updateChrome() {
    var back = $('mBackBtn');
    if (back) back.classList.toggle('show', state.page !== 'home');
    var btns = document.querySelectorAll('.music-side [data-mpage]');
    for (var i = 0; i < btns.length; i++) {
      var p = btns[i].getAttribute('data-mpage');
      btns[i].classList.toggle('active', p === state.page);
    }
  }

  function goPage(page) {
    if (state.page === page) { renderPage(); return; }
    state.stack.push(state.page);
    if (state.stack.length > 30) state.stack.shift();
    state.page = page;
    renderPage();
  }

  function back() {
    var prev = state.stack.pop();
    state.page = prev || 'home';
    renderPage();
  }

  function setLoading(text) {
    content.innerHTML = '<div class="m-loading-line">' + esc(text || '加载中…') + '</div>';
  }

  function emptyBox(icon, title, desc) {
    return '<div class="m-empty"><span class="big">' + (icon || '🎵') + '</span>' + esc(title || '') + (desc ? '<br>' + esc(desc) : '') + '</div>';
  }

  /* ---------- 按键位置自定义（拖动保存） ---------- */
  var btnEditMode = false;
  var btnDrag = null;
  var BTN_TARGETS = [
    { k: 'login', s: '#mLoginPill' },
    { k: 'search', s: '.m-search' },
    { k: 'topRefresh', s: '#mSideRefreshTop' },
    { k: 'sideRefresh', s: '#mSideRefresh' },
    { k: 'sideSettings', s: '#mMusicSettingsBtn' },
    { k: 'quickFav', s: '.m-quick-btn[data-mpage="favorites"]' },
    { k: 'quickHome', s: '.m-quick-btn[data-mpage="home"]' },
    { k: 'playAll', s: '.m-section-playall' },
    { k: 'mpFav', s: '#mpFav' },
    { k: 'mpList', s: '#mpList' },
    { k: 'mpPrev', s: '#mpPrev' },
    { k: 'mpPlay', s: '#mpPlay' },
    { k: 'mpNext', s: '#mpNext' },
    { k: 'mpQuality', s: '#mpQuality' },
    { k: 'mpVol', s: '#mpVol' },
    { k: 'mpProgress', s: '.mp-progress' }
  ];

  function readBtnPositions() {
    try {
      var raw = localStorage.getItem(LS_BTN_POS);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) { return {}; }
  }

  function saveBtnPositions(pos) {
    try { localStorage.setItem(LS_BTN_POS, JSON.stringify(pos || {})); } catch (e) {}
  }

  function applyBtnPositions() {
    if (!musicView) return;
    var pos = readBtnPositions();
    for (var i = 0; i < BTN_TARGETS.length; i++) {
      var t = BTN_TARGETS[i];
      var el = musicView.querySelector(t.s);
      if (!el) continue;
      el.setAttribute('data-drag-key', t.k);
      el.classList.toggle('m-drag-item', btnEditMode);
      var p = pos[t.k];
      if (p && (Math.abs(Number(p[0])) >= 1 || Math.abs(Number(p[1])) >= 1)) {
        el.style.transform = 'translate3d(' + Math.round(Number(p[0])) + 'px,' + Math.round(Number(p[1])) + 'px,0)';
        el.classList.add('has-offset');
      } else {
        el.style.transform = '';
        el.classList.remove('has-offset');
      }
    }
  }

  function ensureMusicEditBar() {
    var bar = $('musicEditBar');
    if (bar) return bar;
    if (!musicView) return null;
    bar = document.createElement('div');
    bar.id = 'musicEditBar';
    bar.className = 'music-edit-bar';
    bar.innerHTML = '<span class="music-edit-tip">拖动按钮调整位置，松手自动保存</span>' +
      '<button type="button" id="musicEditReset">恢复默认</button>' +
      '<button type="button" id="musicEditDone">完成</button>';
    musicView.appendChild(bar);
    var done = $('musicEditDone');
    if (done) done.addEventListener('click', function () { setBtnEditMode(false); });
    var reset = $('musicEditReset');
    if (reset) reset.addEventListener('click', function () {
      resetBtnPositions();
      toast('已恢复默认按键位置');
    });
    return bar;
  }

  function setBtnEditMode(on) {
    btnEditMode = !!on;
    btnDrag = null;
    if (musicView) musicView.classList.toggle('music-edit-mode', btnEditMode);
    var bar = btnEditMode ? ensureMusicEditBar() : $('musicEditBar');
    if (bar) bar.style.display = btnEditMode ? 'flex' : 'none';
    applyBtnPositions();
    if (btnEditMode) {
      var t = $('musicToast');
      if (t) t.classList.remove('show');
    } else {
      applyBtnPositions();
    }
  }

  function resetBtnPositions() {
    saveBtnPositions({});
    applyBtnPositions();
  }

  function bindBtnPositionDrag() {
    if (!musicView) return;
    musicView.addEventListener('pointerdown', function (e) {
      if (!btnEditMode || btnDrag) return;
      if (e.target.closest && e.target.closest('#musicEditBar')) return;
      var el = e.target.closest ? e.target.closest('.m-drag-item') : null;
      if (!el) return;
      var key = el.getAttribute('data-drag-key');
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      var pos = readBtnPositions();
      var cur = pos[key] || [0, 0];
      var rect = el.getBoundingClientRect();
      var viewRect = musicView.getBoundingClientRect();
      btnDrag = {
        el: el, key: key, pointerId: e.pointerId,
        startX: e.clientX, startY: e.clientY,
        baseX: Number(cur[0]) || 0, baseY: Number(cur[1]) || 0,
        rect: rect, viewRect: viewRect, curX: null, curY: null
      };
      el.classList.add('dragging');
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    }, true);
    musicView.addEventListener('pointermove', function (e) {
      if (!btnDrag) return;
      e.preventDefault();
      e.stopPropagation();
      var d = btnDrag;
      var dx = d.baseX + (e.clientX - d.startX);
      var dy = d.baseY + (e.clientY - d.startY);
      var originLeft = d.rect.left - d.baseX;
      var originTop = d.rect.top - d.baseY;
      var vr = d.viewRect;
      var minDx = vr.left + 4 - originLeft;
      var maxDx = vr.right - 4 - (originLeft + d.rect.width);
      var minDy = vr.top + 4 - originTop;
      var maxDy = vr.bottom - 4 - (originTop + d.rect.height);
      if (maxDx < minDx) dx = 0; else dx = Math.max(minDx, Math.min(maxDx, dx));
      if (maxDy < minDy) dy = 0; else dy = Math.max(minDy, Math.min(maxDy, dy));
      dx = Math.round(dx);
      dy = Math.round(dy);
      d.curX = dx;
      d.curY = dy;
      d.el.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)';
    }, true);
    function finish(e) {
      if (!btnDrag) return;
      e.preventDefault();
      e.stopPropagation();
      var d = btnDrag;
      btnDrag = null;
      d.el.classList.remove('dragging');
      try { d.el.releasePointerCapture(e.pointerId); } catch (err) {}
      if (d.curX === null || d.curY === null) return;
      var pos = readBtnPositions();
      if (Math.abs(d.curX) < 1 && Math.abs(d.curY) < 1) delete pos[d.key];
      else pos[d.key] = [d.curX, d.curY];
      saveBtnPositions(pos);
      d.el.classList.toggle('has-offset', Math.abs(d.curX) >= 1 || Math.abs(d.curY) >= 1);
      notifySettingsChanged();
    }
    musicView.addEventListener('pointerup', finish, true);
    musicView.addEventListener('pointercancel', finish, true);
    musicView.addEventListener('click', function (e) {
      if (!btnEditMode) return;
      if (e.target.closest && e.target.closest('#musicEditBar')) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && btnEditMode) setBtnEditMode(false);
    });
  }

  /* ---------- 歌曲渲染 ---------- */
  function songCard(s, idx, listKey, extraClass) {
    var isCur = state.current && state.current.hash === s.hash;
    var cls = 'm-grid-card' + (isCur && state.playing ? ' playing' : '') + (extraClass ? ' ' + extraClass : '');
    return '<div class="' + cls + '" data-action="play" data-list="' + esc(listKey) + '" data-idx="' + idx + '" title="' + esc(s.name + ' - ' + s.singer) + '">' +
      '<div class="m-grid-cover">' + coverInner(s.cover, '♪') + '<span class="m-grid-play">' + ICON_PLAY + '</span></div>' +
      '<div class="m-grid-main">' +
        '<div class="m-grid-name"><span class="m-grid-name-text">' + esc(s.name) + '</span>' + rowTags(s) + '</div>' +
        '<div class="m-grid-singer">' + esc(s.singer) + '</div>' +
      '</div>' +
      '</div>';
  }

  function songGrid(list, listKey) {
    if (!list || !list.length) return '';
    var html = '<div class="m-song-grid">';
    for (var i = 0; i < list.length; i++) html += songCard(list[i], i, listKey);
    html += '</div>';
    return html;
  }

  function rowTags(s) {
    var h = '';
    if (s.vip) h += '<span class="m-tag-pill">VIP</span>';
    if (s.sq) h += '<span class="m-tag-pill sq">SQ</span>';
    return h;
  }

  function songRows(list, listKey) {
    if (!list || !list.length) return '';
    var html = '<div class="m-list">';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var isCur = state.current && state.current.hash === s.hash;
      html += '<div class="m-row' + (isCur && state.playing ? ' playing' : '') + '" data-action="play" data-list="' + esc(listKey) + '" data-idx="' + i + '">' +
        '<span class="m-row-idx">' + (i + 1) + '</span>' +
        '<div class="m-row-cover">' + coverInner(s.cover, '♪') + '</div>' +
        '<div class="m-row-main">' +
          '<div class="m-row-name"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;">' + esc(s.name) + '</span>' + rowTags(s) + '</div>' +
          '<div class="m-row-singer">' + esc(s.singer) + '</div>' +
        '</div>' +
        (s.album ? '<div class="m-row-album">' + esc(s.album) + '</div>' : '') +
        '<span class="m-row-dur">' + (s.duration ? fmtTime(s.duration) : '') + '</span>' +
        '</div>';
    }
    html += '</div>';
    return html;
  }

  function pageHead(title, desc, listKey) {
    return '<div class="m-page-head"><div><div class="m-page-title">' + esc(title) + '</div>' +
      (desc ? '<div class="m-page-desc">' + esc(desc) + '</div>' : '') + '</div>' +
      (listKey ? '<button class="m-play-all" type="button" data-action="play-all" data-list="' + esc(listKey) + '">▶ 播放全部</button>' : '') +
      '</div>';
  }

  /* ---------- 首页 ---------- */
  function loadHome(force) {
    if (!api) return;
    if (state.home.loading) return;
    if (state.home.loaded && !force) { renderPage(); return; }
    state.home.loading = true;
    if (!state.home.loaded && state.page === 'home') setLoading('正在准备今日推荐…');

    var p1 = api.daily().then(function (r) {
      if (r && r.ok) state.home.daily = r.data;
    }).catch(function () {});
    var p2 = api.styles({ tagids: state.home.styleSelected.join(',') }).then(function (r) {
      if (r && r.ok) {
        state.home.styles = r.data;
        if (r.data.tags && r.data.tags.length) state.home.styleTags = r.data.tags;
        if (!state.home.styleSelected.length && r.data.selected && r.data.selected.length) {
          state.home.styleSelected = r.data.selected.slice();
        }
      }
    }).catch(function () {});
    var p3 = api.ranks().then(function (r) {
      if (r && r.ok) {
        var list = (r.data && r.data.list) || [];
        state.home.ranks = list;
        if (!state.ranks.list.length) state.ranks.list = list;
      }
    }).catch(function () {});

    Promise.all([p1, p2, p3]).then(function () {
      state.home.loading = false;
      state.home.loaded = true;
      renderPage();
    });
  }

  function greeting() {
    var h = new Date().getHours();
    if (h < 6) return '凌晨好';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }

  function stylePanelHtml(showAll) {
    var st = state.home.styles || {};
    var tags = state.home.styleTags || st.tags || [];
    var selected = state.home.styleSelected || [];
    var songs = st.list || [];
    var activeGroup = Math.min(state.home.styleGroup || 0, Math.max(0, tags.length - 1));
    var group = tags[activeGroup];
    var groupHtml = '';
    if (tags.length > 1) {
      groupHtml = '<div class="m-group-tabs">';
      for (var gi = 0; gi < tags.length; gi++) {
        groupHtml += '<button class="m-group-tab' + (gi === activeGroup ? ' active' : '') + '" type="button" data-action="style-group" data-idx="' + gi + '">' + esc(tags[gi].name) + '</button>';
      }
      groupHtml += '</div>';
    }
    var tagHtml = '';
    if (group && group.children) {
      tagHtml = '<div class="m-tag-row">';
      for (var ti = 0; ti < group.children.length; ti++) {
        var tg = group.children[ti];
        var on = selected.indexOf(tg.id) !== -1;
        tagHtml += '<button class="m-tag' + (on ? ' active' : '') + '" type="button" data-action="style-tag" data-id="' + esc(tg.id) + '">' + esc(tg.name) + '</button>';
      }
      tagHtml += '</div>';
    }
    var narrowPreview = false;
    try { narrowPreview = window.matchMedia('(max-width: 1240px)').matches; } catch (e) {}
    var shown = showAll ? songs : songs.slice(0, narrowPreview ? 9 : 12);
    var listKey = 'styleList';
    state.lists[listKey] = shown;
    var bodyHtml = '';
    if (state.home.loading || (state.home.stylesLoading && !songs.length)) {
      bodyHtml = '<div class="m-loading-line">正在加载歌曲…</div>';
    } else if (!shown.length) {
      bodyHtml = emptyBox('🎧', '这个风格暂时没有推荐', '换一个标签试试');
    } else {
      bodyHtml = songGrid(shown, listKey);
    }
    var waveSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12h2.2M8 8.5v7M11.5 5.5v13M15 8v8M18.5 10v4M21 12h-.5"/></svg>';
    var curLabel = group ? group.name : '风格推荐';
    if (selected.length) {
      for (var si = 0; si < tags.length && curLabel === (group ? group.name : ''); si++) {
        for (var sj = 0; sj < tags[si].children.length; sj++) {
          if (tags[si].children[sj].id === selected[0]) { curLabel = tags[si].children[sj].name; break; }
        }
      }
    }
    return '<div class="m-section-head">' +
      '<div class="m-section-title">风格推荐</div>' +
      (showAll ? '' : '<button class="m-section-more" type="button" data-action="more-styles">全部风格 ›</button>') +
      (shown.length ? '<button class="m-section-playall" type="button" data-action="play-all" data-list="' + listKey + '">' + ICON_PLAY + '<span>播放全部</span></button>' : '') +
      '</div>' +
      '<div class="m-panel m-style-panel">' +
      '<div class="m-style-top">' +
        '<div class="m-style-current">' + waveSvg + '<span>' + esc(curLabel) + '</span></div>' +
        groupHtml +
      '</div>' + tagHtml + bodyHtml + '</div>';
  }

  function renderHome() {
    var p = state.auth.profile || {};
    var hello = greeting();
    var title = state.auth.loggedIn && p.nickname ? ('Hi, ' + p.nickname + ' ' + hello) : hello;
    var hour = new Date().getHours();
    var sub = hour < 6 ? '夜深了，放点轻音乐陪你' : (hour < 12 ? '由此开启好心情～' : (hour < 18 ? '今天想听点什么？' : '晚上好，听听今天的推荐吧'));
    var day = new Date().getDate();
    var ranks = state.ranks.list.length ? state.ranks.list : (state.home.ranks || []);
    var topRank = ranks[0] ? ranks[0].name : 'TOP500';
    var playTri = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 5.8v12.4a.7.7 0 0 0 1.06.6l10.2-6.2a.7.7 0 0 0 0-1.2L9.56 5.2a.7.7 0 0 0-1.06.6Z"/></svg>';
    var starIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.6 2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.62 6.9 19.3l.97-5.68L3.75 9.6l5.7-.83L12 3.6Z"/></svg>';
    var html = '<div class="m-home-hero"><div class="m-hello">' + esc(title) + '</div><div class="m-sub">' + esc(sub) + '</div></div>';
    html += '<div class="m-feature-row">' +
      '<button class="m-feature daily" type="button" data-action="go-page" data-page="daily">' +
        '<span class="m-feature-ico green"><span class="d">' + day + '</span></span>' +
        '<span class="m-feature-text"><div class="m-feature-title">每日推荐</div><div class="m-feature-desc">为你量身定制</div></span>' +
        '<span class="m-feature-act">' + playTri + '</span>' +
      '</button>' +
      '<button class="m-feature rank" type="button" data-action="go-page" data-page="ranking">' +
        '<span class="m-feature-ico blue"><span class="d">TOP</span></span>' +
        '<span class="m-feature-text"><div class="m-feature-title">排行榜</div><div class="m-feature-desc">' + esc(topRank) + ' 实时热门趋势</div></span>' +
        '<span class="m-feature-act">' + starIco + '</span>' +
      '</button>' +
    '</div>';
    html += stylePanelHtml(false);
    if (ranks.length) {
      html += '<div class="m-panel"><div class="m-panel-head"><div class="m-panel-title">热门榜单</div>' +
        '<div class="m-panel-sub">点一下直接听榜单歌曲</div></div><div class="m-rank-grid">';
      for (var i = 0; i < Math.min(4, ranks.length); i++) {
        var r = ranks[i];
        html += '<button class="m-rank-card" type="button" data-action="open-rank" data-rank="' + esc(r.id) + '">' +
          '<div class="m-rank-cover">' + coverInner(r.cover, '♛') + '</div>' +
          '<div class="m-rank-meta-wrap"><div class="m-rank-name">' + esc(r.name) + '</div>' +
          '<div class="m-rank-meta">' + (r.songs && r.songs.length ? '更新中 · ' + r.songs.length + ' 首' : '热门榜单') + '</div></div>' +
          '</button>';
      }
      html += '</div></div>';
    }
    content.innerHTML = html;
  }

  /* ---------- 每日推荐 ---------- */
  function renderDaily() {
    var d = state.home.daily || {};
    var list = d.list || [];
    state.lists.daily = list;
    var html = pageHead('每日推荐', (d.date ? fmtDate(d.date) + ' · ' : '') + '根据你的口味每日更新', list.length ? 'daily' : '');
    if (state.home.loading && !list.length) html += '<div class="m-loading-line">正在加载每日推荐…</div>';
    else if (!list.length) html += emptyBox('🎵', '暂时没有推荐歌曲', '稍后再试，或先搜索喜欢的歌');
    else html += songRows(list, 'daily');
    content.innerHTML = html;
  }

  /* ---------- 排行榜 ---------- */
  function ensureRankList() {
    if (state.ranks.list.length || state.ranks.loading) return;
    state.ranks.loading = true;
    api.ranks().then(function (r) {
      state.ranks.loading = false;
      if (r && r.ok) {
        state.ranks.list = (r.data && r.data.list) || [];
        if (state.page === 'ranking') renderPage();
      }
    }).catch(function () { state.ranks.loading = false; });
  }

  function loadRankSongs(id) {
    if (!id || state.ranks.songsLoading) return;
    if (state.ranks.cache[id]) return;
    state.ranks.songsLoading = true;
    var meta = null;
    for (var i = 0; i < state.ranks.list.length; i++) if (String(state.ranks.list[i].id) === String(id)) meta = state.ranks.list[i];
    api.rankSongs({ rankid: id, rankCid: meta ? meta.rankCid : 0, pagesize: 50 }).then(function (r) {
      state.ranks.songsLoading = false;
      if (r && r.ok) state.ranks.cache[id] = (r.data && r.data.list) || [];
      else state.ranks.cache[id] = [];
      if (state.page === 'ranking') renderPage();
    }).catch(function () {
      state.ranks.songsLoading = false;
      state.ranks.cache[id] = [];
      if (state.page === 'ranking') renderPage();
    });
  }

  function selectRank(id) {
    if (!id) return;
    state.ranks.selectedId = String(id);
    if (!state.ranks.cache[state.ranks.selectedId]) loadRankSongs(state.ranks.selectedId);
    if (state.page === 'ranking') renderPage();
  }

  function renderRanking() {
    ensureRankList();
    var ranks = state.ranks.list;
    if (!ranks.length) {
      setLoading(state.ranks.loading ? '正在加载排行榜…' : '暂时没有排行榜数据');
      return;
    }
    if (!state.ranks.selectedId) state.ranks.selectedId = String(ranks[0].id);
    var id = state.ranks.selectedId;
    var selected = null;
    for (var i = 0; i < ranks.length; i++) if (String(ranks[i].id) === id) selected = ranks[i];
    if (!selected) { selected = ranks[0]; state.ranks.selectedId = String(selected.id); id = state.ranks.selectedId; }
    if (!state.ranks.cache[id] && !state.ranks.songsLoading) loadRankSongs(id);
    var songs = state.ranks.cache[id] || [];
    var listKey = 'rank:' + id;
    state.lists[listKey] = songs;

    var html = '<div class="m-page-head"><div><div class="m-page-title">排行榜</div><div class="m-page-desc">酷狗热门榜单，实时更新</div></div></div>';
    html += '<div class="m-rank-grid">';
    for (var j = 0; j < ranks.length; j++) {
      var r = ranks[j];
      html += '<button class="m-rank-card' + (String(r.id) === id ? ' active' : '') + '" type="button" data-action="select-rank" data-rank="' + esc(r.id) + '">' +
        '<div class="m-rank-cover">' + coverInner(r.cover, '♛') + '</div>' +
        '<div class="m-rank-meta-wrap"><div class="m-rank-name">' + esc(r.name) + '</div>' +
        '<div class="m-rank-meta">' + (r.intro ? esc(r.intro) : '热门榜单') + '</div></div>' +
        '</button>';
    }
    html += '</div>';
    html += '<div class="m-page-head" style="margin-top:4px"><div><div class="m-page-title" style="font-size:17px">' + esc(selected.name) + '</div>' +
      '<div class="m-page-desc">' + (songs.length ? '共 ' + songs.length + ' 首' : '榜单歌曲') + '</div></div>' +
      (songs.length ? '<button class="m-play-all" type="button" data-action="play-all" data-list="' + esc(listKey) + '">▶ 播放全部</button>' : '') +
      '</div>';
    if (!songs.length) html += '<div class="m-loading-line">正在加载榜单歌曲…</div>';
    else html += songRows(songs, listKey);
    content.innerHTML = html;
  }

  /* ---------- 搜索 ---------- */
  function doSearch(keyword) {
    var kw = String(keyword || '').trim();
    if (!kw) { toast('先输入歌名或歌手'); return; }
    state.search.keyword = kw;
    state.search.loading = true;
    state.search.list = [];
    state.search.total = 0;
    if (state.page !== 'search') {
      state.stack.push(state.page);
      state.page = 'search';
    }
    renderPage();
    api.search({ keyword: kw, page: 1, pagesize: 30 }).then(function (r) {
      state.search.loading = false;
      if (r && r.ok) {
        state.search.list = (r.data && r.data.list) || [];
        state.search.total = Number(r.data && r.data.total) || state.search.list.length;
      } else {
        state.search.list = [];
        toast(errOf(r) || '搜索失败');
      }
      if (state.page === 'search') renderPage();
    }).catch(function () {
      state.search.loading = false;
      if (state.page === 'search') renderPage();
      toast('搜索失败，请检查网络');
    });
  }

  function renderSearch() {
    var list = state.search.list || [];
    state.lists.search = list;
    var html = pageHead('搜索：' + state.search.keyword, state.search.loading ? '正在搜索…' : ('共找到 ' + (state.search.total || list.length) + ' 首相关歌曲'), (!state.search.loading && list.length) ? 'search' : '');
    if (state.search.loading) html += '<div class="m-loading-line">正在搜索歌曲…</div>';
    else if (!list.length) html += emptyBox('🔍', '没有找到相关歌曲', '换个关键词试试');
    else html += songRows(list, 'search');
    content.innerHTML = html;
  }

  /* ---------- 历史 / 我喜欢 ---------- */
  function renderHistory() {
    var list = state.history || [];
    state.lists.history = list;
    var html = '<div class="m-page-head"><div><div class="m-page-title">播放历史</div><div class="m-page-desc">' + (list.length ? '最近听过 ' + list.length + ' 首' : '听过的歌会出现在这里') + '</div></div>' +
      (list.length ? '<button class="m-login-btn" type="button" data-action="clear-history" style="margin-left:auto">清空</button>' : '') + '</div>';
    if (!list.length) html += emptyBox('🕘', '还没有播放记录', '去发现音乐里挑一首听吧');
    else html += songRows(list, 'history');
    content.innerHTML = html;
  }

  function renderFavorites() {
    var list = state.favorites || [];
    state.lists.favorites = list;
    var html = pageHead('我喜欢', list.length ? '收藏了 ' + list.length + ' 首歌' : '点播放条右边的小爱心收藏歌曲', list.length ? 'favorites' : '');
    if (!list.length) html += emptyBox('🤍', '还没有喜欢的歌', '播放歌曲后点底部爱心就能收藏');
    else html += songRows(list, 'favorites');
    content.innerHTML = html;
  }

  function renderStyleAll() {
    var html = pageHead('风格推荐', '按风格、语种、心情、场景找歌', '');
    html += stylePanelHtml(true);
    content.innerHTML = html;
  }

  function renderPage() {
    updateChrome();
    if (!state.home.loaded && !state.home.loading && (state.page === 'home' || state.page === 'daily' || state.page === 'style')) {
      loadHome(false);
      renderPage();
      return;
    }
    switch (state.page) {
      case 'home': renderHome(); break;
      case 'daily': renderDaily(); break;
      case 'ranking': renderRanking(); break;
      case 'search': renderSearch(); break;
      case 'history': renderHistory(); break;
      case 'favorites': renderFavorites(); break;
      case 'style': renderStyleAll(); break;
      default: renderHome();
    }
    applyBtnPositions();
  }

  /* ---------- 风格标签 ---------- */
  function toggleStyleTag(id) {
    if (!id || state.home.stylesLoading) return;
    var selected = state.home.styleSelected.slice();
    var i = selected.indexOf(id);
    if (i !== -1) {
      if (selected.length > 1) selected.splice(i, 1);
    } else {
      selected.push(id);
    }
    state.home.styleSelected = selected;
    state.home.stylesLoading = true;
    api.styles({ tagids: selected.join(',') }).then(function (r) {
      state.home.stylesLoading = false;
      if (r && r.ok) {
        state.home.styles = r.data;
        if (r.data.tags && r.data.tags.length) state.home.styleTags = r.data.tags;
        if (r.data.selected && r.data.selected.length) state.home.styleSelected = r.data.selected.slice();
      } else {
        toast(errOf(r) || '风格推荐加载失败');
      }
      renderPage();
    }).catch(function () {
      state.home.stylesLoading = false;
      toast('风格推荐加载失败');
      renderPage();
    });
  }

  /* ---------- 播放器 ---------- */
  function isFav(hash) {
    for (var i = 0; i < state.favorites.length; i++) if (state.favorites[i].hash === hash) return true;
    return false;
  }

  function recordHistory(song) {
    if (!song || !song.hash) return;
    var arr = state.history.filter(function (s) { return s.hash !== song.hash; });
    arr.unshift(JSON.parse(JSON.stringify(song)));
    if (arr.length > 100) arr = arr.slice(0, 100);
    state.history = arr;
    saveLS(LS_HISTORY, arr);
  }

  function updateQualityLabel() {
    var btn = $('mpQuality');
    if (btn) btn.textContent = QUALITY_LABELS[state.quality] || '标准';
  }

  function setPlayIcon(playing) {
    var icon = $('mpPlayIcon');
    if (icon) icon.outerHTML = playing ? ICON_PAUSE.replace('<svg ', '<svg id="mpPlayIcon" ') : ICON_PLAY.replace('<svg ', '<svg id="mpPlayIcon" ');
  }

  function updatePlayerUI() {
    var s = state.current;
    var nameEl = $('mpName');
    var singerEl = $('mpSinger');
    var coverEl = $('mpCover');
    if (nameEl) nameEl.textContent = s ? s.name : '未在播放';
    if (singerEl) singerEl.textContent = s ? s.singer : '选一首歌开始听歌';
    if (coverEl) coverEl.innerHTML = s && s.cover ? '<img src="' + esc(s.cover) + '" alt="" onerror="this.style.display=\'none\'">' : '♪';
    var fav = $('mpFav');
    if (fav) {
      var on = !!(s && isFav(s.hash));
      fav.classList.toggle('active', on);
      fav.innerHTML = on ? ICON_HEART : ICON_HEART_LINE;
      fav.title = on ? '取消喜欢' : '我喜欢';
    }
    updateQualityLabel();
    setPlayIcon(!!(s && state.playing));
  }

  function markPlayingUI() {
    var nodes = content.querySelectorAll('[data-action="play"]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var list = state.lists[node.getAttribute('data-list')];
      var idx = Number(node.getAttribute('data-idx'));
      var s = list && list[idx];
      var on = !!(s && state.current && s.hash === state.current.hash && state.playing);
      node.classList.toggle('playing', on);
    }
  }

  function setTaskbarProgressSafe(v) {
    if (!window.electronAPI || !window.electronAPI.setTaskbarProgress) return;
    try { window.electronAPI.setTaskbarProgress(v); } catch (e) {}
  }
  function clearTaskbarProgress() {
    setTaskbarProgressSafe(-1);
  }
  function updateTaskbarProgress(cur, dur) {
    if (!state.taskbarProgress || !state.current || !(dur > 0)) {
      setTaskbarProgressSafe(-1);
      return;
    }
    var ratio = Math.min(1, Math.max(0, cur / dur));
    setTaskbarProgressSafe(ratio);
  }
  function updateProgress() {
    var cur = audio.currentTime || 0;
    var dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (state.current && state.current.duration) || 0;
    var curEl = $('mpCur');
    var durEl = $('mpDur');
    if (curEl) curEl.textContent = fmtTime(cur);
    if (durEl) durEl.textContent = fmtTime(dur);
    var ratio = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    var fill = $('mpFill');
    var knob = $('mpKnob');
    if (fill) fill.style.width = ratio + '%';
    if (knob) knob.style.left = ratio + '%';
    updateTaskbarProgress(cur, dur);
  }

  function proxyUrl(raw) {
    return 'http://127.0.0.1:' + state.proxyPort + '/play?url=' + encodeURIComponent(raw);
  }

  function clearResumeWatch() {
    if (state._resumeWatch) {
      try { clearTimeout(state._resumeWatch); } catch (e) {}
      state._resumeWatch = null;
    }
  }
  function armResumeWatchIfNeeded() {
    clearResumeWatch();
    if (!state.resumeTimeout || state.resumeTimeout <= 0) { state._pausedAt = 0; return; }
    var pausedAt = state._pausedAt || 0;
    state._pausedAt = 0;
    if (!pausedAt || Date.now() - pausedAt < 30000) return;
    var startPos = Number(audio.currentTime) || 0;
    state._resumeWatch = setTimeout(function () {
      state._resumeWatch = null;
      if (!state.current || audio.paused) return;
      var cur = Number(audio.currentTime) || 0;
      if (cur <= startPos + 0.1) {
        toast('恢复播放超时，正在重新加载音频…');
        reloadCurrentAudio(true);
      }
    }, state.resumeTimeout * 1000);
  }
  function reloadCurrentAudio(refreshUrl) {
    if (!state.current) return;
    state._stallSince = 0;
    state._goodSince = 0;
    state._bufferPaused = false;
    clearResumeWatch();
    var seq = ++state.playSeq;
    var q = state.quality || '320';
    if (refreshUrl) {
      try { delete state.urlCache[state.current.hash + '|' + q]; } catch (e) {}
    }
    resolveAndPlay(state.current, seq, { keepTime: true, record: false, refreshUrl: !!refreshUrl });
  }
  function handlePlaybackStuck() {
    if (!state.current || state.loadingUrl) return;
    if (state.recoverHash !== state.current.hash) {
      state.recoverHash = state.current.hash;
      state.recoverCount = 0;
    }
    if (state.maxRecover <= 0 || state.recoverCount >= state.maxRecover) {
      var canNext = state.autoNext && state.queue.length > 1;
      toast(canNext ? '播放卡住，已达到最大恢复次数，自动切到下一首' : '播放卡住，已达到最大恢复次数，请手动切换歌曲');
      state.recoverCount = 0;
      state._goodSince = 0;
      if (canNext) playOffset(1);
      else { try { audio.pause(); } catch (e) {} }
      return;
    }
    state.recoverCount += 1;
    toast('播放卡住，正在自动恢复（' + state.recoverCount + '/' + state.maxRecover + '）');
    reloadCurrentAudio(true);
  }
  function checkStall() {
    if (!state.playing || audio.paused || !state.current || state.loadingUrl || state._bufferPaused) return;
    var cur = Number(audio.currentTime) || 0;
    var now = Date.now();
    if (cur > state._lastPos + 0.08) {
      state._lastPos = cur;
      state._stallSince = 0;
      if (state.recoverCount > 0) {
        if (!state._goodSince) state._goodSince = now;
        else if (now - state._goodSince >= 15000) { state.recoverCount = 0; state._goodSince = 0; }
      }
      return;
    }
    state._goodSince = 0;
    if (!state._stallSince) { state._stallSince = now; return; }
    if (state.stallTimeout > 0 && now - state._stallSince >= state.stallTimeout * 1000) {
      state._stallSince = 0;
      handlePlaybackStuck();
    }
  }
  function startStallMonitor() {
    if (state._stallTimer) return;
    state._stallTimer = setInterval(checkStall, 1000);
  }
  function resumeFromBufferPause() {
    if (!state._bufferPaused) return;
    state._bufferPaused = false;
    state._pausedAt = 0;
    try {
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function resetPlaybackGuards(song) {
    clearResumeWatch();
    state.recoverCount = 0;
    state.recoverHash = song && song.hash ? song.hash : '';
    state._stallSince = 0;
    state._goodSince = 0;
    state._lastPos = 0;
    state._pausedAt = 0;
    state._bufferPaused = false;
  }

  function startAudio(rawUrl, song, seq, opts) {
    if (seq !== state.playSeq) return;
    var o = opts || {};
    var keepTime = o.keepTime ? Number(audio.currentTime) || 0 : 0;
    var proxy = proxyUrl(rawUrl);
    state.loadingUrl = false;
    state.retry128 = o.forceQuality === '128';
    state._bufferPaused = false;
    state._stallSince = 0;
    state._lastPos = keepTime;
    try { audio.pause(); } catch (e) {}
    audio.src = proxy;
    try { audio.load(); } catch (e) {}
    if (keepTime > 0) {
      var seekOnce = function () {
        audio.removeEventListener('loadedmetadata', seekOnce);
        try {
          var max = isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - 0.5) : keepTime;
          audio.currentTime = Math.min(keepTime, max);
        } catch (e) {}
      };
      audio.addEventListener('loadedmetadata', seekOnce);
    }
    if (o.record !== false) recordHistory(song);
    if (state.page === 'history' && o.record !== false) renderPage();
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function () {
        if (seq !== state.playSeq) return;
        state.playing = false;
        setPlayIcon(false);
        markPlayingUI();
      });
    }
  }

  function resolveAndPlay(song, seq, opts) {
    var o = opts || {};
    var q = o.forceQuality || state.quality || '320';
    var key = song.hash + '|' + q;
    if (!o.forceQuality && !o.refreshUrl && state.urlCache[key]) {
      startAudio(state.urlCache[key], song, seq, o);
      return;
    }
    state.loadingUrl = true;
    var nameEl = $('mpName');
    if (nameEl) nameEl.textContent = song.name + '（加载中…）';
    api.songUrl({
      hash: (song.hashes && song.hashes[q]) || song.hash,
      albumAudioId: song.albumAudioId,
      albumId: song.albumId,
      quality: q,
    }).then(function (res) {
      if (seq !== state.playSeq) return;
      state.loadingUrl = false;
      if (res && res.ok && res.data && res.data.url) {
        state.urlCache[key] = res.data.url;
        if (res.data.coverRaw && !song.cover) song.cover = hqCover(res.data.coverRaw);
        if (res.data.duration && !song.duration) song.duration = res.data.duration;
        updatePlayerUI();
        startAudio(res.data.url, song, seq, o);
      } else {
        updatePlayerUI();
        setPlayIcon(false);
        markPlayingUI();
        var msg = errOf(res) || '获取播放地址失败';
        toast(msg + (res && res.needVip && !state.auth.loggedIn ? '（点左上角登录酷狗概念版）' : ''));
        if (res && res.needVip && !state.auth.loggedIn) setTimeout(openLoginModal, 800);
      }
    }).catch(function () {
      if (seq !== state.playSeq) return;
      state.loadingUrl = false;
      updatePlayerUI();
      toast('网络异常，获取播放地址失败');
    });
  }

  function playFromList(list, idx, opts) {
    if (!list || !list[idx]) return;
    var o = opts || {};
    var song = list[idx];
    if (!song.hash) { toast('这首歌暂时没有播放地址'); return; }
    var useList = !!o.fullList || state.loadQueueMode !== 'current';
    state.queue = useList ? list.slice() : [song];
    state.index = useList ? idx : 0;
    state.current = song;
    state.playing = false;
    resetPlaybackGuards(song);
    clearTaskbarProgress();
    var seq = ++state.playSeq;
    updatePlayerUI();
    markPlayingUI();
    resolveAndPlay(song, seq, o);
  }

  function togglePlay() {
    if (!state.current) {
      var list = state.lists[state.page] || [];
      if (list.length) { playFromList(list, 0); return; }
      if (state.queue.length) { playFromList(state.queue, Math.max(0, state.index)); return; }
      toast('先挑一首歌开始播放吧');
      return;
    }
    if (!audio.src) {
      var seq = ++state.playSeq;
      resolveAndPlay(state.current, seq);
      return;
    }
    if (audio.paused) {
      state._pausedAt = state._pausedAt || Date.now();
      var p = audio.play();
      if (p && p.catch) p.catch(function () { toast('播放失败，换一首试试'); });
    } else {
      state._bufferPaused = false;
      clearResumeWatch();
      audio.pause();
    }
  }

  function playOffset(delta) {
    if (!state.queue.length) {
      if (state.current) return;
      togglePlay();
      return;
    }
    if (state.queue.length <= 1) return;
    var next = state.index + delta;
    if (next < 0) next = state.queue.length - 1;
    if (next >= state.queue.length) next = 0;
    playFromList(state.queue, next);
  }

  function toggleFav() {
    var s = state.current;
    if (!s) { toast('先播放一首歌再收藏'); return; }
    if (isFav(s.hash)) {
      state.favorites = state.favorites.filter(function (x) { return x.hash !== s.hash; });
      toast('已取消喜欢');
    } else {
      state.favorites.unshift(JSON.parse(JSON.stringify(s)));
      toast('已添加到我喜欢');
    }
    saveLS(LS_FAV, state.favorites);
    updatePlayerUI();
    if (state.page === 'favorites') renderPage();
  }

  function applyQuality(q, opts) {
    if (QUALITY_ORDER.indexOf(q) < 0) q = '320';
    var changed = state.quality !== q;
    state.quality = q;
    try { localStorage.setItem(LS_QUALITY, q); } catch (e) {}
    updateQualityLabel();
    notifySettingsChanged();
    if (changed && state.current && audio.src && !(opts && opts.noReload)) {
      var seq = ++state.playSeq;
      resolveAndPlay(state.current, seq, { keepTime: true, record: false });
    }
    return changed;
  }

  function changeQuality() {
    var i = QUALITY_ORDER.indexOf(state.quality);
    var next = QUALITY_ORDER[(i + 1) % QUALITY_ORDER.length];
    applyQuality(next);
    toast('音质已切换：' + (QUALITY_LABELS[state.quality] || state.quality));
  }

  /* ---------- 登录弹窗 ---------- */
  function stopQr() {
    if (state.qr.timer) { clearTimeout(state.qr.timer); state.qr.timer = null; }
    state.qr.seq += 1;
  }

  function openLoginModal() {
    state.qr.modalOpen = true;
    var modal = $('musicLoginModal');
    if (modal) { modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false'); }
    var card = $('mLoginCard');
    if (card) card.style.width = '';
    if (state.auth.loggedIn) renderLoggedInModal();
    else startQr();
  }

  function closeLoginModal() {
    state.qr.modalOpen = false;
    stopQr();
    var modal = $('musicLoginModal');
    if (modal) { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); }
  }

  function setQrStatus(text, cls) {
    var el = $('mLoginStatus');
    if (!el) return;
    el.textContent = text;
    el.className = 'm-login-status' + (cls ? ' ' + cls : '');
  }

  function qrActionsHtml(expired) {
    return (expired ? '<button class="m-login-btn primary" type="button" data-login-action="refresh">刷新二维码</button>' : '') +
      '<button class="m-login-btn" type="button" data-login-action="close">关闭</button>';
  }

  function startQr() {
    stopQr();
    var seq = state.qr.seq;
    state.qr.key = '';
    $('mLoginBody').innerHTML =
      '<div class="m-login-title">登录酷狗概念版</div>' +
      '<div class="m-login-sub">用手机上的酷狗概念版 App 扫码登录<br>登录后账号 VIP 权益会自动带到音乐页</div>' +
      '<div class="m-qr-wrap" id="mQrWrap">正在生成二维码…</div>' +
      '<div class="m-login-status" id="mLoginStatus">正在获取二维码…</div>' +
      '<div class="m-login-actions" id="mLoginActions">' + qrActionsHtml(false).replace(/<button class="m-login-btn" type="button" data-login-action="close">关闭<\/button>/, '') + '</div>';
    if (!api) { setQrStatus('当前环境不支持音乐登录', 'err'); return; }
    api.loginQr().then(function (res) {
      if (seq !== state.qr.seq || !state.qr.modalOpen) return;
      if (!res || !res.ok) {
        var wrap = $('mQrWrap');
        if (wrap) wrap.textContent = '二维码生成失败';
        setQrStatus(errOf(res) || '获取登录二维码失败', 'err');
        var act = $('mLoginActions');
        if (act) act.innerHTML = '<button class="m-login-btn primary" type="button" data-login-action="refresh">重试</button><button class="m-login-btn" type="button" data-login-action="close">关闭</button>';
        return;
      }
      state.qr.key = res.data.key;
      var qrWrap = $('mQrWrap');
      if (qrWrap) qrWrap.innerHTML = res.data.qrImage ? '<img src="' + esc(res.data.qrImage) + '" alt="酷狗登录二维码">' : '二维码加载失败';
      setQrStatus('请用酷狗概念版 App 扫一扫');
      schedulePoll(seq, 2500);
    }).catch(function () {
      if (seq !== state.qr.seq) return;
      setQrStatus('获取二维码失败，请检查网络后重试', 'err');
    });
  }

  function schedulePoll(seq, delay) {
    if (seq !== state.qr.seq || !state.qr.modalOpen) return;
    state.qr.timer = setTimeout(function () { pollQr(seq); }, delay || 2500);
  }

  function pollQr(seq) {
    if (seq !== state.qr.seq || !state.qr.modalOpen || !state.qr.key) return;
    api.loginCheck({ key: state.qr.key }).then(function (res) {
      if (seq !== state.qr.seq || !state.qr.modalOpen) return;
      if (!res || !res.ok) { schedulePoll(seq, 3000); return; }
      var st = Number(res.data && res.data.status);
      if (st === 1) {
        setQrStatus('请用酷狗概念版 App 扫一扫');
        schedulePoll(seq, 2500);
      } else if (st === 2) {
        setQrStatus('已扫码，请在手机上确认登录');
        schedulePoll(seq, 1800);
      } else if (st === 0) {
        setQrStatus('二维码已过期，请点下方刷新', 'err');
        var act = $('mLoginActions');
        if (act) act.innerHTML = qrActionsHtml(true);
        stopQr();
      } else if (st === 4) {
        stopQr();
        setQrStatus('登录成功，正在进入…', 'ok');
        state.auth.loggedIn = true;
        state.auth.profile = (res.data && res.data.profile) || state.auth.profile || { nickname: '酷狗用户' };
        state.auth.vipType = Number(res.data && res.data.vipType) || 0;
        applyAuthUI();
        var act2 = $('mLoginActions');
        if (act2) act2.innerHTML = '';
        setTimeout(function () {
          if (!state.qr.modalOpen) return;
          closeLoginModal();
          toast('酷狗概念版登录成功');
          loadHome(true);
          if (state.page !== 'home') renderPage();
        }, 700);
      } else {
        schedulePoll(seq, 2500);
      }
    }).catch(function () {
      schedulePoll(seq, 3000);
    });
  }

  function renderLoggedInModal() {
    stopQr();
    var p = state.auth.profile || {};
    var name = p.nickname || '酷狗用户';
    var badge = (p.vip || state.auth.vipType) ? (p.vipLabel || '畅听VIP') : '已登录';
    var av = p.avatar ? '<img src="' + esc(p.avatar) + '" alt="">' : esc(name.slice(0, 1));
    $('mLoginBody').innerHTML =
      '<div class="m-login-title">酷狗概念版账号</div>' +
      '<div class="m-login-sub">登录状态已保存在本机，下次打开自动生效</div>' +
      '<div class="m-login-user"><div class="m-avatar">' + av + '</div><div style="min-width:0"><div class="m-login-user-name">' + esc(name) + '</div>' +
      '<div class="m-login-user-desc">' + esc(badge) + '</div></div></div>' +
      '<div class="m-login-status" id="mLoginStatus"></div>' +
      '<div class="m-login-actions">' +
        '<button class="m-login-btn" type="button" data-login-action="refresh-profile">刷新资料</button>' +
        '<button class="m-login-btn primary" type="button" data-login-action="close">完成</button>' +
        '<button class="m-login-btn" type="button" data-login-action="logout" style="color:#dc2626">退出登录</button>' +
      '</div>';
  }

  function refreshProfile() {
    if (!state.auth.loggedIn) { toast('还没有登录酷狗概念版'); return; }
    $('mLoginBody').querySelector('.m-login-status') && setQrStatus('正在刷新…');
    api.profile().then(function (res) {
      if (res && res.ok && res.data) {
        state.auth.loggedIn = !!res.data.loggedIn;
        state.auth.profile = res.data.profile || state.auth.profile;
        state.auth.vipType = Number(res.data.vipType) || 0;
        applyAuthUI();
        if (state.qr.modalOpen) renderLoggedInModal();
        notifySettingsChanged();
        toast('资料已更新');
      }
    }).catch(function () {});
  }

  function doLogout() {
    api.logout().then(function () {
      state.auth = { loggedIn: false, profile: null, vipType: 0 };
      applyAuthUI();
      closeLoginModal();
      toast('已退出酷狗账号');
      loadHome(true);
    }).catch(function () { toast('退出失败'); });
  }

  function showQueueModal() {
    stopQr();
    state.qr.modalOpen = true;
    var modal = $('musicLoginModal');
    if (modal) { modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false'); }
    var card = $('mLoginCard');
    if (card) card.style.width = '430px';
    var list = state.queue || [];
    var html = '<div class="m-login-title" style="text-align:left">播放列表（' + list.length + '）</div>';
    if (!list.length) {
      html += emptyBox('🎵', '播放列表是空的', '播放歌曲后会自动加入列表');
    } else {
      html += '<div class="m-list" style="margin-top:12px;max-height:330px;overflow-y:auto;text-align:left">';
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        var cur = state.current && state.current.hash === s.hash;
        html += '<div class="m-row' + (cur ? ' playing' : '') + '" data-qidx="' + i + '" style="padding:7px 10px">' +
          '<span class="m-row-idx" style="width:18px">' + (cur ? '♪' : (i + 1)) + '</span>' +
          '<div class="m-row-main"><div class="m-row-name">' + esc(s.name) + '</div><div class="m-row-singer">' + esc(s.singer) + '</div></div>' +
          '<span class="m-row-dur">' + (s.duration ? fmtTime(s.duration) : '') + '</span></div>';
      }
      html += '</div>';
    }
    html += '<div class="m-login-actions"><button class="m-login-btn primary" type="button" data-login-action="close">关闭</button></div>';
    $('mLoginBody').innerHTML = html;
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    var side = document.querySelector('.music-side');
    if (side) {
      side.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mpage]');
        if (!b) return;
        var page = b.getAttribute('data-mpage');
        if (page === 'home') { state.stack = []; state.page = 'home'; renderPage(); loadHome(false); }
        else goPage(page);
      });
    }
    var userCard = $('mUserCard');
    if (userCard) {
      userCard.addEventListener('click', openLoginModal);
      userCard.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLoginModal(); } });
    }
    var pill = $('mLoginPill');
    if (pill) pill.addEventListener('click', openLoginModal);
    var backBtn = $('mBackBtn');
    if (backBtn) backBtn.addEventListener('click', back);
    var refreshHomeBtns = [$('mSideRefresh'), $('mSideRefreshTop')];
    var layoutEditBtn = $('mSideLayoutEdit');
    if (layoutEditBtn) layoutEditBtn.addEventListener('click', function () { setBtnEditMode(true); });
    for (var ri = 0; ri < refreshHomeBtns.length; ri++) {
      (function (btn) {
        if (!btn) return;
        btn.addEventListener('click', function () {
          if (state.page === 'home') {
            loadHome(true);
            toast('正在刷新推荐…');
          } else {
            state.stack = [];
            state.page = 'home';
            renderPage();
            loadHome(false);
          }
        });
      })(refreshHomeBtns[ri]);
    }

    var searchBtn = $('mSearchBtn');
    var searchInput = $('mSearchInput');
    if (searchBtn) searchBtn.addEventListener('click', function () { doSearch(searchInput ? searchInput.value : ''); });
    if (searchInput) searchInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(searchInput.value); });

    var playBtn = $('mpPlay');
    if (playBtn) playBtn.addEventListener('click', togglePlay);
    var prevBtn = $('mpPrev');
    if (prevBtn) prevBtn.addEventListener('click', function () { playOffset(-1); });
    var nextBtn = $('mpNext');
    if (nextBtn) nextBtn.addEventListener('click', function () { playOffset(1); });
    var favBtn = $('mpFav');
    if (favBtn) favBtn.addEventListener('click', toggleFav);
    var qBtn = $('mpQuality');
    if (qBtn) qBtn.addEventListener('click', changeQuality);
    var listBtn = $('mpList');
    if (listBtn) listBtn.addEventListener('click', showQueueModal);

    var bar = $('mpBar');
    if (bar) bar.addEventListener('click', function (e) {
      if (!state.current || !isFinite(audio.duration) || audio.duration <= 0) return;
      var rect = bar.getBoundingClientRect();
      var ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      try { audio.currentTime = ratio * audio.duration; } catch (err) {}
    });
    var vol = $('mpVol');
    if (vol) {
      var rawVol = localStorage.getItem(LS_VOLUME);
      var savedVol = (rawVol == null || rawVol === '') ? NaN : Number(rawVol);
      var initVol = Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 100 ? savedVol : 100;
      vol.value = initVol;
      audio.volume = initVol / 100;
      vol.addEventListener('input', function () {
        var v = Math.max(0, Math.min(100, Number(vol.value) || 0));
        audio.volume = v / 100;
        try { localStorage.setItem(LS_VOLUME, String(v)); } catch (err) {}
        notifySettingsChanged();
      });
    }

    audio.addEventListener('play', function () {
      state.playing = true;
      state._stallSince = 0;
      state._goodSince = 0;
      state._lastPos = Number(audio.currentTime) || 0;
      armResumeWatchIfNeeded();
      setPlayIcon(true);
      markPlayingUI();
    });
    audio.addEventListener('playing', function () {
      state._bufferPaused = false;
      state.playing = true;
      setPlayIcon(true);
      markPlayingUI();
    });
    audio.addEventListener('pause', function () {
      state.playing = false;
      clearResumeWatch();
      state._pausedAt = Date.now();
      setPlayIcon(false);
      markPlayingUI();
    });
    audio.addEventListener('waiting', function () {
      if (!state.pauseOnBuffer || !state.current || state.loadingUrl) return;
      if (audio.paused || !state.playing || state._bufferPaused) return;
      state._bufferPaused = true;
      try { audio.pause(); } catch (e) {}
    });
    audio.addEventListener('canplay', resumeFromBufferPause);
    audio.addEventListener('loadeddata', resumeFromBufferPause);
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', updateProgress);
    audio.addEventListener('durationchange', updateProgress);
    audio.addEventListener('ended', function () {
      clearResumeWatch();
      if (state.autoNext && state.queue.length > 1) {
        playOffset(1);
      } else {
        state.playing = false;
        setPlayIcon(false);
        markPlayingUI();
        try { audio.pause(); audio.currentTime = 0; } catch (e) {}
        updateProgress();
        clearTaskbarProgress();
      }
    });
    audio.addEventListener('error', function () {
      if (!state.current) return;
      if (state.autoFallback && !state.retry128 && state.quality !== '128') {
        var seq = ++state.playSeq;
        resolveAndPlay(state.current, seq, { forceQuality: '128', keepTime: true, record: false });
      } else {
        state.playing = false;
        setPlayIcon(false);
        markPlayingUI();
        clearTaskbarProgress();
        toast('音频加载失败，换一首试试');
      }
    });

    content.addEventListener('click', function (e) {
      var t = e.target.closest('[data-action]');
      if (!t) return;
      var action = t.getAttribute('data-action');
      if (action === 'play') {
        var list = state.lists[t.getAttribute('data-list')];
        playFromList(list, Number(t.getAttribute('data-idx')));
      } else if (action === 'play-all') {
        var l = state.lists[t.getAttribute('data-list')];
        if (l && l.length) playFromList(l, 0, { fullList: true });
      } else if (action === 'go-page') {
        goPage(t.getAttribute('data-page'));
      } else if (action === 'more-styles') {
        goPage('style');
      } else if (action === 'open-rank') {
        goPage('ranking');
        selectRank(t.getAttribute('data-rank'));
      } else if (action === 'select-rank') {
        selectRank(t.getAttribute('data-rank'));
      } else if (action === 'style-tag') {
        toggleStyleTag(t.getAttribute('data-id'));
      } else if (action === 'style-group') {
        state.home.styleGroup = Number(t.getAttribute('data-idx')) || 0;
        renderPage();
      } else if (action === 'clear-history') {
        state.history = [];
        saveLS(LS_HISTORY, state.history);
        renderPage();
      }
    });

    var modal = $('musicLoginModal');
    var closeBtn = $('mLoginClose');
    if (closeBtn) closeBtn.addEventListener('click', closeLoginModal);
    if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) closeLoginModal(); });
    var loginBody = $('mLoginBody');
    if (loginBody) loginBody.addEventListener('click', function (e) {
      var qrow = e.target.closest('[data-qidx]');
      if (qrow) {
        var idx = Number(qrow.getAttribute('data-qidx'));
        closeLoginModal();
        playFromList(state.queue, idx);
        return;
      }
      var b = e.target.closest('[data-login-action]');
      if (!b) return;
      var act = b.getAttribute('data-login-action');
      if (act === 'refresh') startQr();
      else if (act === 'close') closeLoginModal();
      else if (act === 'logout') doLogout();
      else if (act === 'refresh-profile') refreshProfile();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.qr.modalOpen) closeLoginModal();
    });
  }

  function init() {
    if (state.ready) return;
    state.ready = true;
    bindEvents();
    bindBtnPositionDrag();
    applyBtnPositions();
    startStallMonitor();
    updateQualityLabel();
    updatePlayerUI();
    updateProgress();
    applyAuthUI();
    if (!api) {
      content.innerHTML = emptyBox('🎵', '音乐模块未就绪', '请重启电脑版后再试');
    }
  }

  function onEnter() {
    init();
    state.entered = true;
    applyAuthUI();
    if (api) {
      api.getState().then(function (res) {
        var d = unwrap(res);
        if (d) setAuthFromState(d);
        if (state.page === 'home' && state.home.loaded) renderPage();
      }).catch(function () {});
      if (!state.home.loaded && !state.home.loading) loadHome(false);
      else renderPage();
    }
  }

  /* ---------- 供外部设置弹窗调用的音乐设置接口 ---------- */
  function setVolumeValue(v) {
    var n = Number(v);
    if (!isFinite(n)) n = 100;
    n = Math.max(0, Math.min(100, Math.round(n)));
    audio.volume = n / 100;
    var vol = $('mpVol');
    if (vol) vol.value = String(n);
    try { localStorage.setItem(LS_VOLUME, String(n)); } catch (e) {}
    notifySettingsChanged();
    return n;
  }

  window.__musicGetSettings = function () {
    var p = state.auth.profile || {};
    var vip = !!(p.vip || state.auth.vipType);
    return {
      quality: state.quality,
      qualityLabel: QUALITY_LABELS[state.quality] || '高品',
      volume: Math.round((typeof audio.volume === 'number' ? audio.volume : 1) * 100),
      autoNext: !!state.autoNext,
      autoFallback: !!state.autoFallback,
      loadQueue: state.loadQueueMode === 'list' ? 'list' : 'current',
      taskbarProgress: !!state.taskbarProgress,
      pauseOnBuffer: !!state.pauseOnBuffer,
      stallTimeout: state.stallTimeout,
      maxRecover: state.maxRecover,
      resumeTimeout: state.resumeTimeout,
      loggedIn: !!state.auth.loggedIn,
      profile: {
        nickname: p.nickname || '',
        avatar: p.avatar || '',
        vip: vip,
        vipLabel: vip ? (p.vipLabel || '畅听VIP') : '已登录',
      },
      historyCount: (state.history || []).length,
      favCount: (state.favorites || []).length,
    };
  };
  window.__musicSetQuality = function (q) {
    var changed = applyQuality(q);
    return { quality: state.quality, changed: changed };
  };
  window.__musicSetVolume = setVolumeValue;
  window.__musicSetAutoNext = function (on) {
    state.autoNext = !!on;
    try { localStorage.setItem(LS_AUTO_NEXT, state.autoNext ? '1' : '0'); } catch (e) {}
    notifySettingsChanged();
    return state.autoNext;
  };
  window.__musicSetFallback = function (on) {
    state.autoFallback = !!on;
    try { localStorage.setItem(LS_AUTO_FALLBACK, state.autoFallback ? '1' : '0'); } catch (e) {}
    notifySettingsChanged();
    return state.autoFallback;
  };
  window.__musicSetLoadQueue = function (mode) {
    state.loadQueueMode = mode === 'list' ? 'list' : 'current';
    try { localStorage.setItem(LS_LOAD_QUEUE, state.loadQueueMode); } catch (e) {}
    notifySettingsChanged();
    return state.loadQueueMode;
  };
  window.__musicSetTaskbarProgress = function (on) {
    state.taskbarProgress = !!on;
    try { localStorage.setItem(LS_TASKBAR_PROGRESS, state.taskbarProgress ? '1' : '0'); } catch (e) {}
    if (state.taskbarProgress) updateProgress();
    else clearTaskbarProgress();
    notifySettingsChanged();
    return state.taskbarProgress;
  };
  window.__musicSetPauseOnBuffer = function (on) {
    state.pauseOnBuffer = !!on;
    try { localStorage.setItem(LS_PAUSE_ON_BUFFER, state.pauseOnBuffer ? '1' : '0'); } catch (e) {}
    if (!state.pauseOnBuffer && state._bufferPaused) resumeFromBufferPause();
    notifySettingsChanged();
    return state.pauseOnBuffer;
  };
  window.__musicSetStallTimeout = function (v) {
    if (v === '' || v == null) return state.stallTimeout;
    var n = Math.round(Number(v));
    if (!isFinite(n)) return state.stallTimeout;
    n = Math.max(0, Math.min(60, n));
    state.stallTimeout = n;
    state._stallSince = 0;
    try { localStorage.setItem(LS_STALL_TIMEOUT, String(n)); } catch (e) {}
    notifySettingsChanged();
    return n;
  };
  window.__musicSetMaxRecover = function (v) {
    if (v === '' || v == null) return state.maxRecover;
    var n = Math.round(Number(v));
    if (!isFinite(n)) return state.maxRecover;
    n = Math.max(0, Math.min(10, n));
    state.maxRecover = n;
    try { localStorage.setItem(LS_MAX_RECOVER, String(n)); } catch (e) {}
    notifySettingsChanged();
    return n;
  };
  window.__musicSetResumeTimeout = function (v) {
    if (v === '' || v == null) return state.resumeTimeout;
    var n = Math.round(Number(v));
    if (!isFinite(n)) return state.resumeTimeout;
    n = Math.max(0, Math.min(60, n));
    state.resumeTimeout = n;
    if (!n) clearResumeWatch();
    try { localStorage.setItem(LS_RESUME_TIMEOUT, String(n)); } catch (e) {}
    notifySettingsChanged();
    return n;
  };
  window.__musicClearHistory = function () {
    state.history = [];
    saveLS(LS_HISTORY, state.history);
    if (state.page === 'history') renderPage();
    notifySettingsChanged();
    return true;
  };
  window.__musicClearFavorites = function () {
    state.favorites = [];
    saveLS(LS_FAV, state.favorites);
    updatePlayerUI();
    if (state.page === 'favorites') renderPage();
    notifySettingsChanged();
    return true;
  };
  window.__musicOpenLogin = function () { openLoginModal(); };
  window.__musicRefreshProfile = function () { refreshProfile(); };
  window.__musicEnterButtonEdit = function () { init(); setBtnEditMode(true); };
  window.__musicExitButtonEdit = function () { setBtnEditMode(false); };
  window.__musicResetButtonPos = resetBtnPositions;
  window.__musicGetButtonPositions = readBtnPositions;
  window.__musicSyncState = function () {
    if (!api) return Promise.resolve(false);
    return api.getState().then(function (res) {
      var d = unwrap(res);
      if (d) setAuthFromState(d);
      return true;
    }).catch(function () { return false; });
  };

  window.__musicOnEnter = onEnter;
  window.__musicPause = function () {
    try { if (audio && !audio.paused) audio.pause(); } catch (e) {}
    state.playing = false;
    setPlayIcon(false);
    markPlayingUI();
  };
})();