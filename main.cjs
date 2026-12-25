const { app, BrowserWindow, ipcMain, dialog, session, shell, Tray, Menu, screen } = require('electron');
const path = require('path');
const https = require('https');
const http = require('http');
const fs = require('fs');
const { URL } = require('url');

// 原生音乐功能（酷狗概念版接口 + 本地播放代理）
try { require('./music.cjs'); } catch (e) { console.error('music module load failed:', e && e.message); }

// 电脑版聊天使用的后端（与手机版一致）
const CHAT_API_BASE = 'https://miao-chat-pages.pages.dev';
// B 站刷视频代理端口（与手机版 PROXY_PORT 一致）
const BILI_PROXY_PORT = 18081;
const BILI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function isBiliHost(host) {
  const h = String(host || '').toLowerCase();
  return h.endsWith('bilibili.com') || h.endsWith('bilivideo.com') || h.endsWith('hdslb.com') || h.endsWith('bilivideo.cn');
}

// ---------- 软件设置（保存在用户目录 settings.json） ----------
function getSettingsFile() {
  const base = process.env.APPDATA
    ? path.join(process.env.APPDATA, 'video-downloader')
    : app.getPath('userData');
  return path.join(base, 'settings.json');
}
function readSettingsFile() {
  try {
    const raw = fs.readFileSync(getSettingsFile(), 'utf8');
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) {
    return {};
  }
}
function writeSettingsFile(obj) {
  try {
    fs.mkdirSync(path.dirname(getSettingsFile()), { recursive: true });
    fs.writeFileSync(getSettingsFile(), JSON.stringify(obj || {}, null, 2), 'utf8');
    return true;
  } catch (e) {
    return false;
  }
}
const BOOT_SETTINGS = readSettingsFile();
const BOOT_DISABLE_GPU = process.argv.includes('--disable-gpu')
  || process.env.MIAO_SAFE_GPU === '1'
  || !!BOOT_SETTINGS.disableGpu;

// 下载文件默认保存位置；用户可在 设置 → 账号与存储 → 存储位置 里更改
function getDefaultDownloadDir() {
  return path.join(app.getPath('videos'), '视频下载喵喵酱');
}
function getDownloadDir(saved) {
  const s = saved || readSettingsFile();
  if (typeof s.downloadDir === 'string' && s.downloadDir.trim()) return s.downloadDir;
  return getDefaultDownloadDir();
}
function bytesFormatSafe(n) {
  return Number.isFinite(Number(n)) ? Number(n) : 0;
}
function diskInfoFor(dir) {
  try {
    let target = path.resolve(dir || process.cwd());
    while (!fs.existsSync(target) && path.dirname(target) !== target) target = path.dirname(target);
    const st = fs.statfsSync(target);
    const total = Number(st.blocks) * Number(st.bsize);
    const free = Number(st.bavail != null ? st.bavail : st.bfree) * Number(st.bsize);
    const used = Math.max(0, total - free);
    return {
      total,
      free,
      used,
      percent: total > 0 ? Math.max(0, Math.min(100, Math.round((used / total) * 100))) : 0,
    };
  } catch (e) {
    return null;
  }
}
async function calcDirSize(dir, deadline) {
  let total = 0;
  let entries = 0;
  let truncated = false;
  async function walk(d) {
    if (Date.now() > deadline || entries > 8000) { truncated = true; return; }
    let list;
    try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of list) {
      if (Date.now() > deadline || entries > 8000) { truncated = true; return; }
      entries++;
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) await walk(p);
      else if (ent.isFile()) {
        try { const st = await fs.promises.stat(p); total += bytesFormatSafe(st.size); } catch (e) {}
      }
    }
  }
  await walk(dir);
  return { bytes: total, truncated };
}

