/*
 * 视频下载喵喵酱 · 原生音乐模块
 * 走酷狗概念版（platform=lite）公开接口：搜索 / 每日推荐 / 风格推荐 / 排行榜 / 播放地址 / 扫码登录
 * 接口实现来自本目录 music-server（酷狗概念版接口适配层），仅在本机主进程内调用。
 */
const { ipcMain, app } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { URL } = require('url');

const MUSIC_PROXY_PORT = 17891;
const SERVER_DIR = path.join(__dirname, 'music-server');
const MODULE_DIR = path.join(SERVER_DIR, 'module');

let ready = false;
let state = null;
let cookiesBase = null;
let createRequest = null;
let moduleCache = new Map();

function stateFile() {
  const base = process.env.APPDATA
    ? path.join(process.env.APPDATA, 'video-downloader')
    : app.getPath('userData');
  return path.join(base, 'miao-music.json');
}

function loadState() {
  try {
    const obj = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (obj && typeof obj === 'object') return obj;
  } catch (e) {}
  return {};
}

function saveState() {
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(state || {}, null, 2), 'utf8');
  } catch (e) {
    console.error('[music] save state failed:', e.message);
  }
}

function init() {
  if (ready) return;
  process.env.platform = 'lite';
  try {
    require(path.join(SERVER_DIR, 'util', 'runtime.js')).applyCliOverrides(['--platform=lite']);
  } catch (e) {
    console.error('[music] runtime init failed:', e.message);
  }

  const U = require(path.join(SERVER_DIR, 'util', 'util.js'));
  const { cryptoMd5 } = require(path.join(SERVER_DIR, 'util', 'crypto.js'));
  createRequest = require(path.join(SERVER_DIR, 'util', 'request.js')).createRequest;

  state = loadState();
  if (!state.guid) state.guid = cryptoMd5(U.getGuid());
  if (!state.mac) state.mac = '02:00:00:00:00:00';
  if (!state.serverDev) state.serverDev = 'MiaoMusic';
  state.mid = U.calculateMid(state.guid);
  if (!state.webgl) state.webgl = U.generateWebGLHash();
  if (!state.dfid) state.dfid = '-';

  process.env.KUGOU_API_GUID = state.guid;
  process.env.KUGOU_API_MID = state.mid;
  process.env.KUGOU_API_MAC = state.mac;
  process.env.KUGOU_API_DEV = state.serverDev;
  process.env.KUGOU_API_WEBGL = state.webgl;

  cookiesBase = {
    KUGOU_API_PLATFORM: 'lite',
    KUGOU_API_GUID: state.guid,
    KUGOU_API_MID: state.mid,
    KUGOU_API_DEV: state.serverDev,
    KUGOU_API_MAC: state.mac,
    KUGOU_API_WEBGL: state.webgl,
  };
  saveState();
  ready = true;
}

function buildCookies(extra) {
  const c = {
    ...cookiesBase,
    dfid: state.dfid || '-',
    token: state.token || '',
    userid: state.userid || 0,
    t1: state.t1 || '',
    vip_type: state.vip_type || 0,
    vip_token: state.vip_token || '',
  };
  return Object.assign(c, extra || {});
}

async function callModule(name, params = {}, useCookies) {
  init();
  let mod = moduleCache.get(name);
  if (!mod) {
    mod = require(path.join(MODULE_DIR, name + '.js'));
    moduleCache.set(name, mod);
  }
  const cookie = buildCookies(useCookies);
  const useAxios = (opts = {}) => createRequest({
    ...opts,
    ip: '',
    cookie: { ...cookie, ...(opts.cookie || {}) },
  });
  return mod({ ...params, cookie: { ...cookie, ...(params.cookie || {}) } }, useAxios);
}

