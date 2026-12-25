const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 解析抖音链接
  parseVideo: (text) => ipcRenderer.invoke('parse-video', text),
  // 下载视频（主进程弹保存框）
  downloadVideo: (payload) => ipcRenderer.invoke('download-video', payload),
  // 下载进度回调
  onDownloadProgress: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('download-progress', handler);
    return () => ipcRenderer.removeListener('download-progress', handler);
  },
  // 访问聊天后端接口（主进程转发）
  apiRequest: (payload) => ipcRenderer.invoke('api-request', payload),
  // 软件设置 / 清理缓存 / 重启
  getSettings: () => ipcRenderer.invoke('settings-get'),
  setSetting: (patch) => ipcRenderer.invoke('settings-set', patch),
  setUiZoom: (factor) => ipcRenderer.invoke('ui-zoom-set', factor),
  toggleFullscreen: () => ipcRenderer.invoke('window-toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('window-is-fullscreen'),
  setTaskbarProgress: (value) => ipcRenderer.invoke('window-taskbar-progress', value),
  onFullscreenChange: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (_event, value) => { try { cb(!!value); } catch (e) {} };
    ipcRenderer.on('window-fullscreen-changed', handler);
    return () => { try { ipcRenderer.removeListener('window-fullscreen-changed', handler); } catch (e) {} };
  },
  clearAppCache: () => ipcRenderer.invoke('app-clear-cache'),
  relaunchApp: () => ipcRenderer.invoke('app-relaunch'),
  // 存储空间 / 存储位置
  getStorageInfo: () => ipcRenderer.invoke('storage-info'),
  chooseDownloadDir: () => ipcRenderer.invoke('storage-choose-dir'),
  openDownloadDir: () => ipcRenderer.invoke('storage-open-dir'),
  // 原生音乐（酷狗概念版通道）
  music: {
    getState: () => ipcRenderer.invoke('music-state'),
    search: (payload) => ipcRenderer.invoke('music-search', payload),
    daily: () => ipcRenderer.invoke('music-daily'),
    styles: (payload) => ipcRenderer.invoke('music-styles', payload),
    ranks: () => ipcRenderer.invoke('music-ranks'),
    rankSongs: (payload) => ipcRenderer.invoke('music-rank-songs', payload),
    songUrl: (payload) => ipcRenderer.invoke('music-song-url', payload),
    loginQr: () => ipcRenderer.invoke('music-login-qr'),
    loginCheck: (payload) => ipcRenderer.invoke('music-login-check', payload),
    logout: () => ipcRenderer.invoke('music-logout'),
    profile: () => ipcRenderer.invoke('music-profile'),
  },
});