// 默认开启硬件加速，保证内嵌网页视频解码与滑动流畅。
// 设置里可关闭硬件加速（或启动参数 --disable-gpu / 环境变量 MIAO_SAFE_GPU=1），用于个别集显/虚拟机白屏时回退软件渲染。
if (BOOT_DISABLE_GPU) {
  app.disableHardwareAcceleration();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
let mainWindow = null;
let tray = null;
let isQuitting = false;
let boundsSaveTimer = null;

if (hasSingleInstanceLock) {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

// ---------- 网络请求（自动跟随重定向、收集cookie） ----------
function fetchFollow(url, options = {}, maxRedirects = 10, cookies = []) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const headers = {
      'User-Agent': MOBILE_UA,
      'Accept-Language': 'zh-CN,zh;q=0.9',
      ...(options.headers || {}),
    };
    if (cookies.length) headers['Cookie'] = cookies.join('; ');
    const req = mod.get(url, { headers }, (res) => {
      const setCookies = res.headers['set-cookie'] || [];
      setCookies.forEach((sc) => {
        const pair = sc.split(';')[0];
        if (!cookies.includes(pair)) cookies.push(pair);
      });
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
        let nextUrl;
        try {
          nextUrl = new URL(res.headers.location, url).toString();
        } catch (e) {
          res.resume();
          return reject(new Error('重定向地址无效'));
        }
        res.resume();
        return resolve(fetchFollow(nextUrl, options, maxRedirects - 1, cookies));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
        finalUrl: url,
        cookies,
      }));
    });
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error('网络请求超时')));
  });
}

// 下载到文件流（返回最终URL，支持进度）
function downloadToFile(url, dest, onProgress, cookies = [], maxRedirects = 10) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    let host = '';
    try { host = new URL(url).host; } catch (e) {}
    const bili = isBiliHost(host);
    const headers = bili
      ? { 'User-Agent': BILI_UA, 'Accept-Language': 'zh-CN,zh;q=0.9', 'Referer': 'https://www.bilibili.com/' }
      : { 'User-Agent': MOBILE_UA, 'Accept-Language': 'zh-CN,zh;q=0.9' };
    if (cookies.length) headers['Cookie'] = cookies.join('; ');
    const req = mod.get(url, { headers }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
        const nextUrl = new URL(res.headers.location, url).toString();
        res.resume();
        return resolve(downloadToFile(nextUrl, dest, onProgress, cookies, maxRedirects - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error('下载失败，状态码 ' + res.statusCode));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10);
      let received = 0;
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      res.on('data', (c) => {
        received += c.length;
        if (onProgress && total) onProgress(received, total);
      });
      out.on('finish', () => out.close(() => resolve({ received })));
      out.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('下载超时')));
  });
}