let devicePromise = null;
function ensureDevice() {
  init();
  if (state.dfid && state.dfid !== '-') return Promise.resolve(state.dfid);
  if (devicePromise) return devicePromise;
  devicePromise = (async () => {
    try {
      const r = await callModule('register_dev', {});
      const dfid = r && r.body && r.body.data && r.body.data.dfid;
      if (dfid) {
        state.dfid = String(dfid);
        saveState();
      }
    } catch (e) {
      console.error('[music] register_dev failed:', e && e.message ? e.message : e);
    } finally {
      devicePromise = null;
    }
    return state.dfid || '-';
  })();
  return devicePromise;
}

function hqCover(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  return s.replace('{size}', '400').replace(/^http:\/\//i, 'https://');
}

function isVipSong(obj, pv) {
  const p = pv && typeof pv === 'object' ? pv : {};
  const pay = Number(obj && (obj.pay_type != null ? obj.pay_type : obj.PayType));
  const privRaw = p.privilege != null ? p.privilege : (obj && (obj.privilege != null ? obj.privilege : obj.Privilege));
  if (pay === 3) return true;
  if (p.pay_type === 3) return true;
  return Number(privRaw) >= 10;
}

function hasSQ(obj, ai) {
  const a = ai || {};
  if (Number(a.filesize_flac) > 0 || a.hash_flac) return true;
  if (obj && Number(obj.SQFileSize) > 0) return true;
  if (obj && obj.hash_flac) return true;
  return false;
}

function normalizeSong(item, fallback) {
  const it = item || {};
  const ai = it.audio_info && typeof it.audio_info === 'object' ? it.audio_info : {};
  const ali = it.album_info && typeof it.album_info === 'object' ? it.album_info : {};
  const pv = it.privilege && typeof it.privilege === 'object' ? it.privilege : null;
  const singers = Array.isArray(it.Singers) && it.Singers.length
    ? it.Singers.map((s) => s && (s.name || s.singer_name)).filter(Boolean).join('、')
    : '';
  const name = it.SongName || it.songname || it.song_name || it.name || it.OriSongName || it.ori_audio_name || (fallback && fallback.name) || '未知歌曲';
  const singer = singers || it.SingerName || it.singer_name || it.author_name || it.singer || it.artist || (fallback && fallback.singer) || '未知歌手';
  const hashes = {};
  if (ai.hash_128) hashes['128'] = String(ai.hash_128).toUpperCase();
  if (ai.hash_320) hashes['320'] = String(ai.hash_320).toUpperCase();
  if (ai.hash_flac) hashes.flac = String(ai.hash_flac).toUpperCase();
  const hash = String(it.FileHash || it.hash || ai.hash_320 || ai.hash_128 || ai.hash_flac || ai.hash_high || it.hash_320 || it.hash_128 || it.hash_flac || it.Hash || (fallback && fallback.hash) || '').toUpperCase();
  if (hash && !hashes['320']) hashes['320'] = hash;
  const albumAudioId = it.album_audio_id != null ? it.album_audio_id
    : it.MixSongID != null ? it.MixSongID
    : it.mixsongid != null ? it.mixsongid
    : it.Audioid != null ? it.Audioid
    : it.scid != null ? it.scid
    : it.audio_id != null ? it.audio_id
    : (fallback && fallback.albumAudioId) || 0;
  const albumId = it.album_id != null ? it.album_id
    : it.AlbumID != null ? it.AlbumID
    : (fallback && fallback.albumId) || 0;
  const coverRaw = it.sizable_cover || it.Image || it.img || it.cover || it.album_img
    || ali.sizable_cover
    || (it.trans_param && it.trans_param.union_cover)
    || (fallback && fallback.coverRaw) || '';
  const durRaw = it.Duration != null ? it.Duration
    : it.timelength != null ? it.timelength
    : it.time_length != null ? it.time_length
    : it.timelength_320 != null ? it.timelength_320
    : it.timeLength != null ? it.timeLength
    : ai.duration_320 != null ? ai.duration_320
    : ai.duration_128 != null ? ai.duration_128
    : ai.duration_flac != null ? ai.duration_flac
    : (fallback && fallback.duration) || 0;
  const duration = Number(durRaw) > 1000 ? Math.round(Number(durRaw) / 1000) : Number(durRaw) || 0;
  return {
    id: String(hash || albumAudioId || Math.random().toString(36).slice(2)),
    hash,
    hashes,
    name: String(name),
    singer: String(singer),
    album: String(it.AlbumName || it.album_name || it.album || ali.album_name || ''),
    cover: hqCover(coverRaw),
    coverRaw: String(coverRaw || ''),
    duration,
    albumAudioId,
    albumId,
    vip: isVipSong(it, pv),
    sq: hasSQ(it, ai),
    fileName: it.FileName || it.filename || '',
  };
}

function ok(data) { return { ok: true, data }; }
function fail(error, extra) { return { ok: false, error: error || '操作失败', ...(extra || {}) }; }

// ---------- 音乐业务 ----------
async function searchSongs(payload) {
  await ensureDevice();
  const keyword = String((payload && payload.keyword) || '').trim();
  if (!keyword) return ok({ list: [], total: 0 });
  const page = Math.max(1, Number(payload && payload.page) || 1);
  const pagesize = Math.min(40, Math.max(1, Number(payload && payload.pagesize) || 24));
  try {
    const r = await callModule('search', { keyword, page, pagesize });
    const body = (r && r.body) || {};
    const lists = (body.data && body.data.lists) || [];
    const list = lists.map((it) => normalizeSong(it)).filter((s) => s.hash);
    return ok({ list, total: Number(body.data && body.data.total) || list.length, keyword });
  } catch (e) {
    const msg = (e && e.body && (e.body.error_msg || e.body.msg || e.body.message)) || (e && e.message) || '搜索失败';
    return fail(msg);
  }
}

function normalizeSongList(list) {
  return (Array.isArray(list) ? list : []).map((it) => normalizeSong(it)).filter((s) => s.hash);
}

async function getDaily() {
  await ensureDevice();
  try {
    const r = await callModule('everyday_recommend', {});
    const d = (r && r.body && r.body.data) || {};
    const list = normalizeSongList(d.song_list);
    return ok({ list, date: d.creation_date || '' });
  } catch (e) {
    return fail((e && e.message) || '每日推荐加载失败');
  }
}

async function getStyles(tagids) {
  await ensureDevice();
  try {
    const r = await callModule('everyday_style_recommend', { tagids: tagids || '' });
    const d = (r && r.body && r.body.data) || {};
    const rawTags = Array.isArray(d.tag_info) ? d.tag_info : [];
    const tags = rawTags.map((grp) => ({
      name: String(grp.name || ''),
      children: (Array.isArray(grp.child) ? grp.child : []).map((c) => ({
        id: String(c.id),
        name: String(c.name),
        isDefault: Number(c.default) === 1,
      })).filter((c) => c.id && c.name),
    })).filter((g) => g.children.length);
    const defaults = tags.flatMap((g) => g.children.filter((c) => c.isDefault).map((c) => c.id));
    let selected = String(tagids || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!selected.length) selected = defaults.length ? defaults : ['S14'];
    return ok({
      title: d.title || '风格推荐',
      tagids: d.tagids || selected.join(','),
      selected,
      tags,
      list: normalizeSongList(d.song_list),
    });
  } catch (e) {
    return fail((e && e.message) || '风格推荐加载失败');
  }
}

async function getRanks() {
  await ensureDevice();
  try {
    const r = await callModule('rank_list', { withsong: 1 });
    const info = (r && r.body && (r.body.data && r.body.data.info || r.body.data && r.body.data.list || r.body.info)) || [];
    const list = (Array.isArray(info) ? info : []).map((it) => ({
      id: String(it.rankid || it.id || ''),
      rankCid: it.rank_cid || 0,
      name: String(it.rankname || it.name || '排行榜'),
      cover: hqCover(it.img_9 || it.album_img_9 || it.img_cover || it.imgurl || it.bannerurl || ''),
      intro: String(it.intro || ''),
      playTimes: Number(it.play_times) || 0,
      songs: normalizeSongList(it.songinfo || []),
    })).filter((r) => r.id);
    return ok({ list });
  } catch (e) {
    return fail((e && e.message) || '排行榜加载失败');
  }
}

async function getRankSongs(payload) {
  await ensureDevice();
  const rankid = (payload && (payload.rankid || payload.id)) || 8888;
  const rankCid = (payload && payload.rankCid) || 0;
  const page = Number(payload && payload.page) || 1;
  const pagesize = Number(payload && payload.pagesize) || 50;
  try {
    const r = await callModule('rank_audio', { rankid, rank_cid: rankCid, page, pagesize });
    const d = (r && r.body && r.body.data) || {};
    return ok({ list: normalizeSongList(d.songlist || d.songs || d.list), total: Number(d.total) || 0 });
  } catch (e) {
    return fail((e && e.message) || '排行榜歌曲加载失败');
  }
}

function pickUrlFromBody(body) {
  if (!body || typeof body !== 'object') return '';
  const urls = body.url || body.urls || body.backupUrl || body.backup_url || [];
  if (Array.isArray(urls) && urls.length) return String(urls[0]);
  if (typeof urls === 'string' && urls) return urls;
  if (body.data) {
    const d = body.data;
    const u = d.url || d.urls || d.play_url || d.playUrl || d.backup_url || d.backupUrl;
    if (Array.isArray(u) && u.length) return String(u[0]);
    if (typeof u === 'string' && u) return u;
  }
  return '';
}

function isBlockedVipBody(body) {
  const b = body || {};
  if (Number(b.priv_status) === 0) return true;
  const fp = Array.isArray(b.fail_process) ? b.fail_process : (Array.isArray(b.failProcess) ? b.failProcess : []);
  if (fp.includes('buy') || fp.includes('pkg') || fp.includes('vip')) return true;
  const code = Number(b.error_code || b.err_code || 0);
  return [35104, 35031, 35001, 35008, 35126].includes(code);
}

async function ensureSongAuth(force) {
  if (!state.token) return '';
  if (!force && state.songAuth) return state.songAuth;
  try {
    const r = await callModule('user_verify', {});
    const auth = r && r.body && r.body.data && r.body.data.auth;
    if (auth) {
      state.songAuth = String(auth);
      saveState();
      return state.songAuth;
    }
  } catch (e) {}
  return '';
}

async function getSongUrl(payload) {
  await ensureDevice();
  const hash = String((payload && payload.hash) || '').toUpperCase();
  if (!hash) return fail('缺少歌曲 hash');
  const albumAudioId = Number(payload && payload.albumAudioId) || 0;
  const albumId = Number(payload && payload.albumId) || 0;
  const qualities = [];
  const reqQ = String((payload && payload.quality) || '320');
  [reqQ, '320', '128'].forEach((q) => { if (q && !qualities.includes(q)) qualities.push(q); });

  let lastVip = false;
  let lastErr = '';
  let needAuthMerge = false;

  for (const q of qualities) {
    try {
      const r = await callModule('song_url', { hash, album_audio_id: albumAudioId, album_id: albumId, quality: q });
      const b = (r && r.body) || {};
      const url = pickUrlFromBody(b);
      if (url) {
        return ok({
          url,
          quality: q,
          ext: b.extName || 'mp3',
          fileSize: b.fileSize || 0,
          duration: Number(b.timeLength) || 0,
          coverRaw: (b.trans_param && b.trans_param.union_cover) || '',
        });
      }
      if (isBlockedVipBody(b)) {
        lastVip = true;
        needAuthMerge = true;
        lastErr = '这首歌需要酷狗概念版 VIP 或购买后才能播放';
        break;
      }
      lastErr = '未获取到播放地址';
    } catch (e) {
      const b = (e && e.body) || {};
      lastErr = b.error_msg || b.msg || b.message || (e && e.message) || '获取播放地址失败';
      if (isBlockedVipBody(b) || /vip|付费|购买|权限/i.test(String(lastErr))) {
        lastVip = true;
        needAuthMerge = true;
        break;
      }
    }
  }

  // 登录后的 VIP 歌曲：先拿用户授权 auth，再走 /song_url_auth_merge（概念版 VIP 正版播放通道）
  if (needAuthMerge && state.token) {
    let auth = await ensureSongAuth(false);
    for (let attempt = 0; attempt < 2 && auth; attempt++) {
      let gotAuthError = false;
      for (const q of qualities) {
        try {
          const r = await callModule('song_url_auth_merge', {
            hash,
            album_audio_id: albumAudioId,
            album_id: albumId,
            quality: q,
            auth,
          });
          const b = (r && r.body) || {};
          const url = pickUrlFromBody(b);
          if (url) {
            return ok({
              url,
              quality: q,
              vip: true,
              ext: b.extName || 'mp3',
              fileSize: b.fileSize || 0,
              duration: Number(b.timeLength) || 0,
              coverRaw: (b.trans_param && b.trans_param.union_cover) || '',
            });
          }
          if (b.error && /auth|授权|verify/i.test(String(b.error))) gotAuthError = true;
          if (isBlockedVipBody(b)) { lastVip = true; lastErr = '这首歌需要酷狗概念版 VIP 或购买后才能播放'; }
        } catch (e) {
          const b = (e && e.body) || {};
          const msg = b.error_msg || b.msg || b.message || b.error || (e && e.message) || '';
          if (/auth|授权|verify/i.test(String(msg))) gotAuthError = true;
          if (msg) lastErr = msg;
        }
      }
      if (!gotAuthError) break;
      auth = await ensureSongAuth(true);
    }
  }

  const msg = lastVip
    ? (state.token ? '这首歌需要酷狗概念版 VIP 或购买后才能播放（请确认当前账号已开通）' : '这首歌需要酷狗概念版 VIP，登录后即可用账号权益播放')
    : (lastErr || '获取播放地址失败');
  return fail(msg, { needVip: lastVip });
}

// ---------- 登录 / 用户资料 ----------
function setCookieStrings(arr) {
  if (!Array.isArray(arr)) return;
  for (const raw of arr) {
    const s = String(raw || '');
    const i = s.indexOf('=');
    if (i < 1) continue;
    const k = s.slice(0, i).trim();
    const v = s.slice(i + 1).trim();
    if (!k) continue;
    if (k === 'dfid' && v) state.dfid = v;
    else if (k === 'token' && v) state.token = v;
    else if (k === 'userid' && v) state.userid = v;
    else if (k === 't1' && v) state.t1 = v;
    else if (k === 'vip_type' && v) state.vip_type = Number(v) || 0;
    else if (k === 'vip_token') state.vip_token = v;
  }
}

async function fetchProfile() {
  if (!state.token) {
    state.profile = null;
    saveState();
    return null;
  }
  let profile = {
    nickname: (state.profile && state.profile.nickname) || '酷狗用户',
    avatar: (state.profile && state.profile.avatar) || '',
    vip: !!state.vip_type,
    vipLabel: state.vip_type ? '畅听VIP' : '',
    userid: state.userid || '',
  };
  try {
    const r = await callModule('user_detail', {});
    const d = (r && r.body && (r.body.data || r.body)) || {};
    const u = (d && d.data) || d;
    if (u && typeof u === 'object') {
      profile.nickname = u.nickname || u.nick_name || u.username || u.user_name || profile.nickname;
      profile.avatar = u.pic || u.avatar || u.avatar_url || u.img || u.picture || profile.avatar;
      if (u.vip_type != null) state.vip_type = Number(u.vip_type) || state.vip_type || 0;
      if (u.vip_token) state.vip_token = u.vip_token;
    }
  } catch (e) {}
  try {
    const r2 = await callModule('user_info', {});
    const d2 = (r2 && r2.body && (r2.body.data || r2.body)) || {};
    if (d2 && typeof d2 === 'object') {
      if (d2.nickname && (!profile.nickname || profile.nickname === '酷狗用户')) profile.nickname = d2.nickname;
      if (d2.pic && !profile.avatar) profile.avatar = d2.pic;
      if (d2.vip_type != null) state.vip_type = Number(d2.vip_type) || state.vip_type || 0;
      if (d2.vip_token) state.vip_token = d2.vip_token;
    }
  } catch (e) {}
  try {
    const r3 = await callModule('user_vip_detail', {});
    const d3 = (r3 && r3.body && (r3.body.data || r3.body)) || {};
    const vip = d3.vipinfo || d3.vip_info || d3.data || d3;
    if (vip && typeof vip === 'object') {
      const vt = Number(vip.vip_type != null ? vip.vip_type : (vip.is_vip != null ? (vip.is_vip ? 1 : 0) : NaN));
      if (Number.isFinite(vt)) state.vip_type = vt;
      if (vip.vip_token) state.vip_token = vip.vip_token;
      if (vip.busi_vip_name) profile.vipLabel = vip.busi_vip_name;
      if (vip.vip_name) profile.vipLabel = vip.vip_name;
      const busi = Array.isArray(vip.busi_vip) ? vip.busi_vip : [];
      const active = busi.find((b) => b && Number(b.is_vip) === 1 && (b.busi_type === 'concept' || !b.busi_type));
      if (active) {
        profile.vip = true;
        const pt = String(active.product_type || '').toLowerCase();
        profile.vipLabel = pt === 'svip' ? '超级VIP' : (pt === 'qvip' ? '豪华VIP' : '畅听VIP');
      } else if (Number(vip.is_vip) === 1) {
        profile.vip = true;
        if (!profile.vipLabel) profile.vipLabel = '畅听VIP';
      }
    }
  } catch (e) {}
  profile.vip = !!profile.vip || !!state.vip_type || !!state.vip_token;
  if (profile.vip && !profile.vipLabel) profile.vipLabel = '畅听VIP';
  state.profile = profile;
  saveState();
  return profile;
}

function authState() {
  return {
    loggedIn: !!state.token,
    profile: state.profile || null,
    vipType: state.vip_type || 0,
    userId: state.userid ? String(state.userid) : '',
  };
}

async function loginQr() {
  await ensureDevice();
  try {
    const r = await callModule('login_qr_key', {});
    const d = (r && r.body && r.body.data) || {};
    const key = d.qrcode || d.key || '';
    let img = d.qrcode_img || '';
    if (!key) return fail('二维码生成失败');
    if (!img || !String(img).startsWith('data:image')) {
      try {
        const c = await callModule('login_qr_create', { key });
        const cd = (c && c.body && c.body.data) || {};
        img = cd.qrcode_img || cd.base64 || '';
        if (img && !String(img).startsWith('data:image')) img = 'data:image/png;base64,' + img;
      } catch (e) {}
    }
    return ok({ key, qrImage: img, status: 1 });
  } catch (e) {
    return fail((e && e.message) || '获取登录二维码失败');
  }
}

async function loginCheck(payload) {
  await ensureDevice();
  const key = String((payload && payload.key) || '').trim();
  if (!key) return fail('缺少二维码 key');
  try {
    const r = await callModule('login_qr_check', { key });
    const body = (r && r.body) || {};
    const d = body.data || {};
    const status = Number(d.status != null ? d.status : body.status);
    if (status === 4 && d.token) {
      state.token = String(d.token || '');
      state.userid = String(d.userid || '');
      state.songAuth = '';
      setCookieStrings(r.cookie);
      saveState();
      // 换取完整登录态（VIP 权益、t1 等），失败不影响基本登录
      try {
        const lt = await callModule('login_token', { token: state.token, userid: state.userid });
        const ltd = (lt && lt.body && lt.body.data) || {};
        if (ltd.token) state.token = String(ltd.token);
        if (ltd.userid) state.userid = String(ltd.userid);
        if (ltd.t1) state.t1 = String(ltd.t1);
        if (ltd.vip_token) state.vip_token = String(ltd.vip_token);
        if (ltd.vip_type != null) state.vip_type = Number(ltd.vip_type) || state.vip_type || 0;
        setCookieStrings(lt.cookie);
        saveState();
      } catch (e) {}
      await ensureDevice();
      const profile = await fetchProfile();
      return ok({ status: 4, loggedIn: true, profile, vipType: state.vip_type || 0 });
    }
    return ok({ status: Number.isFinite(status) ? status : 1 });
  } catch (e) {
    return fail((e && e.message) || '查询扫码状态失败');
  }
}

function logout() {
  state.token = '';
  state.userid = '';
  state.t1 = '';
  state.vip_type = 0;
  state.vip_token = '';
  state.songAuth = '';
  state.profile = null;
  saveState();
  return ok({ loggedIn: false });
}

async function getProfile() {
  if (!state.token) return ok({ loggedIn: false, profile: null, vipType: 0 });
  const profile = await fetchProfile();
  return ok({ loggedIn: true, profile, vipType: state.vip_type || 0 });
}

// ---------- 音乐本地代理（补 UA/Referer，支持 Range） ----------
function proxyMusic(target, req, res, redirects = 6) {
  let t;
  try { t = new URL(target); } catch (e) { res.writeHead(400); res.end(); return; }
  const mod = t.protocol === 'https:' ? https : http;
  const headers = {
    'User-Agent': 'MiaoMusic/1.0 (Windows NT 10.0; Win64; x64)',
    'Referer': 'https://www.kugou.com/',
    'Accept': '*/*',
  };
  if (req.headers.range) headers['Range'] = req.headers.range;
  const upstream = mod.get(target, { headers }, (r) => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && redirects > 0) {
      r.resume();
      let next = '';
      try { next = new URL(r.headers.location, target).toString(); } catch (e) {}
      if (next) return proxyMusic(next, req, res, redirects - 1);
      res.writeHead(502); res.end(); return;
    }
    const out = {
      'Content-Type': r.headers['content-type'] || 'audio/mpeg',
      'Accept-Ranges': r.headers['accept-ranges'] || 'bytes',
      'Cache-Control': 'no-store',
    };
    if (r.headers['content-length']) out['Content-Length'] = r.headers['content-length'];
    if (r.headers['content-range']) out['Content-Range'] = r.headers['content-range'];
    if (r.headers['content-disposition']) out['Content-Disposition'] = r.headers['content-disposition'];
    res.writeHead(r.statusCode || 502, out);
    r.pipe(res);
  });
  upstream.on('error', () => { try { res.writeHead(502); res.end(); } catch (e) {} });
  req.on('close', () => { try { upstream.destroy(); } catch (e) {} });
}

function startMusicProxy() {
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, `http://127.0.0.1:${MUSIC_PROXY_PORT}`);
      if (u.pathname !== '/play') { res.writeHead(404); res.end(); return; }
      const target = u.searchParams.get('url');
      if (!target || !/^https?:\/\//i.test(target)) { res.writeHead(400); res.end('bad url'); return; }
      proxyMusic(target, req, res);
    } catch (e) {
      try { res.writeHead(500); res.end(); } catch (e2) {}
    }
  });
  server.on('error', (e) => console.error('[music] proxy error:', e.message));
  server.listen(MUSIC_PROXY_PORT, '127.0.0.1');
}

// ---------- IPC 注册 ----------
ipcMain.handle('music-state', async () => {
  init();
  await ensureDevice();
  if (state.token) {
    try { await fetchProfile(); } catch (e) {}
  }
  return ok({ ...authState(), proxyPort: MUSIC_PROXY_PORT });
});
ipcMain.handle('music-search', async (_e, payload) => searchSongs(payload));
ipcMain.handle('music-daily', async () => getDaily());
ipcMain.handle('music-styles', async (_e, payload) => getStyles(payload && payload.tagids));
ipcMain.handle('music-ranks', async () => getRanks());
ipcMain.handle('music-rank-songs', async (_e, payload) => getRankSongs(payload));
ipcMain.handle('music-song-url', async (_e, payload) => getSongUrl(payload));
ipcMain.handle('music-login-qr', async () => loginQr());
ipcMain.handle('music-login-check', async (_e, payload) => loginCheck(payload));
ipcMain.handle('music-logout', async () => logout());
ipcMain.handle('music-profile', async () => getProfile());

startMusicProxy();