// ---------- 解析抖音 ----------
async function parseDouyin(text) {
  const input = String(text || '').trim();
  // 支持短链、长链
  let m = input.match(/https?:\/\/v\.douyin\.com\/[A-Za-z0-9._~/?=-]+/);
  let videoId = null;
  let finalUrl = null;
  const cookies = [];

  if (m) {
    const r1 = await fetchFollow(m[0], {}, 10, cookies);
    finalUrl = r1.finalUrl;
    cookies.push(...r1.cookies.filter((c) => !cookies.includes(c)));
  } else {
    m = input.match(/https?:\/\/(?:www\.)?(?:iesdouyin|douyin)\.com\/(?:share\/)?(?:video|note)\/(\d+)/);
    if (m) {
      videoId = m[1];
      finalUrl = m[0];
    }
  }

  if (!videoId && finalUrl) {
    const idm = finalUrl.match(/\/(?:video|note)\/(\d+)/);
    if (idm) videoId = idm[1];
  }
  if (!videoId) throw new Error('未识别到抖音视频链接');

  // 请求分享页（优先带签名参数的完整最终URL）
  const pageUrl = finalUrl.includes('?')
    ? finalUrl
    : `https://www.iesdouyin.com/share/video/${videoId}/`;
  const r2 = await fetchFollow(pageUrl, { headers: { Referer: 'https://v.douyin.com/' } }, 0, cookies);
  const html = r2.body.toString('utf8');

  const dm = html.match(/window\._ROUTER_DATA\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
  if (!dm) throw new Error('解析失败，页面被风控或视频不存在');

  let data;
  try {
    data = JSON.parse(dm[1]);
  } catch (e) {
    throw new Error('视频数据解析失败');
  }

  const page = data.loaderData && data.loaderData['video_(id)/page'];
  const item = page && page.videoInfoRes && page.videoInfoRes.item_list && page.videoInfoRes.item_list[0];
  if (!item) throw new Error('未找到视频信息（可能是图文或私密内容）');

  const v = item.video || {};
  let videoUrl = '';
  if (v.play_addr && v.play_addr.url_list && v.play_addr.url_list.length) {
    // playwm=带水印，play=无水印
    videoUrl = v.play_addr.url_list[0].replace('/playwm/', '/play/');
  }

  const images = null;
  const result = {
    id: item.aweme_id || videoId,
    title: (item.desc || '未命名视频').replace(/#[^#\s]+/g, '').replace(/\s+/g, ' ').trim() || '抖音视频',
    author: item.author && item.author.nickname ? item.author.nickname : '未知作者',
    cover: v.cover && v.cover.url_list ? v.cover.url_list[0] : '',
    duration: v.duration ? Math.round(v.duration / 1000) : 0,
    videoUrl,
    images,
    isImage: false,
  };
  if (!videoUrl) throw new Error('该内容可能是图文，暂不支持下载图片');
  return result;
}

// 清理文件名非法字符
function safeName(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').slice(0, 80).trim() || '抖音视频';
}

// ---------- IPC ----------
ipcMain.handle('parse-video', async (_event, text) => {
  try {
    const info = await parseDouyin(text);
    return { ok: true, data: info };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('download-video', async (event, payload) => {
  try {
    const { url, title } = payload || {};
    if (!url) throw new Error('没有可下载的视频地址');
    const win = BrowserWindow.fromWebContents(event.sender);
    const saveDir = getDownloadDir(readSettingsFile());
    try { fs.mkdirSync(saveDir, { recursive: true }); } catch (e) {}
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '保存视频',
      defaultPath: path.join(saveDir, `${safeName(title || '抖音视频')}.mp4`),
      filters: [{ name: '视频文件', extensions: ['mp4'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };

    await downloadToFile(url, filePath, (received, total) => {
      event.sender.send('download-progress', {
        percent: Math.round((received / total) * 100),
        received,
        total,
      });
    });
    return { ok: true, filePath };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// ---------- 本地播放代理（给页面里的 <video> 用，补 UA/Referer，支持 Range 和重定向） ----------
const PLAY_PORT = 17890;
function proxyStream(target, req, res, redirects = 5) {
  const mod = target.startsWith('https') ? https : http;
  const headers = {
    'User-Agent': MOBILE_UA,
    'Referer': 'https://www.douyin.com/',
    'Accept': '*/*',
  };
  if (req.headers.range) headers['Range'] = req.headers.range;
  const upstream = mod.get(target, { headers }, (r) => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && redirects > 0) {
      r.resume();
      let next;
      try {
        next = new URL(r.headers.location, target).toString();
      } catch (e) {
        res.writeHead(502); res.end(); return;
      }
      return proxyStream(next, req, res, redirects - 1);
    }
    const outHeaders = {
      'Content-Type': r.headers['content-type'] || 'video/mp4',
      'Accept-Ranges': r.headers['accept-ranges'] || 'bytes',
      'Cache-Control': 'no-cache',
    };
    if (r.headers['content-length']) outHeaders['Content-Length'] = r.headers['content-length'];
    if (r.headers['content-range']) outHeaders['Content-Range'] = r.headers['content-range'];
    res.writeHead(r.statusCode, outHeaders);
    r.pipe(res);
  });
  upstream.on('error', () => { try { res.writeHead(502); res.end(); } catch (e) {} });
  req.on('close', () => upstream.destroy());
}
function startPlayServer() {
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, `http://127.0.0.1:${PLAY_PORT}`);
      if (u.pathname !== '/play') { res.writeHead(404); res.end(); return; }
      const target = u.searchParams.get('url');
      if (!target) { res.writeHead(400); res.end('missing url'); return; }
      proxyStream(target, req, res);
    } catch (e) { try { res.writeHead(500); res.end(); } catch (e2) {} }
  });
  server.on('error', (e) => console.error('play server error:', e.message));
  server.listen(PLAY_PORT, '127.0.0.1');
}
startPlayServer();

// ---------- 刷视频代理（B 站接口/图片/视频统一补 UA + Referer） ----------
function startBiliProxyServer() {
  const server = http.createServer((req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,OPTIONS',
    };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    try {
      const u = new URL(req.url, `http://127.0.0.1:${BILI_PROXY_PORT}`);
      if (u.pathname !== '/proxy') { res.writeHead(404, cors); res.end(); return; }
      const target = u.searchParams.get('url');
      if (!target || !/^https?:\/\//i.test(target)) { res.writeHead(400, cors); res.end('missing url'); return; }
      proxyBili(target, req, res, cors, 6);
    } catch (e) { try { res.writeHead(500, cors); res.end(); } catch (e2) {} }
  });
  server.on('error', (e) => console.error('bili proxy error:', e.message));
  server.listen(BILI_PROXY_PORT, '127.0.0.1');
}

function proxyBili(target, req, res, cors, redirects) {
  let t;
  try { t = new URL(target); } catch (e) { res.writeHead(400, cors); res.end(); return; }
  const mod = t.protocol === 'https:' ? https : http;
  const headers = {
    'User-Agent': isBiliHost(t.host) ? BILI_UA : MOBILE_UA,
    'Referer': isBiliHost(t.host) ? 'https://www.bilibili.com/' : 'https://www.douyin.com/',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Accept': '*/*',
  };
  const upstream = mod.get(target, { headers }, (r) => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && redirects > 0) {
      r.resume();
      let next = '';
      try { next = new URL(r.headers.location, target).toString(); } catch (e) {}
      if (next) return proxyBili(next, req, res, cors, redirects - 1);
      res.writeHead(502, cors); res.end(); return;
    }
    const out = Object.assign({}, cors, {
      'Content-Type': r.headers['content-type'] || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    if (r.headers['content-length']) out['Content-Length'] = r.headers['content-length'];
    res.writeHead(r.statusCode || 502, out);
    r.pipe(res);
  });
  upstream.on('error', () => { try { res.writeHead(502, cors); res.end(); } catch (e) {} });
  req.on('close', () => { try { upstream.destroy(); } catch (e) {} });
}

startBiliProxyServer();

// 页面里 <video>/<img> 直连 B 站 CDN 时自动补 Referer 与桌面 UA，避免 403
function installBiliRequestHeaders() {
  try {
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: ['*://*.bilibili.com/*', '*://*.bilivideo.com/*', '*://*.bilivideo.cn/*', '*://*.hdslb.com/*'] },
      (details, callback) => {
        const h = details.requestHeaders || {};
        h['User-Agent'] = BILI_UA;
        h['Referer'] = 'https://www.bilibili.com/';
        callback({ requestHeaders: h });
      }
    );
  } catch (e) {
    console.error('install bili headers failed:', e.message);
  }
}

// ---------- 聊天后端请求（主进程转发，免跨域） ----------
ipcMain.handle('api-request', async (_event, payload) => {
  try {
    const { path: apiPath, method = 'GET', body = null, token = '' } = payload || {};
    const cleanPath = String(apiPath || '');
    if (!cleanPath.startsWith('/api/')) return { ok: false, status: 0, error: '接口路径无效' };
    const target = new URL(CHAT_API_BASE.replace(/\/+$/, '') + cleanPath);
    const headers = { 'Accept': 'application/json', 'Accept-Language': 'zh-CN,zh;q=0.9' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    let data = null;
    if (body != null) {
      data = Buffer.from(JSON.stringify(body), 'utf8');
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['Content-Length'] = data.length;
    }
    const result = await new Promise((resolve, reject) => {
      const mod = target.protocol === 'http:' ? http : https;
      const req = mod.request({
        hostname: target.hostname,
        port: target.port || (target.protocol === 'http:' ? 80 : 443),
        path: target.pathname + target.search,
        method,
        headers,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      req.setTimeout(30000, () => req.destroy(new Error('请求超时')));
      if (data) req.write(data);
      req.end();
    });
    let json = null;
    try { json = JSON.parse(result.text); } catch (e) {}
    return { ok: result.status >= 200 && result.status < 300, status: result.status, json, text: result.text };
  } catch (e) {
    return { ok: false, status: 0, error: e.message || '网络错误' };
  }
});

// ---------- 窗口行为设置 ----------
function getWindowBehavior() {
  const s = readSettingsFile();
  return {
    rememberWindowBounds: s.rememberWindowBounds !== false,
    closeAction: s.closeAction === 'quit' ? 'quit' : 'tray',
  };
}
function saveWindowBoundsNow(win) {
  try {
    if (!win || win.isDestroyed()) return;
    const s = readSettingsFile();
    if (s.rememberWindowBounds === false) return;
    const b = win.getNormalBounds();
    if (!b || !(b.width > 0) || !(b.height > 0)) return;
    s.windowBounds = { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
    writeSettingsFile(s);
  } catch (e) {}
}
function scheduleSaveWindowBounds(win) {
  try { if (boundsSaveTimer) clearTimeout(boundsSaveTimer); } catch (e) {}
  boundsSaveTimer = setTimeout(() => {
    boundsSaveTimer = null;
    saveWindowBoundsNow(win);
  }, 500);
}
function getRestoredWindowBounds() {
  try {
    const s = readSettingsFile();
    if (s.rememberWindowBounds === false) return null;
    const b = s.windowBounds;
    if (!b || typeof b !== 'object') return null;
    const primary = screen.getPrimaryDisplay().workArea;
    let width = Number(b.width), height = Number(b.height);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
    width = Math.min(Math.max(900, Math.round(width)), Math.max(900, primary.width));
    height = Math.min(Math.max(680, Math.round(height)), Math.max(680, primary.height));
    const out = { width, height };
    const x = Number(b.x), y = Number(b.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const displays = screen.getAllDisplays();
      let best = null, bestArea = 0;
      for (const d of displays) {
        const a = d.workArea;
        const ox = Math.min(x + width, a.x + a.width) - Math.max(x, a.x);
        const oy = Math.min(y + height, a.y + a.height) - Math.max(y, a.y);
        if (ox > 0 && oy > 0 && ox * oy > bestArea) { bestArea = ox * oy; best = a; }
      }
      if (best && bestArea >= 120 * 80) {
        const minX = best.x - width + 160;
        const maxX = best.x + best.width - 160;
        const minY = best.y;
        const maxY = best.y + best.height - 80;
        out.x = Math.round(Math.min(Math.max(x, minX), Math.max(minX, maxX)));
        out.y = Math.round(Math.min(Math.max(y, minY), Math.max(minY, maxY)));
      }
    }
    return out;
  } catch (e) {
    return null;
  }
}
function restoreMainWindow() {
  try {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  } catch (e) {}
}
function ensureTray() {
  if (tray && !tray.isDestroyed()) return tray;
  try {
    const ico = path.join(__dirname, 'dist', 'output', 'miao-logo.ico');
    const png = path.join(__dirname, 'dist', 'output', 'miao-logo.png');
    const iconFile = fs.existsSync(ico) ? ico : png;
    tray = new Tray(iconFile);
    tray.setToolTip('视频下载喵喵酱');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示主界面', click: () => restoreMainWindow() },
      { type: 'separator' },
      { label: '退出喵喵酱', click: () => { isQuitting = true; try { app.quit(); } catch (e) {} } },
    ]));
    tray.on('click', () => restoreMainWindow());
    tray.on('double-click', () => restoreMainWindow());
  } catch (e) {
    tray = null;
  }
  return tray;
}

// ---------- 设置接口 ----------
ipcMain.handle('settings-get', () => {
  const saved = readSettingsFile();
  let autoLaunch = false;
  try { autoLaunch = !!app.getLoginItemSettings().openAtLogin; } catch (e) {}
  return {
    ok: true,
    settings: {
      disableGpu: !!saved.disableGpu,
      autoLaunch: autoLaunch,
      downloadDir: getDownloadDir(saved),
      rememberWindowBounds: saved.rememberWindowBounds !== false,
      closeAction: saved.closeAction === 'quit' ? 'quit' : 'tray',
    },
    activeDisableGpu: BOOT_DISABLE_GPU,
    version: app.getVersion(),
    electron: process.versions.electron,
  };
});

ipcMain.handle('settings-set', (_event, patch) => {
  const p = patch || {};
  const saved = readSettingsFile();
  if (typeof p.disableGpu === 'boolean') saved.disableGpu = p.disableGpu;
  if (typeof p.rememberWindowBounds === 'boolean') saved.rememberWindowBounds = p.rememberWindowBounds;
  if (p.closeAction === 'tray' || p.closeAction === 'quit') saved.closeAction = p.closeAction;
  if (typeof p.autoLaunch === 'boolean') {
    try {
      app.setLoginItemSettings({ openAtLogin: p.autoLaunch, path: process.execPath, args: [] });
    } catch (e) {
      return { ok: false, error: e.message || '设置开机启动失败' };
    }
  }
  if (!writeSettingsFile(saved)) return { ok: false, error: '设置保存失败' };
  if (saved.closeAction === 'quit' && tray && !tray.isDestroyed()) {
    try { tray.destroy(); } catch (e) {}
    tray = null;
  }
  let autoLaunch = false;
  try { autoLaunch = !!app.getLoginItemSettings().openAtLogin; } catch (e) {}
  return {
    ok: true,
    settings: {
      disableGpu: !!saved.disableGpu,
      autoLaunch: autoLaunch,
      rememberWindowBounds: saved.rememberWindowBounds !== false,
      closeAction: saved.closeAction === 'quit' ? 'quit' : 'tray',
    },
    activeDisableGpu: BOOT_DISABLE_GPU,
  };
});

ipcMain.handle('ui-zoom-set', (event, factor) => {
  try {
    const f = Math.max(0.75, Math.min(1.5, Number(factor) || 1));
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.webContents.setZoomFactor(f);
    return { ok: true, factor: f };
  } catch (e) {
    return { ok: false, error: e.message || '设置界面缩放失败' };
  }
});

ipcMain.handle('window-toggle-fullscreen', (event) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return false;
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    return next;
  } catch (e) {
    return false;
  }
});

ipcMain.handle('window-is-fullscreen', (event) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    return !!(win && !win.isDestroyed() && win.isFullScreen());
  } catch (e) {
    return false;
  }
});

ipcMain.handle('window-taskbar-progress', (event, value) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return false;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) win.setProgressBar(-1);
    else win.setProgressBar(Math.min(1, Math.max(0, n)));
    return true;
  } catch (e) {
    return false;
  }
});

ipcMain.handle('storage-info', async () => {
  try {
    const dir = getDownloadDir(readSettingsFile());
    const exists = fs.existsSync(dir);
    const disk = diskInfoFor(dir);
    let folderBytes = 0;
    let folderTruncated = false;
    if (exists) {
      const r = await calcDirSize(dir, Date.now() + 900);
      folderBytes = r.bytes;
      folderTruncated = r.truncated;
    }
    return { ok: true, dir, exists, folderBytes, folderTruncated, disk };
  } catch (e) {
    return { ok: false, error: e.message || '读取存储信息失败' };
  }
});

ipcMain.handle('storage-choose-dir', async (event) => {
  try {
    const saved = readSettingsFile();
    const win = BrowserWindow.fromWebContents(event.sender);
    const current = getDownloadDir(saved);
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '选择文件存放位置',
      defaultPath: fs.existsSync(current) ? current : app.getPath('videos'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (canceled || !filePaths || !filePaths[0]) return { ok: true, canceled: true };
    const dir = filePaths[0];
    saved.downloadDir = dir;
    if (!writeSettingsFile(saved)) return { ok: false, error: '保存存储位置失败' };
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    return { ok: true, canceled: false, dir };
  } catch (e) {
    return { ok: false, error: e.message || '选择文件夹失败' };
  }
});

ipcMain.handle('storage-open-dir', async () => {
  try {
    const dir = getDownloadDir(readSettingsFile());
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    const err = await shell.openPath(dir);
    if (err) return { ok: false, error: err };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message || '打开文件夹失败' };
  }
});

ipcMain.handle('app-clear-cache', async () => {
  try {
    await session.defaultSession.clearCache();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message || '清理缓存失败' };
  }
});

ipcMain.handle('app-relaunch', () => {
  try { if (boundsSaveTimer) { clearTimeout(boundsSaveTimer); boundsSaveTimer = null; } saveWindowBoundsNow(mainWindow); } catch (e) {}
  app.relaunch();
  app.exit(0);
  return { ok: true };
});

// 兼容两种打包结构：绿色版 main.cjs 在 app 根目录；asar 版 main.cjs 在 app/electron/ 目录
function resolveIndexHtml() {
  const candidates = [
    path.join(__dirname, 'dist', 'output', 'index.html'),
    path.join(__dirname, '..', 'dist', 'output', 'index.html'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch (e) {
      // 忽略，继续尝试
    }
  }
  return candidates[0];
}

function resolvePreload() {
  const candidates = [
    path.join(__dirname, 'preload.cjs'),
    path.join(__dirname, '..', 'electron', 'preload.cjs'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch (e) {
      // 忽略
    }
  }
  return candidates[0];
}

// ---------- 窗口 ----------
function createWindow() {
  const restored = getRestoredWindowBounds();
  const win = new BrowserWindow(Object.assign({
    width: 1180,
    height: 840,
    minWidth: 900,
    minHeight: 680,
    title: '视频下载喵喵酱 · 电脑版',
    icon: path.join(__dirname, 'dist', 'output', 'miao-logo.png'),
    autoHideMenuBar: true,
    backgroundColor: '#eef5ff',
    webPreferences: {
      preload: resolvePreload(),
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
    },
  }, restored || {}));

  mainWindow = win;
  const notifyFullscreen = () => {
    try {
      if (!win.isDestroyed()) win.webContents.send('window-fullscreen-changed', win.isFullScreen());
    } catch (e) {}
  };
  win.on('enter-full-screen', notifyFullscreen);
  win.on('leave-full-screen', notifyFullscreen);
  win.on('resize', () => scheduleSaveWindowBounds(win));
  win.on('move', () => scheduleSaveWindowBounds(win));
  win.on('close', (e) => {
    try {
      if (boundsSaveTimer) { clearTimeout(boundsSaveTimer); boundsSaveTimer = null; }
      saveWindowBoundsNow(win);
    } catch (err) {}
    if (!isQuitting && getWindowBehavior().closeAction === 'tray') {
      e.preventDefault();
      try {
        ensureTray();
        if (win.isFullScreen()) win.setFullScreen(false);
        win.hide();
      } catch (err) {}
    }
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.loadFile(resolveIndexHtml());
}

app.on('before-quit', () => {
  isQuitting = true;
  try {
    if (boundsSaveTimer) { clearTimeout(boundsSaveTimer); boundsSaveTimer = null; }
    if (mainWindow && !mainWindow.isDestroyed()) saveWindowBoundsNow(mainWindow);
  } catch (e) {}
});

if (hasSingleInstanceLock) {
  app.whenReady().then(() => {
    installBiliRequestHeaders();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else restoreMainWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
