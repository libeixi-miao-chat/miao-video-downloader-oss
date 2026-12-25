/* 电脑版扩展：视图切换（解析 / 刷视频 / 消息） + 腾讯 IM 网页版单聊 */
(function () {
  'use strict';

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ====================== 视图切换 ====================== */
  var navBtns = Array.prototype.slice.call(document.querySelectorAll('.side-nav-btn'));
  var feedFrame = document.getElementById('feedFrame');
  var currentView = 'chat';

  function postToFeed(type) {
    if (!feedFrame || !feedFrame.contentWindow) return;
    try { feedFrame.contentWindow.postMessage({ source: 'miao-host', type: type }, '*'); } catch (e) {}
  }

  /* ===== 刷视频：仅保留抖音（内置官方网页版） ===== */
  var feedViewEl = document.getElementById('feedView');
  var feedWebviews = { dy: document.getElementById('dyWeb') };
  var FEED_WEB_URLS = { dy: 'https://www.douyin.com/' };
  var feedPlatform = 'dy';

  /* ===== 音乐：原生音乐页逻辑在 music.js ===== */
  function ensureMusicLoaded() {
    if (window.__musicOnEnter) window.__musicOnEnter();
  }
  function pauseMusicAudio() {
    if (window.__musicPause) window.__musicPause();
  }

  function pauseWebview(w) {
    if (!w) return;
    try { w.setAudioMuted(true); } catch (e) {}
    try {
      var p = w.executeJavaScript('if(window.__miaoClean)window.__miaoClean.set(false);document.querySelectorAll("video").forEach(function(v){try{v.pause();}catch(e){}});');
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  var feedCleanBtn = document.getElementById('feedCleanBtn');
  var feedClean = true;
  try {
    var savedClean = localStorage.getItem('miao_feed_clean');
    if (savedClean === '0') feedClean = false;
  } catch (e) {}

  /* 注入到抖音/快手网页里的“精简画面”脚本：只保留正在播放的视频，隐藏导航/评论/点赞/弹窗等其它元素；可随时还原 */
  function buildCleanScript(on) {
    return '(function(){var on=' + (on ? 'true' : 'false') + ';' +
      'if(window.__miaoClean){window.__miaoClean.set(on);return;}' +
      'var recs=[],enabled=false,timer=null;' +
      'function rec(el,p,v){recs.push({el:el,p:p,o:el.style.getPropertyValue(p),pr:el.style.getPropertyPriority(p)});el.style.setProperty(p,v,"important");}' +
      'function undo(){for(var i=0;i<recs.length;i++){var r=recs[i];try{if(r.o)r.el.style.setProperty(r.p,r.o,r.pr);else r.el.style.removeProperty(r.p);}catch(e){}}recs=[];}' +
      'function pick(){var vs=document.querySelectorAll("video"),best=null,bs=-1;for(var i=0;i<vs.length;i++){var v=vs[i],r=v.getBoundingClientRect(),a=Math.max(0,r.width)*Math.max(0,r.height);var s=a+((!v.paused&&!v.ended)?1e12:0);if(s>bs){bs=s;best=v;}}return best;}' +
      'function iso(){if(!enabled)return;undo();var v=pick();if(!v||!v.parentElement)return;var chain=[],n=v;while(n&&n!==document.body&&n!==document.documentElement){chain.push(n);n=n.parentElement;}' +
      'for(var i=0;i<chain.length;i++){var el=chain[i],p=el.parentElement;if(!p)continue;var kids=p.children;for(var j=0;j<kids.length;j++){var sib=kids[j];if(sib===el)continue;var tag=sib.tagName;if(tag==="SCRIPT"||tag==="STYLE"||tag==="LINK"||tag==="NOSCRIPT")continue;rec(sib,"display","none");}}' +
      'rec(document.documentElement,"overflow","hidden");rec(document.body,"overflow","hidden");' +
      'var top=chain[chain.length-1];rec(top,"position","fixed");rec(top,"inset","0");rec(top,"width","100vw");rec(top,"height","100vh");rec(top,"z-index","2147483000");rec(top,"background","#000");rec(top,"overflow","hidden");rec(top,"margin","0");rec(top,"padding","0");' +
      'for(var k=0;k<chain.length-1;k++){var c=chain[k];rec(c,"width","100%");rec(c,"height","100%");rec(c,"max-width","none");rec(c,"max-height","none");rec(c,"min-width","0");rec(c,"min-height","0");rec(c,"margin","0");rec(c,"padding","0");}' +
      'rec(v,"width","100%");rec(v,"height","100%");rec(v,"max-width","none");rec(v,"max-height","none");rec(v,"object-fit","contain");rec(v,"background","#000");}' +
      'function start(){if(timer)return;timer=setInterval(iso,1000);iso();}' +
      'function stop(){if(timer){clearInterval(timer);timer=null;}}' +
      'window.__miaoClean={set:function(v){enabled=!!v;if(enabled){start();}else{stop();undo();}}};' +
      'window.__miaoClean.set(on);})();';
  }

  function applyCleanTo(w) {
    return;
  }

  function updateCleanBtn() {
    if (feedCleanBtn) feedCleanBtn.textContent = feedClean ? '显示原网页' : '精简画面';
  }
  updateCleanBtn();

  function activeWebview() {
    if (feedPlatform === 'dy' || feedPlatform === 'ks') return feedWebviews[feedPlatform];
    return null;
  }

  /* 隐藏内嵌抖音/快手网页自带的右侧滚动条，避免刷视频时右边出现一根竖条 */
  var FEED_HIDE_SCROLLBAR_CSS = 'html,body{scrollbar-width:none!important;-ms-overflow-style:none!important;}::-webkit-scrollbar{width:0!important;height:0!important;display:none!important;}';
  function hideWebviewScrollbars(w) {
    if (!w || !w.insertCSS) return;
    try {
      var p = w.insertCSS(FEED_HIDE_SCROLLBAR_CSS);
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  Object.keys(feedWebviews).forEach(function (k) {
    var w = feedWebviews[k];
    if (!w || !w.addEventListener) return;
    w.addEventListener('dom-ready', function () {
      hideWebviewScrollbars(w);
      if (w === activeWebview()) applyCleanTo(w);
    });
    w.addEventListener('did-navigate-in-page', function () {
      hideWebviewScrollbars(w);
    });
  });

  if (feedCleanBtn) {
    feedCleanBtn.addEventListener('click', function () {
      feedClean = !feedClean;
      try { localStorage.setItem('miao_feed_clean', feedClean ? '1' : '0'); } catch (e) {}
      updateCleanBtn();
      applyCleanTo(activeWebview());
    });
  }

  function showWebview(p) {
    Object.keys(feedWebviews).forEach(function (k) {
      var w = feedWebviews[k];
      if (!w) return;
      var on = (p === k);
      w.classList.toggle('active', on);
      if (on) {
        if (!w.dataset.loaded) {
          w.dataset.loaded = '1';
          w.src = FEED_WEB_URLS[k];
        }
        try { w.setAudioMuted(false); } catch (e) {}
        setTimeout(function () { if (w === activeWebview()) applyCleanTo(w); }, 600);
      } else {
        pauseWebview(w);
      }
    });
  }

  function applyFeedPlatform() {
    if (!feedViewEl) return;
    var isWeb = true;
    feedViewEl.classList.toggle('web-mode', isWeb);
    if (document.body.dataset.view !== 'feed') {
      showWebview('');
      return;
    }
    if (isWeb) {
      postToFeed('feed-hide');
      showWebview(feedPlatform);
    } else {
      showWebview('');
      postToFeed('feed-open');
    }
  }

  window.__setFeedPlatform = function (p) {
    if (p !== 'dy') return;
    feedPlatform = 'dy';
    try { localStorage.setItem('miao_feed_platform', 'dy'); } catch (err) {}
    applyFeedPlatform();
  };

  function setMainView(view) {
    currentView = view;
    document.body.dataset.view = view;
    if (view !== 'parse') {
      var hd = document.getElementById('historyDrawer');
      var hb = document.getElementById('historyBackdrop');
      if (hd) hd.classList.remove('open');
      if (hb) hb.classList.remove('open');
    }
    navBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
    if (view === 'feed') {
      applyFeedPlatform();
    } else {
      postToFeed('feed-hide');
      showWebview('');
    }
    if (view === 'music') ensureMusicLoaded();
    if (view === 'chat' && window.__chatOnShow) window.__chatOnShow();
  }
  navBtns.forEach(function (b) {
    b.addEventListener('click', function () { setMainView(b.dataset.view); });
  });
  document.body.dataset.view = 'chat';
  window.__setMainView = setMainView;

  /* ====================== 刷视频回传 ====================== */
  function handleFeedDownload(data) {
    if (!data || !data.url) return;
    setMainView('parse');
    var item = {
      id: data.id || ('bili-' + Date.now()),
      title: data.title || '热门视频',
      author: data.author || '热门作者',
      cover: data.cover || '',
      duration: 0,
      videoUrl: data.url,
      images: null,
      isImage: false,
      uid: 'feed-' + (data.id || Date.now()) + '-' + Date.now(),
      sourceUrl: '',
    };
    currentResults.push(item);
    try { addHistory(data, ''); } catch (e) {}
    renderResults();
    showToast('开始下载：' + item.title);
    setTimeout(function () { handleDownload(item.uid); }, 120);
  }

  /* 刷视频里选抖音/快手后粘贴分享链接：用主界面现有的解析能力逐条解析，再把可播放地址回传给刷视频 */
  function handleFeedResolveLinks(data) {
    var text = String((data && data.text) || '').trim();
    var platform = (data && data.platform) || 'dy';
    var links = [];
    try {
      if (typeof window.extractLinks === 'function') links = window.extractLinks(text);
    } catch (e) {}
    if (!links.length) links = text ? [text] : [];
    links = links.slice(0, 10);
    function reply(items, failed, err) {
      if (!feedFrame || !feedFrame.contentWindow) return;
      try {
        feedFrame.contentWindow.postMessage({
          source: 'miao-host', type: 'resolved-links', platform: platform,
          items: items, failed: failed, error: err || ''
        }, '*');
      } catch (e) {}
    }
    if (!window.electronAPI || typeof window.electronAPI.parseVideo !== 'function') {
      reply([], 0, '电脑版解析功能未就绪，请从正式 exe 启动');
      return;
    }
    var items = [], failed = 0, lastErr = '';
    var chain = Promise.resolve();
    links.forEach(function (link) {
      chain = chain.then(function () {
        return window.electronAPI.parseVideo(link).then(function (res) {
          if (!res || !res.ok || !res.data || !res.data.videoUrl) {
            failed += 1;
            lastErr = (res && res.error) || '解析失败';
            return;
          }
          var d = res.data;
          items.push({
            id: d.id || ('feed-' + Date.now() + '-' + items.length),
            title: d.title || '视频',
            author: d.author || '',
            cover: d.cover || '',
            rawVideoUrl: d.videoUrl,
            sourceUrl: link
          });
        }).catch(function (e) {
          failed += 1;
          lastErr = (e && e.message) || '解析失败';
        });
      });
    });
    chain.then(function () { reply(items, failed, lastErr); });
  }

  window.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object' || d.source !== 'miao-feed') return;
    if (d.type === 'close') setMainView('parse');
    else if (d.type === 'download') handleFeedDownload(d);
    else if (d.type === 'resolve-links') handleFeedResolveLinks(d);
  });

  /* ====================== 消息（腾讯 IM Web SDK） ====================== */
  var AUTH_KEY = 'miao_pc_chat_auth_v1';
  var DEVICE_KEY = 'miao_pc_device_id_v1';
  var CACHE_KEY = 'miao_pc_chat_member_cache_v2';
  var FALLBACK_SDK_APP_ID = 1600180719;

  var $id = function (id) { return document.getElementById(id); };
  var loadingEl = $id('chatLoading');
  var loadingSub = $id('chatLoadingSub');
  var meMenu = $id('chatMeMenu');
  var loginEl = $id('chatLogin');
  var appEl = $id('chatApp');
  var loginCode = $id('chatInviteCode');
  var loginAgree = $id('chatAgree');
  var loginBtn = $id('chatLoginBtn');
  var loginMsg = $id('chatLoginMsg');
  var meAvatar = $id('chatMeAvatar');
  var meName = $id('chatMeName');
  var acctAvatar = $id('acctAvatar');
  var acctName = $id('acctName');
  var acctPresence = $id('acctPresence');
  var acctSvip = $id('acctSvip');
  var acctLv = $id('acctLv');
  var listEl = $id('chatList');
  var threadHead = $id('chatThreadHead');
  var threadTitle = $id('chatThreadTitle');
  var messagesEl = $id('chatMessages');
  var composerEl = $id('chatComposer');
  var inputEl = $id('chatInput');
  var sendBtn = $id('chatSendBtn');
  var emojiBtn = $id('chatEmojiBtn');
  var emojiPanel = $id('chatEmojiPanel');
  var badgeEl = $id('chatNavBadge');
  var threadEl = $id('chatThread');
  var msgMenuEl = $id('chatMsgMenu');
  var composerCtxEl = $id('chatComposerContext');
  var multiBarEl = $id('chatMultiBar');
  var forwardMaskEl = $id('forwardMask');
  var forwardListEl = $id('forwardList');
  var forwardCloseEl = $id('forwardClose');

  var state = {
    auth: null,
    sdk: null,
    sdkAppId: 0,
    connecting: false,
    connected: false,
    tab: 'messages',
    listTab: 'messages',
    friendCode: '',
    managePeer: '',
    userStatuses: {},
    lastSeenMap: {},
    chatTimeAlt: false,
    statusSubscribed: false,
    profileUserId: '',
    profileData: null,
    profileMomentPhotos: [],
    profileMomentLoading: false,
    profileMomentReqId: 0,
    levelUserId: '',
    levelName: '',
    levelData: null,
    levelLoading: false,
    levelReqId: 0,
    presenceDraft: null,
    selfPresence: null,
    loginOpen: false,
    members: [],
    profiles: {},
    friendSettings: {},
    conversations: [],
    peerId: '',
    threadOpenPeer: '',
    messages: [],
    sending: false,
    convRefreshTimer: null,
    bound: false,
    membersRetry: 0,
    membersTimer: null,
    loadingShownAt: 0,
    readTimer: null,
    c2cReadAt: 0,
    lastReportedC2cReadAt: 0,
    presenceTimer: null,
    presenceSending: false,
    quoteMsg: null,
    editingMsgId: '',
    preEditDraft: '',
    multiMode: false,
    selectedMsgIds: {},
    deletionCache: {},
    deletionCacheOwner: '',
    lastDeletionPrefetchAt: 0,
    forwardText: '',
  };
  try { state.chatTimeAlt = localStorage.getItem('miao_pc_chat_time_alt_v1') === '1'; } catch (e) {}

  function getDeviceId() {
    var id = '';
    try { id = localStorage.getItem(DEVICE_KEY) || ''; } catch (e) {}
    if (!id) {
      id = 'pc-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      try { localStorage.setItem(DEVICE_KEY, id); } catch (e) {}
    }
    return id;
  }

  function loadAuth() {
    try {
      var raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (obj && obj.token && obj.user && obj.user.id) return obj;
    } catch (e) {}
    return null;
  }

  function saveAuth() {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(state.auth)); } catch (e) {}
  }

  /* 好友资料（头像/昵称）本地缓存：下次启动先用缓存渲染，不用等网络 */
  function saveMembersCache() {
    if (!state.auth || !state.auth.user || !state.members || !state.members.length) return;
    try {
      var slim = {};
      Object.keys(state.profiles || {}).forEach(function (uid) {
        var p = state.profiles[uid] || {};
        slim[uid] = { nickname: p.nickname || '', avatar: p.avatar || '', svip: !!p.svip, level: Number(p.level) || 0 };
      });
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        owner: state.auth.user.id,
        members: state.members,
        profiles: slim,
        friendSettings: state.friendSettings || {},
        ts: Date.now(),
      }));
    } catch (e) {}
  }

  function loadMembersCache() {
    if (!state.auth || !state.auth.user) return false;
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      var obj = JSON.parse(raw);
      if (!obj || obj.owner !== state.auth.user.id) return false;
      if (!Array.isArray(obj.members) || !obj.members.length) return false;
      state.members = obj.members;
      state.profiles = obj.profiles || {};
      state.friendSettings = obj.friendSettings || {};
      return true;
    } catch (e) {
      return false;
    }
  }

  function applySelfAvatar() {
    var me = state.auth && state.auth.user && state.auth.user.id;
    if (!me) return;
    var selfAvatar = getAvatar(me);
    if (selfAvatar) {
      if (meAvatar) meAvatar.innerHTML = '<img src="' + esc(selfAvatar) + '" alt="">';
    } else if (meAvatar) {
      meAvatar.textContent = ((state.auth.user.nickname || me) + '').trim().slice(0, 1).toUpperCase();
    }
    applyAccountCard();
  }

  /* 左侧栏顶部：头像 + 昵称 + svip + 等级 lv */
  function applyAccountCard() {
    if (!acctName) return;
    var user = state.auth && state.auth.user;
    if (!user || !user.id) {
      acctName.textContent = '点击登录';
      acctName.title = '';
      if (acctAvatar) acctAvatar.textContent = '喵';
      if (acctSvip) acctSvip.style.display = 'none';
      if (acctLv) acctLv.style.display = 'none';
      if (acctPresence) acctPresence.textContent = '';
      var menuEl0 = $id('acctMenu');
      if (menuEl0) menuEl0.classList.remove('open');
      var ownerBtn0 = $id('acctOwnerBtn');
      if (ownerBtn0) ownerBtn0.style.display = 'none';
      var delBtn0 = $id('acctDeleteBtn');
      if (delBtn0) delBtn0.style.display = 'none';
      var logoutRow0 = $id('settingsLogoutRow');
      if (logoutRow0) logoutRow0.style.display = 'none';
      var deleteRow0 = $id('settingsDeleteRow');
      if (deleteRow0) deleteRow0.style.display = 'none';
      var ownerRow0 = $id('settingsOwnerRow');
      if (ownerRow0) ownerRow0.style.display = 'none';
      return;
    }
    var p = (state.profiles && state.profiles[user.id]) || {};
    var nm = p.nickname || user.nickname || user.visibleId || '成员';
    acctName.textContent = nm;
    acctName.title = nm;
    if (acctAvatar) {
      var acctAvatarUrl = p.avatar || getAvatar(user.id);
      if (acctAvatarUrl) acctAvatar.innerHTML = '<img src="' + esc(acctAvatarUrl) + '" alt="">';
      else acctAvatar.textContent = (nm || '喵').trim().slice(0, 1).toUpperCase();
    }
    if (acctSvip) acctSvip.style.display = isSvipUser(user.id) ? '' : 'none';
    var ownerBtn = $id('acctOwnerBtn');
    if (ownerBtn) ownerBtn.style.display = isOwnerUser(user.id) ? '' : 'none';
    var delBtn = $id('acctDeleteBtn');
    if (delBtn) delBtn.style.display = isOwnerUser(user.id) ? 'none' : '';
    var logoutRow = $id('settingsLogoutRow');
    if (logoutRow) logoutRow.style.display = '';
    var deleteRow = $id('settingsDeleteRow');
    if (deleteRow) deleteRow.style.display = isOwnerUser(user.id) ? 'none' : '';
    var ownerRow = $id('settingsOwnerRow');
    if (ownerRow) ownerRow.style.display = isOwnerUser(user.id) ? '' : 'none';
    if (acctLv) {
      var lv = Number(p.level) || 1;
      acctLv.textContent = formatLevel(lv);
      acctLv.style.display = '';
      acctLv.setAttribute('data-level-uid', user.id);
      acctLv.setAttribute('data-level-name', nm);
    }
    applySelfPresenceUI();
  }

  function showLoginMsg(text, isError) {
    if (!loginMsg) return;
    loginMsg.textContent = text || '';
    loginMsg.classList.toggle('error', !!isError);
  }

  function showLoadingView(text) {
    if (!state.loadingShownAt) state.loadingShownAt = Date.now();
    if (loadingEl) loadingEl.style.display = '';
    if (loadingSub && text) loadingSub.textContent = text;
    loginEl.style.display = 'none';
    appEl.style.display = 'none';
  }

  function showLoginView() {
    state.loadingShownAt = 0;
    state.loginOpen = true;
    if (loadingEl) loadingEl.style.display = 'none';
    loginEl.style.display = '';
    appEl.style.display = 'none';
    renderRecentAccounts();
  }

  /* 未登录时的消息页：保持空白，只有点左上角头像才打开登录卡片 */
  function showChatBlank() {
    state.loadingShownAt = 0;
    state.loginOpen = false;
    if (loadingEl) loadingEl.style.display = 'none';
    if (loginEl) loginEl.style.display = 'none';
    if (appEl) appEl.style.display = 'none';
  }

  function showAppView() {
    state.loadingShownAt = 0;
    state.loginOpen = false;
    if (loadingEl) loadingEl.style.display = 'none';
    loginEl.style.display = 'none';
    appEl.style.display = '';
  }

  function getMember(userId) {
    for (var i = 0; i < state.members.length; i++) {
      if (state.members[i].userId === userId) return state.members[i];
    }
    return null;
  }

  function displayName(userId) {
    var s = state.friendSettings && state.friendSettings[userId];
    if (s && s.remark) return s.remark;
    var m = getMember(userId);
    var profile = state.profiles && state.profiles[userId];
    if (profile && profile.nickname) return profile.nickname;
    if (m && m.nickname) return m.nickname;
    return userId || '好友';
  }

  var DEFAULT_AVATAR = 'assets/avatars/avatar1.jpg';

  function getAvatar(userId) {
    var m = getMember(userId);
    var profile = state.profiles && state.profiles[userId];
    if (profile && profile.avatar) return profile.avatar;
    if (m && m.avatar) return m.avatar;
    return DEFAULT_AVATAR;
  }

  function isDeletedFriend(userId) {
    var s = state.friendSettings && state.friendSettings[userId];
    return !!(s && s.deleted);
  }

  function isBlockedFriend(userId) {
    var s = state.friendSettings && state.friendSettings[userId];
    return !!(s && s.blocked);
  }

  function renderThreadHead(peerId) {
    if (!threadTitle || !peerId) return;
    var name = displayName(peerId) || '';
    threadTitle.innerHTML = esc(name) + nameBadgesHtml(peerId);
  }

  function avatarHtml(userId, name, cls) {
    var avatar = getAvatar(userId);
    var initial = esc((name || userId || '?').trim().slice(0, 1).toUpperCase());
    if (avatar) {
      return '<div class="' + cls + '" data-uid="' + esc(userId || '') + '"><img src="' + esc(avatar) + '" alt="" onerror="this.style.display=\'none\';this.parentNode.textContent=\'' + initial + '\'"></div>';
    }
    return '<div class="' + cls + '" data-uid="' + esc(userId || '') + '">' + initial + '</div>';
  }

  /* ---------- SVIP / 等级积分 ---------- */
  var SVIP_USER_ID = 'miao01';
  var LEVEL_MAX = 999;
  var LEVEL_STEP = 100;

  function isSvipUser(uid) {
    uid = String(uid || '');
    var p = state.profiles && state.profiles[uid];
    if (p && p.svip) return true;
    return uid.toLowerCase() === SVIP_USER_ID;
  }
  function isOwnerUser(uid) {
    return String(uid || '').trim() === 'miao01';
  }

  function userLevel(uid) {
    var p = state.profiles && state.profiles[String(uid || '')];
    var lv = p ? (Number(p.level) || 0) : 0;
    if (!lv && state.auth && state.auth.user && String(uid) === state.auth.user.id) lv = 1;
    return lv;
  }

  function formatLevel(level) {
    var lv = Math.max(1, Number(level) || 1);
    if (lv >= LEVEL_MAX) return 'lv999+';
    return 'lv' + lv;
  }

  function nameBadgesHtml(uid, plain) {
    if (!uid) return '';
    var html = '';
    if (isSvipUser(uid)) {
      html += plain
        ? '<span class="name-svip">svip</span>'
        : '<span class="name-svip" data-svip="1" role="button" title="查看 SVIP 特权">svip</span>';
    }
    var lv = userLevel(uid);
    if (lv > 0) {
      html += plain
        ? '<span class="name-lv">' + esc(formatLevel(lv)) + '</span>'
        : '<span class="name-lv" data-level-uid="' + esc(uid) + '" data-level-name="' + esc(displayName(uid)) + '" role="button" title="查看等级中心">' + esc(formatLevel(lv)) + '</span>';
    }
    return html;
  }

  function syncSelfPoints(summary) {
    if (!state.auth || !state.auth.user || !summary) return;
    var selfId = state.auth.user.id;
    var p = Object.assign({}, state.profiles[selfId] || {});
    var lv = Number(summary.level);
    var pts = Number(summary.points);
    if (!isNaN(lv) && lv > 0) p.level = lv;
    if (!isNaN(pts)) p.points = pts;
    if (summary.svip != null) p.svip = !!summary.svip;
    state.profiles[selfId] = p;
    if (state.profileUserId === selfId && state.profileData) {
      state.profileData = Object.assign({}, state.profileData, { level: p.level, points: p.points });
      renderProfile(state.profileData);
    }
    applyAccountCard();
    renderList();
    saveMembersCache();
  }

  function awardPoints(type, amount) {
    if (!state.auth || !state.auth.token) return Promise.resolve();
    return chatApi('/api/points/event', { method: 'POST', body: { type: type, amount: amount || 1 } })
      .then(function (json) {
        if (json && json.summary) syncSelfPoints(json.summary);
        return json;
      })
      .catch(function () {});
  }

  function claimDailyLogin() {
    if (!state.auth || !state.auth.token) return;
    var day = '';
    try {
      day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
    } catch (e) {
      var d = new Date();
      day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    var key = 'miao_pc_points_login_day_v1';
    try { if (localStorage.getItem(key) === day) return; } catch (e) {}
    chatApi('/api/points/event', { method: 'POST', body: { type: 'login', amount: 1 } })
      .then(function (json) {
        try { localStorage.setItem(key, day); } catch (e) {}
        if (json && json.summary) syncSelfPoints(json.summary);
      })
      .catch(function () {});
  }

  function formatListTime(sec) {
    if (!sec) return '';
    var d = new Date(sec * 1000);
    var now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    if (sameDay) return hm;
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
  }

  var CHAT_WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function pad2Num(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function dayStartMs(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  function formatChatTime(sec) {
    if (!sec) return '';
    var d = new Date(sec * 1000);
    var now = new Date();
    var hm = pad2Num(d.getHours()) + ':' + pad2Num(d.getMinutes());
    if (state.chatTimeAlt) {
      return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
        CHAT_WEEKDAYS_CN[d.getDay()] + ' ' + hm;
    }
    var dayDiff = Math.round((dayStartMs(now) - dayStartMs(d)) / 86400000);
    if (dayDiff <= 0) return '今天 ' + hm;
    if (dayDiff === 1) return '昨天 ' + hm;
    if (dayDiff === 2) return '前天 ' + hm;
    if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
  }

  function formatLastSeenTime(sec) {
    var ts = Number(sec) || 0;
    if (ts <= 0) return '离线';
    var diff = Math.max(0, Date.now() - ts);
    if (diff < 60000) return '刚刚在线';
    var mins = Math.floor(diff / 60000);
    if (mins < 60) return mins + '分钟前在线';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + '小时前在线';
    var days = Math.floor(hours / 24);
    if (days < 30) return days + '天前在线';
    if (days < 365) return Math.max(1, Math.floor(days / 30)) + '个月前在线';
    return Math.max(1, Math.floor(days / 365)) + '年前在线';
  }

  function toggleChatTimeStyle() {
    state.chatTimeAlt = !state.chatTimeAlt;
    try { localStorage.setItem('miao_pc_chat_time_alt_v1', state.chatTimeAlt ? '1' : '0'); } catch (e) {}
    var prevTop = messagesEl ? messagesEl.scrollTop : 0;
    var nearBottom = messagesEl
      ? (messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80)
      : true;
    renderMessages(false);
    if (messagesEl && !nearBottom) messagesEl.scrollTop = prevTop;
    showToast(state.chatTimeAlt ? '时间显示已切换：年份 · 星期 · 24小时制' : '时间显示已切换：昨天/前天 · 24小时制');
  }

  var POKE_CODE = '[[miao:nudge]]';
  var POKE_CODE_RE = /^\[\[miao:nudge\]\]$/i;
  var COUNTER_CODE = '[[miao:counter]]';
  var COUNTER_CODE_RE = /^\[\[miao:counter\]\]$/i;
  function parsePokeCode(text) {
    return POKE_CODE_RE.test(String(text == null ? '' : text).trim());
  }
  function parseCounterCode(text) {
    return COUNTER_CODE_RE.test(String(text == null ? '' : text).trim());
  }
  function isPokeMessage(m) {
    return !!(m && m.type === 'TIMTextElem' && m.payload && parsePokeCode(m.payload.text));
  }
  function isCounterMessage(m) {
    if (!m) return false;
    if (m._miaoCounter) return true;
    return !!(m.type === 'TIMTextElem' && m.payload && parseCounterCode(m.payload.text));
  }
  var STICKER_CODE_RE = /^\[\[miao:([a-z0-9]+):([A-Za-z0-9]+)\]\]$/;
  function parseStickerCode(text) {
    var m = STICKER_CODE_RE.exec(String(text == null ? '' : text).trim());
    if (!m) return null;
    return { cat: m[1], id: m[2], key: m[1] + ':' + m[2] };
  }

  function msgPreview(m) {
    if (!m) return '';
    var t = m.type || '';
    if (t === 'TIMTextElem') {
      var rawText = (m.payload && m.payload.text) || '';
      if (parsePokeCode(rawText)) return '[戳一戳]';
      if (parseCounterCode(rawText)) return '[回戳]';
      if (parseStickerCode(rawText)) return '[表情]';
      return rawText;
    }
    if (t === 'TIMImageElem') return '[图片]';
    if (t === 'TIMSoundElem') return '[语音]';
    if (t === 'TIMVideoFileElem') return '[视频]';
    if (t === 'TIMFileElem') return '[文件]';
    return '[消息]';
  }

  function messageStickerId(m) {
    if (!m) return '';
    if (m._miaoStickerId) return m._miaoStickerId;
    var raw = m.cloudCustomData;
    if (!raw) return '';
    if (typeof raw === 'object') return raw.stickerId || '';
    try {
      var obj = JSON.parse(raw);
      return (obj && obj.stickerId) ? String(obj.stickerId) : '';
    } catch (e) {
      return '';
    }
  }

  function messageImageSrc(m) {
    if (!m || m.type !== 'TIMImageElem') return '';
    var sid = messageStickerId(m);
    if (sid) {
      var localItem = findStickerById(sid);
      if (localItem && localItem.data) return localItem.data;
    }
    if (m._miaoStickerUrl) return m._miaoStickerUrl;
    var p = m.payload || {};
    var c = p.content || {};
    var file = p.file || c.file;
    if (file && typeof Blob !== 'undefined' && file instanceof Blob) {
      try {
        m._miaoStickerUrl = URL.createObjectURL(file);
        return m._miaoStickerUrl;
      } catch (e) {}
    }
    var arr = p.imageInfoArray || c.imageInfoArray || [];
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i] || {};
      var url = item.imageUrl || item.url || '';
      if (url) return url;
    }
    return p.imageUrl || p.url || '';
  }

  function stickerAnimPick(seed) {
    var str = String(seed || 'miao');
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    var names = ['bounce', 'wiggle', 'pulse', 'jelly'];
    return {
      cls: names[h % names.length],
      delay: -(((h >>> 4) % 1800) / 1000)
    };
  }

  /* ---------- 消息右键菜单 / 引用 / 编辑 / 多选 / 转发 ---------- */
  function findMessageById(id) {
    if (!id) return null;
    for (var i = 0; i < state.messages.length; i++) {
      if (state.messages[i] && state.messages[i].ID === id) return state.messages[i];
    }
    return null;
  }

  function msgText(m) {
    if (!m) return '';
    if (m.isRevoked) return '消息已撤回';
    if (m.type === 'TIMTextElem') {
      var mt = (m.payload && m.payload.text) || '';
      if (parsePokeCode(mt)) return '[戳一戳]';
      if (parseCounterCode(mt)) return '[回戳]';
      return parseStickerCode(mt) ? '[表情]' : mt;
    }
    return msgPreview(m);
  }

  var pokeFxTimer = null;
  var pokeSeenIds = {};
  function triggerPokeEffect(msg, outgoing) {
    var id = msg && msg.ID;
    if (!outgoing && id) {
      if (pokeSeenIds[id]) return;
      pokeSeenIds[id] = 1;
    }
    var overlay = document.getElementById('pokeOverlay');
    var textEl = document.getElementById('pokeOverlayText');
    if (textEl) {
      if (outgoing) {
        textEl.textContent = '你 戳了戳对方';
      } else {
        var name = (msg && (msg.nick || displayName(msg.from))) || '对方';
        textEl.textContent = name + ' 戳了戳你';
      }
    }
    var shell = document.querySelector('.app-shell');
    if (overlay) {
      overlay.style.zIndex = '9999';
      overlay.classList.remove('show');
      void overlay.offsetWidth;
      overlay.classList.add('show');
    }
    if (shell) {
      if (shell._miaoPokeAnim) {
        try { shell._miaoPokeAnim.cancel(); } catch (_) {}
        shell._miaoPokeAnim = null;
      }
      if (typeof shell.animate === 'function') {
        shell._miaoPokeAnim = shell.animate([
          { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
          { transform: 'translate3d(-24px, 7px, 0) rotate(-.75deg)' },
          { transform: 'translate3d(22px, -8px, 0) rotate(.75deg)' },
          { transform: 'translate3d(-18px, 6px, 0) rotate(-.55deg)' },
          { transform: 'translate3d(15px, -5px, 0) rotate(.55deg)' },
          { transform: 'translate3d(-11px, 4px, 0) rotate(-.35deg)' },
          { transform: 'translate3d(8px, -3px, 0) rotate(.3deg)' },
          { transform: 'translate3d(-5px, 2px, 0) rotate(-.18deg)' },
          { transform: 'translate3d(2px, -1px, 0) rotate(0deg)' },
          { transform: 'translate3d(0, 0, 0) rotate(0deg)' }
        ], { duration: 780, easing: 'cubic-bezier(.36,.07,.19,.97)' });
      } else {
        shell.classList.remove('poke-shake');
        void shell.offsetWidth;
        shell.classList.add('poke-shake');
      }
    }
    if (pokeFxTimer) clearTimeout(pokeFxTimer);
    pokeFxTimer = setTimeout(function () {
      pokeFxTimer = null;
      if (overlay) overlay.classList.remove('show');
      if (shell) {
        shell.classList.remove('poke-shake');
        if (shell._miaoPokeAnim) {
          try { shell._miaoPokeAnim.cancel(); } catch (_) {}
          shell._miaoPokeAnim = null;
        }
      }
    }, 1900);
  }

  /* ---------- 戳一戳 12+ 超载 / 反噬 / 固定位置挑衅 ---------- */
  var POKE_STORM_MS = 9800;
  var POKE_TAUNT_HOLD_MS = 7200;
  var POKE_BACKFIRE_TAUNT_MS = 10000;
  var POKE_COMBO_WINDOW_MS = 4500;

  var pokeBattle = {
    peerId: '',
    role: '',
    stormActive: false,
    stormKind: '',
    incomingCount: 0,
    outgoingCount: 0,
    lastIncomingAt: 0,
    lastOutgoingAt: 0,
    tauntVisible: false,
    tauntUntil: 0,
    counterVisible: false,
    tickTimer: null
  };
  var pokeIncomingEffectSeen = {};

  function resetPokeBattle() {
    if (pokeBattle.tickTimer) {
      clearInterval(pokeBattle.tickTimer);
      pokeBattle.tickTimer = null;
    }
    pokeBattle.peerId = '';
    pokeBattle.role = '';
    pokeBattle.stormActive = false;
    pokeBattle.stormKind = '';
    pokeBattle.incomingCount = 0;
    pokeBattle.outgoingCount = 0;
    pokeBattle.lastIncomingAt = 0;
    pokeBattle.lastOutgoingAt = 0;
    pokeBattle.tauntVisible = false;
    pokeBattle.tauntUntil = 0;
    pokeBattle.counterVisible = false;
    if (window.PokeBattle && typeof window.PokeBattle.reset === 'function') {
      try { window.PokeBattle.reset(); } catch (e) {}
    }
  }

  function ensurePokeBattleTicker() {
    if (pokeBattle.tickTimer) return;
    pokeBattle.tickTimer = setInterval(function () {
      var now = Date.now();
      if (pokeBattle.tauntVisible && now >= pokeBattle.tauntUntil
          && !(pokeBattle.stormActive && pokeBattle.stormKind === 'victim')) {
        pokeBattle.tauntVisible = false;
        if (window.PokeBattle) window.PokeBattle.setTaunts(false);
        if (!pokeBattle.stormActive) pokeBattle.role = '';
      }
      if (!pokeBattle.stormActive && !pokeBattle.tauntVisible && !pokeBattle.counterVisible) {
        clearInterval(pokeBattle.tickTimer);
        pokeBattle.tickTimer = null;
      }
    }, 180);
  }

  function showPokeBattleTaunts(holdMs) {
    if (!window.PokeBattle || pokeBattle.role !== 'defender') return;
    pokeBattle.tauntUntil = Date.now() + holdMs;
    if (!pokeBattle.tauntVisible) {
      window.PokeBattle.setTaunts(true);
      pokeBattle.tauntVisible = true;
    }
    ensurePokeBattleTicker();
  }

  function hidePokeBattleTaunts() {
    pokeBattle.tauntVisible = false;
    pokeBattle.tauntUntil = 0;
    if (window.PokeBattle) window.PokeBattle.setTaunts(false);
  }

  function startVictimStorm() {
    pokeBattle.role = 'defender';
    pokeBattle.stormActive = true;
    pokeBattle.stormKind = 'victim';
    if (window.PokeBattle) {
      window.PokeBattle.startStorm({ kind: 'victim', duration: POKE_STORM_MS });
      pokeBattle.counterVisible = true;
      window.PokeBattle.setCounter(true);
    } else {
      pokeBattle.counterVisible = false;
    }
    showPokeBattleTaunts(POKE_TAUNT_HOLD_MS);
  }

  function handleIncomingPoke(peer) {
    if (peer == null) peer = state.peerId;
    if (!peer) return;
    if (pokeBattle.peerId !== peer) resetPokeBattle();
    pokeBattle.peerId = peer;
    var now = Date.now();
    if (!pokeBattle.stormActive && now - pokeBattle.lastIncomingAt > POKE_COMBO_WINDOW_MS) {
      pokeBattle.incomingCount = 0;
    }
    pokeBattle.incomingCount += 1;
    pokeBattle.lastIncomingAt = now;

    if (pokeBattle.stormActive && pokeBattle.stormKind === 'backfire') {
      if (window.PokeBattle) window.PokeBattle.extendStorm(POKE_STORM_MS);
      return;
    }
    if (pokeBattle.stormActive && pokeBattle.stormKind === 'victim') {
      if (window.PokeBattle) window.PokeBattle.extendStorm(POKE_STORM_MS);
      if (pokeBattle.role === 'defender') showPokeBattleTaunts(POKE_TAUNT_HOLD_MS);
      return;
    }
    // 反噬之后：我们仍是被戳的一方，挑衅继续保留；对方重新戳满 12+ 才再次让我们这里下雨
    if (pokeBattle.role === 'defender' && pokeBattle.tauntVisible) {
      showPokeBattleTaunts(POKE_TAUNT_HOLD_MS);
    }
    if (pokeBattle.incomingCount >= 12) startVictimStorm();
  }

  function handleOutgoingPoke() {
    if (!state.peerId) return;
    if (pokeBattle.peerId !== state.peerId) resetPokeBattle();
    pokeBattle.peerId = state.peerId;
    var now = Date.now();
    if (!pokeBattle.stormActive && now - pokeBattle.lastOutgoingAt > POKE_COMBO_WINDOW_MS) {
      pokeBattle.outgoingCount = 0;
    }
    pokeBattle.outgoingCount += 1;
    pokeBattle.lastOutgoingAt = now;
    // 反噬后我们只要继续戳，自己身上的暴雨就一直按正常流程延续；停手才会冷却结束
    if (pokeBattle.stormActive && pokeBattle.stormKind === 'backfire' && window.PokeBattle) {
      window.PokeBattle.extendStorm(POKE_STORM_MS);
    }
  }

  function handleIncomingCounter(peer) {
    if (peer == null) peer = state.peerId;
    if (!peer) return;
    if (pokeBattle.peerId !== peer) resetPokeBattle();
    pokeBattle.peerId = peer;
    pokeBattle.role = 'attacker';
    pokeBattle.incomingCount = 0;
    pokeBattle.outgoingCount = 0; // 对方已回戳反噬，我们需要重新戳满 12+ 才会让对方再下雨
    hidePokeBattleTaunts();
    pokeBattle.counterVisible = false;
    if (window.PokeBattle) window.PokeBattle.setCounter(false);
    pokeBattle.stormActive = true;
    pokeBattle.stormKind = 'backfire';
    if (window.PokeBattle) {
      window.PokeBattle.startStorm({ kind: 'backfire', duration: POKE_STORM_MS });
    }
    ensurePokeBattleTicker();
  }

  function handleLocalCounterClick() {
    if (!(pokeBattle.stormActive && pokeBattle.stormKind === 'victim')) {
      if (window.PokeBattle) window.PokeBattle.setCounter(false);
      return;
    }
    // 只点一次就触发反噬：先发回戳信号，再把我们这侧立刻停雨
    if (!sendCounterSignal()) {
      if (window.PokeBattle) window.PokeBattle.setCounter(true);
      return;
    }
    pokeBattle.stormActive = false;
    pokeBattle.stormKind = '';
    pokeBattle.incomingCount = 0;
    pokeBattle.counterVisible = false;
    if (window.PokeBattle) {
      window.PokeBattle.stopStorm();
      window.PokeBattle.setCounter(false);
    }
    pokeBattle.role = 'defender';
    // 反噬期间我们继续可以挑衅；对方继续戳时再刷新保留时间
    showPokeBattleTaunts(POKE_BACKFIRE_TAUNT_MS);
  }

  function onLocalStormEnded() {
    var kind = pokeBattle.stormKind;
    pokeBattle.stormActive = false;
    pokeBattle.stormKind = '';
    if (kind === 'victim') {
      pokeBattle.incomingCount = 0;
      pokeBattle.counterVisible = false;
      if (window.PokeBattle) window.PokeBattle.setCounter(false);
      if (pokeBattle.role === 'defender') showPokeBattleTaunts(POKE_TAUNT_HOLD_MS);
    } else if (kind === 'backfire') {
      pokeBattle.outgoingCount = 0;
    }
    if (pokeBattle.tauntVisible) ensurePokeBattleTicker();
  }

  if (window.PokeBattle && typeof window.PokeBattle.init === 'function') {
    window.PokeBattle.init({
      container: document.body,
      onTaunt: function (text) { sendTauntMessage(text); },
      onCounter: function () { handleLocalCounterClick(); },
      onStormEnd: function () { onLocalStormEnded(); }
    });
  }

  function copyMessageText(text) {
    text = String(text == null ? '' : text);
    if (!text) { showToast('没有可复制的内容'); return; }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(ok ? '已复制' : '复制失败，请手动复制');
      } catch (e) {
        showToast('复制失败，请手动复制');
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast('已复制'); }).catch(fallback);
    } else {
      fallback();
    }
  }

  function hideMsgMenu() {
    if (msgMenuEl) msgMenuEl.classList.remove('show');
  }

  function renderComposerContext() {
    if (!composerCtxEl) return;
    var editing = state.editingMsgId ? findMessageById(state.editingMsgId) : null;
    var quote = state.quoteMsg;
    var labelEl = $id('chatCtxLabel');
    var textEl = $id('chatCtxText');
    if (editing) {
      composerCtxEl.classList.add('show');
      if (labelEl) labelEl.textContent = '编辑消息';
      if (textEl) textEl.textContent = msgText(editing);
    } else if (quote) {
      composerCtxEl.classList.add('show');
      if (labelEl) labelEl.textContent = '引用 ' + quote.name;
      if (textEl) textEl.textContent = quote.text;
    } else {
      composerCtxEl.classList.remove('show');
    }
    if (sendBtn) sendBtn.textContent = editing ? '保存' : '发送';
    if (inputEl) {
      inputEl.placeholder = editing ? '修改消息，Enter 保存，Esc 取消' : '输入消息，Enter 发送，Shift+Enter 换行';
    }
  }

  function cancelComposerContext() {
    if (state.editingMsgId) {
      state.editingMsgId = '';
      if (inputEl) inputEl.value = state.preEditDraft || '';
      state.preEditDraft = '';
    }
    state.quoteMsg = null;
    renderComposerContext();
  }

  function startQuoteMessage(m) {
    if (!m || m.isRevoked) return;
    state.editingMsgId = '';
    if (inputEl && state.preEditDraft) { inputEl.value = state.preEditDraft; state.preEditDraft = ''; }
    var text = msgText(m);
    if (text.length > 80) text = text.slice(0, 80) + '…';
    state.quoteMsg = { id: m.ID, name: displayName(m.from) || '好友', text: text };
    renderComposerContext();
    try { inputEl.focus(); } catch (e) {}
  }

  function startEditMessage(m) {
    if (!m || m.isRevoked) return;
    state.quoteMsg = null;
    state.preEditDraft = inputEl ? inputEl.value : '';
    state.editingMsgId = m.ID;
    if (inputEl) {
      inputEl.value = msgText(m);
      try { inputEl.focus(); inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); } catch (e) {}
    }
    renderComposerContext();
  }

  function updateMultiBar() {
    if (!multiBarEl) return;
    multiBarEl.style.display = state.multiMode ? 'flex' : 'none';
    if (composerEl) composerEl.style.display = state.multiMode ? 'none' : (state.peerId ? 'flex' : 'none');
    var count = Object.keys(state.selectedMsgIds).filter(function (id) { return !!findMessageById(id); }).length;
    var countEl = $id('chatMultiCount');
    if (countEl) countEl.textContent = '已选 ' + count + ' 条';
    ['chatMultiCopy', 'chatMultiForward', 'chatMultiDelete'].forEach(function (id) {
      var b = $id(id);
      if (b) b.disabled = count === 0;
    });
  }

  function selectedMessages() {
    return state.messages.filter(function (m) { return m && m.ID && state.selectedMsgIds[m.ID]; });
  }

  function enterMultiMode(id) {
    if (state.editingMsgId || state.quoteMsg) cancelComposerContext();
    state.multiMode = true;
    state.selectedMsgIds = {};
    if (id) state.selectedMsgIds[id] = true;
    hideMsgMenu();
    renderMessages();
    updateMultiBar();
  }

  function exitMultiMode() {
    state.multiMode = false;
    state.selectedMsgIds = {};
    renderMessages();
    updateMultiBar();
  }

  function toggleSelectMessage(id) {
    if (!id || !findMessageById(id)) return;
    if (state.selectedMsgIds[id]) delete state.selectedMsgIds[id];
    else state.selectedMsgIds[id] = true;
    renderMessages();
    updateMultiBar();
  }

  function renderForwardList() {
    if (!forwardListEl) return;
    var me = state.auth ? state.auth.user.id : '';
    var targets = (state.members || []).filter(function (m) { return m && m.userId && m.userId !== me; });
    if (!targets.length) {
      forwardListEl.innerHTML = '<div class="forward-empty">还没有可转发的好友</div>';
      return;
    }
    forwardListEl.innerHTML = targets.map(function (m) {
      var nm = displayName(m.userId) || m.nickname || m.userId;
      return '<button class="forward-item" type="button" data-forward-uid="' + esc(m.userId) + '">' +
        avatarHtml(m.userId, nm, 'chat-msg-avatar') + '<span>' + esc(nm) + '</span></button>';
    }).join('');
  }

  function openForwardModal(text) {
    state.forwardText = text || '';
    if (!forwardMaskEl || !forwardListEl) return;
    if (!state.forwardText) { showToast('没有可转发的内容'); return; }
    renderForwardList();
    forwardMaskEl.classList.add('show');
  }

  function closeForwardModal() {
    if (forwardMaskEl) forwardMaskEl.classList.remove('show');
    state.forwardText = '';
  }

  function forwardTextToFriend(uid) {
    var text = state.forwardText;
    if (!uid || !text) return;
    if (!state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    closeForwardModal();
    var message;
    try {
      message = state.sdk.createTextMessage({
        to: uid,
        conversationType: TencentCloudChat.TYPES.CONV_C2C,
        payload: { text: text },
      });
    } catch (e) { showToast('转发失败'); return; }
    state.sdk.sendMessage(message).then(function () {
      if (state.peerId === uid && !state.messages.some(function (m) { return m.ID === message.ID; })) {
        state.messages.push(message);
        renderMessages(true);
      }
      scheduleRefreshConversations();
      showToast('已转发给 ' + displayName(uid));
    }).catch(function (e) {
      showToast('转发失败：' + ((e && (e.message || e.msg)) || '网络异常'));
    });
  }

  function openMsgMenu(m, x, y) {
    if (!msgMenuEl || !m) return;
    state.menuMsgId = m.ID;
    var me = state.auth ? state.auth.user.id : '';
    var own = m.from === me;
    var isText = m.type === 'TIMTextElem';
    var revoked = !!m.isRevoked;
    var svip = isSvipUser(me);
    function showAct(act, visible) {
      var b = msgMenuEl.querySelector('[data-msg-act="' + act + '"]');
      if (b) b.style.display = visible ? '' : 'none';
    }
    showAct('copy', !revoked);
    showAct('quote', !revoked);
    showAct('edit', own && isText && !revoked);
    showAct('forward', !revoked);
    showAct('select', true);
    showAct('revoke', own && !revoked);
    showAct('delete', true);
    showAct('delete-both', svip && !revoked);
    msgMenuEl.classList.add('show');
    var w = msgMenuEl.offsetWidth || 150;
    var h = msgMenuEl.offsetHeight || 220;
    var left = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    var top = Math.max(8, Math.min(y, window.innerHeight - h - 8));
    msgMenuEl.style.left = left + 'px';
    msgMenuEl.style.top = top + 'px';
  }

  /* ---------- 后端接口（主进程转发） ---------- */
  function rawApi(path, method, body, token) {
    return window.electronAPI.apiRequest({
      path: path,
      method: method || 'GET',
      body: body == null ? null : body,
      token: token || '',
    });
  }

  function chatApi(path, options) {
    var opt = options || {};
    return rawApi(path, opt.method || 'GET', opt.body == null ? null : opt.body, (state.auth && state.auth.token) || '')
      .then(function (res) {

        if (!res || !res.ok) {
          var msg = (res && res.json && (res.json.message || res.json.error)) ||
            (res && res.error) || ('请求失败' + (res && res.status ? '（' + res.status + '）' : ''));
          throw new Error(msg);
        }
        return res.json || {};
      });
  }

  // SVIP 消息特权：走后端管理员接口，绕过客户端编辑/撤回时间限制，并支持双向删除记录。
  function svipMessageAction(action, m, extra) {
    var me = state.auth && state.auth.user ? state.auth.user.id : '';
    var peerId = state.peerId || (m.from === me ? (m.to || '') : m.from);
    var body = {
      action: action,
      peerId: peerId,
      message: {
        id: m.ID || '',
        from: m.from || '',
        to: m.to || peerId || '',
        time: m.time,
        sequence: m.sequence,
        random: m.random,
        type: m.type || '',
        text: msgText(m)
      }
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
    }
    return chatApi('/api/svip/message', { method: 'POST', body: body });
  }

  function applyLocalEditedText(m, text) {
    if (!m) return;
    m.payload = Object.assign({}, m.payload || {}, { text: text });
    if (Array.isArray(m._elements) && m._elements.length) {
      m._elements = m._elements.map(function (el) {
        if (!el || el.type !== 'TIMTextElem') return el;
        if (el.content && typeof el.content === 'object') {
          return Object.assign({}, el, { content: Object.assign({}, el.content, { text: text }) });
        }
        return Object.assign({}, el, { content: text });
      });
    }
    m.version = (Number(m.version) || 0) + 1;
    m.isModified = true;
  }

  /* ---------- 登录 ---------- */
  function doInviteLogin() {
    var code = String(loginCode.value || '')
      .replace(/\s+/g, '')
      .replace(/[\u2010-\u2015\u2212\uFF0D\uFE63]/g, '-')
      .trim().toUpperCase();
    if (!code) { showLoginMsg('请输入邀请码', true); loginCode.focus(); return; }
    if (!/^[A-Z0-9-]{6,20}$/.test(code)) { showLoginMsg('邀请码格式不正确', true); return; }
    if (!loginAgree.checked) { showLoginMsg('请先勾选同意用户协议与免责声明', true); return; }
    loginBtn.disabled = true;
    showLoginMsg('正在登录…', false);
    rawApi('/api/auth/invite-login', 'POST', { inviteCode: code, deviceId: getDeviceId() }, '')
      .then(function (res) {
        var json = (res && res.json) || {};
        if (!res || !res.ok || !json.ok) throw new Error(json.message || (res && res.error) || '邀请码无效或登录失败');
        if (!json.token || !json.userId) throw new Error('登录服务返回数据不完整');
        state.auth = {
          token: json.token,
          user: {
            id: json.userId,
            nickname: json.nickname || json.userId,
            userSig: json.userSig || '',
            sdkAppID: json.sdkAppID || 0,
            chatGroupId: json.chatGroupId || 'miao_friends',
            visibleId: String(json.visibleId || '').trim().toUpperCase(),
            visibleIdEditedAt: Number(json.visibleIdEditedAt) || 0,
            profiles: json.profiles || {},
            loginAt: Date.now(),
          },
        };
        saveAuth();
        saveAuthHistory(state.auth);
        showLoginMsg('', false);
        return connectChat();
      })
      .catch(function (e) {
        showLoginView();
        showLoginMsg((e && e.message) || '登录失败，请稍后重试', true);
      })
      .then(function () { loginBtn.disabled = false; });
  }

  /* ---------- 连接消息服务 ---------- */
  function connectChat() {
    if (!state.auth || state.connecting) return Promise.resolve();
    if (!window.TencentCloudChat) {
      showLoginView();
      showLoginMsg('聊天组件加载失败，请重启软件', true);
      return Promise.resolve();
    }
    state.connecting = true;
    showLoadingView('正在连接消息服务…');
    var user = state.auth.user;
    if (!user.userSig) {
      state.connecting = false;
      showLoginView();
      showLoginMsg('账号缺少消息凭证，请重新用邀请码登录', true);
      return Promise.resolve();
    }
    var sdkAppID = Number(user.sdkAppID) || FALLBACK_SDK_APP_ID;
    try {
      if (!state.sdk || state.sdkAppId !== sdkAppID) {
        state.sdk = TencentCloudChat.create({ SDKAppID: sdkAppID });
        state.sdk.setLogLevel(1);
        if (window.TIMUploadPlugin && typeof state.sdk.registerPlugin === 'function') {
          state.sdk.registerPlugin({ 'tim-upload-plugin': window.TIMUploadPlugin });
        }
        bindSdkEvents(state.sdk);
        state.sdkAppId = sdkAppID;
      }
    } catch (e) {
      state.connecting = false;
      showLoginView();
      showLoginMsg('消息组件初始化失败：' + ((e && e.message) || ''), true);
      return Promise.resolve();
    }
    return state.sdk.login({ userID: user.id, userSig: user.userSig })
      .then(function () {
        state.connected = true;
        state.connecting = false;
        state.statusSubscribed = false;
        claimDailyLogin();
        startPresenceLoop();
        if (meName) meName.textContent = user.nickname || user.visibleId || '我';
        if (meAvatar) meAvatar.textContent = (user.nickname || user.visibleId || '我').trim().slice(0, 1).toUpperCase();
        /* 先用本地缓存的好友头像/昵称渲染，网络回来后再更新 */
        var hadCache = loadMembersCache();
        applyAccountCard();
        if (hadCache) applySelfAvatar();
        showLoginMsg('', false);
        /* 启动动画至少展示 700ms，避免一闪而过 */
        var wait = Math.max(0, 700 - (Date.now() - state.loadingShownAt));
        setTimeout(function () {
          if (!state.connected) return;
          if (hadCache) renderList();
          showAppView();
        }, wait);
        return refreshMembers().catch(function () {}).then(function () {
          refreshUserStatuses();
          return refreshConversations().catch(function () {});
        });
      })
      .catch(function (e) {
        state.connected = false;
        state.connecting = false;
        showLoginView();
        showLoginMsg('连接消息服务失败：' + ((e && (e.message || e.msg)) || '请检查网络后重试'), true);
      });
  }

  function bindSdkEvents(sdk) {
    if (state.bound) return;
    state.bound = true;
    var EV = TencentCloudChat.EVENT;
    sdk.on(EV.MESSAGE_RECEIVED, function (event) {
      var list = (event && event.data) || [];
      var changed = false;
      var dinged = false;
      list.forEach(function (m) {
        if (!m || m.conversationType !== 'C2C') return;
        var peer = m.from === state.auth.user.id ? m.to : m.from;
        if (peer === state.auth.user.id || isBlockedFriend(peer)) return;
        if (!dinged && m.from !== state.auth.user.id) {
          dinged = true;
          try { if (window.__miaoPlayMsgSound) window.__miaoPlayMsgSound(); } catch (e) {}
        }
        // 戳一戳/回戳/挑衅特效全局生效：即使当前不在聊天页，只要窗口在前台就显示。
        if (m.from !== state.auth.user.id && !m.isRevoked) {
          var effectId = m.ID || ('no-id:' + peer + ':' + (Number(m.time) || 0) + ':' + (m.type || ''));
          if (!pokeIncomingEffectSeen[effectId]) {
            pokeIncomingEffectSeen[effectId] = 1;
            if (isPokeMessage(m)) {
              triggerPokeEffect(m);
              handleIncomingPoke(peer);
            } else if (isCounterMessage(m)) {
              handleIncomingCounter(peer);
            } else if (m.type === 'TIMTextElem' && m.payload && m.payload.text) {
              var incomingTauntText = String(m.payload.text);
              if (window.PokeBattle && typeof window.PokeBattle.showRemoteTaunt === 'function') {
                window.PokeBattle.showRemoteTaunt(incomingTauntText);
              }
            }
          }
        }
        if (state.peerId && peer === state.peerId) {
          var exists = state.messages.some(function (x) { return x.ID === m.ID; });
          if (!exists) state.messages.push(m);
          changed = true;
          markRead(peer);
          sendReadReceipts(peer);
          reportC2cRead(peer);
          fetchDeletedMessages(peer);
        }
      });
      if (changed) renderMessages(true);
      scheduleRefreshConversations();
    });
    if (EV.USER_STATUS_UPDATED) {
      sdk.on(EV.USER_STATUS_UPDATED, function (event) {
        var list = (event && event.data) || [];
        if (!Array.isArray(list)) return;
        list.forEach(function (item) {
          if (!item || !item.userID) return;
          state.userStatuses[item.userID] = { statusType: item.statusType, customStatus: item.customStatus || '' };
        });
        renderList();
      });
    }
    sdk.on(EV.CONVERSATION_LIST_UPDATED, function (event) {
      if (event && Array.isArray(event.data)) {
        state.conversations = event.data;
        renderList();
        updateBadge();
      } else {
        scheduleRefreshConversations();
      }
    });
    sdk.on(EV.SDK_NOT_READY, function () {
      state.connected = false;
      scheduleRefreshConversations();
    });
    if (EV.MESSAGE_REVOKED) {
      sdk.on(EV.MESSAGE_REVOKED, function (event) {
        var data = event && event.data;
        var list = Array.isArray(data) ? data : ((data && (data.messageList || data.messages)) || (data && data.message ? [data.message] : []));
        var changed = false;
        (list || []).forEach(function (item) {
          if (!item) return;
          var id = item.ID || item.messageID || item.id;
          if (!id) return;
          state.messages.forEach(function (m) {
            if (m && m.ID === id && !m.isRevoked) { m.isRevoked = true; changed = true; }
          });
        });
        if (changed) renderMessages();
        scheduleRefreshConversations();
      });
    }
    /* 对方已读回执：收到别人对“我发出的消息”的已读通知 */
    if (EV.MESSAGE_READ_RECEIPT_RECEIVED) {
      sdk.on(EV.MESSAGE_READ_RECEIPT_RECEIVED, function (event) {
        var list = (event && event.data) || [];
        if (!Array.isArray(list)) list = list.messageList || [];
        var me = state.auth ? state.auth.user.id : '';
        var changed = false;
        list.forEach(function (r) {
          if (!r || !r.messageID) return;
          if (r.userID && r.userID === me) return;
          if (!(r.isPeerRead === true || Number(r.timestamp) > 0)) return;
          state.messages.forEach(function (m) {
            if (m.ID === r.messageID && !msgReadByPeer(m)) {
              markMsgRead(m, r.timestamp);
              changed = true;
            }
          });
        });
        if (changed) renderMessages();
      });
    }
    if (EV.MESSAGE_READ_BY_PEER) {
      sdk.on(EV.MESSAGE_READ_BY_PEER, function (event) {
        var data = event && event.data;
        var list = Array.isArray(data) ? data : ((data && (data.messageList || data.messages)) || []);
        var changed = false;
        list.forEach(function (m) {
          if (!m || !m.ID) return;
          state.messages.forEach(function (x) {
            if (x.ID === m.ID && !msgReadByPeer(x) && msgReadByPeer(m)) {
              markMsgRead(x, m.readReceiptInfo && m.readReceiptInfo.timestamp);
              changed = true;
            }
          });
        });
        if (changed) renderMessages();
      });
    }
  }

  function scheduleRefreshConversations() {
    if (state.convRefreshTimer) clearTimeout(state.convRefreshTimer);
    state.convRefreshTimer = setTimeout(function () {
      state.convRefreshTimer = null;
      refreshConversations().catch(function () {});
    }, 400);
  }

  function refreshMembers() {
    if (!state.auth) return Promise.resolve({});
    return chatApi('/api/chat/members').then(function (json) {
      var members = Array.isArray(json.chatMembers) ? json.chatMembers : [];
      state.members = members
        .filter(function (m) { return m && m.userId; })
        .map(function (m) {
          return { userId: String(m.userId), nickname: m.nickname || String(m.userId), avatar: m.avatar || '' };
        });
      state.profiles = json.profiles || {};
      state.friendSettings = json.friendSettings || {};
      if (state.members.length) {
        state.membersRetry = 0;
        if (state.membersTimer) { clearTimeout(state.membersTimer); state.membersTimer = null; }
      } else {
        scheduleMembersRetry();
      }
      /* 自己的头像（资料里有就用） */
      applySelfAvatar();
      if (state.auth && state.auth.user) {
        var selfP = state.profiles[state.auth.user.id];
        if (selfP) {
          if (selfP.nickname) state.auth.user.nickname = selfP.nickname;
          if (selfP.avatar) state.auth.user.avatar = selfP.avatar;
          if (selfP.visibleId) {
            state.auth.user.visibleId = String(selfP.visibleId).trim().toUpperCase();
            if (typeof selfP.visibleIdEditedAt === 'number') state.auth.user.visibleIdEditedAt = selfP.visibleIdEditedAt;
          }
        }
        saveAuth();
        saveAuthHistory(state.auth);
      }
      saveMembersCache();
      renderList();
      refreshUserStatuses();
      prefetchAllDeletions();
      if (state.peerId) {
        if (state.peerId) renderThreadHead(state.peerId);
        if (state.messages.length) renderMessages();
      }
      return json;
    }).catch(function (e) {
      scheduleMembersRetry();
      throw e;
    });
  }

  /* 成员资料第一次加载失败（网络慢/超时）时自动重试，避免头像昵称一直空白 */
  function scheduleMembersRetry() {
    if (!state.auth || !state.connected) return;
    if (state.membersTimer || state.membersRetry >= 8) return;
    var delay = Math.min(2500 * Math.pow(1.7, state.membersRetry), 20000);
    state.membersRetry += 1;
    state.membersTimer = setTimeout(function () {
      state.membersTimer = null;
      if (!state.auth || !state.connected || state.members.length) return;
      refreshMembers().catch(function () {});
    }, delay);
  }

  function refreshConversations() {
    if (!state.sdk || !state.connected) return Promise.resolve();
    return state.sdk.getConversationList().then(function (res) {
      var list = (res && res.data && res.data.conversationList) || [];
      state.conversations = list;
      renderList();
      updateBadge();
      prefetchAllDeletions();
    });
  }

  /* ---------- 会话列表渲染 ---------- */
  function conversationMap() {
    var map = {};
    (state.conversations || []).forEach(function (c) {
      if (c && c.conversationID) map[c.conversationID] = c;
    });
    return map;
  }

  /* 会话对象在网页版 SDK 里用 type 字段（'C2C'/'GROUP'），最后一条消息用 lastMessage.lastTime */
  function convType(c) { return (c && (c.type || c.conversationType)) || ''; }
  function convLastTime(c) {
    var l = c && c.lastMessage;
    return (l && Number(l.lastTime || l.time)) || 0;
  }

  function updateBadge() {
    var total = 0;
    (state.conversations || []).forEach(function (c) {
      if (!c || convType(c) !== 'C2C') return;
      var peer = String(c.conversationID || '').replace(/^C2C/, '');
      if (!peer || peer === (state.auth && state.auth.user.id) || isDeletedFriend(peer) || isBlockedFriend(peer)) return;
      total += Number(c.unreadCount) || 0;
    });
    if (badgeEl) {
      badgeEl.textContent = total > 99 ? '99+' : String(total);
      badgeEl.classList.toggle('show', total > 0);
    }
  }

  /* 左栏：消息（好友+最近会话合并） 或 好友页（全部好友 + 好友管理） */
  function renderList() {
    if (!listEl) return;
    if (state.listTab === 'friends') { renderFriends(); return; }
    var me = state.auth ? state.auth.user.id : '';
    var convMap = {};
    (state.conversations || []).forEach(function (c) {
      if (!c || convType(c) !== 'C2C') return;
      var peer = String(c.conversationID || '').replace(/^C2C/, '');
      if (!peer || peer === me) return;
      if (isDeletedFriend(peer) || isBlockedFriend(peer)) return;
      convMap[peer] = c;
    });
    var ids = [];
    var seen = {};
    (state.members || []).forEach(function (m) {
      if (!m || !m.userId || m.userId === me) return;
      if (isDeletedFriend(m.userId) || isBlockedFriend(m.userId)) return;
      if (seen[m.userId]) return;
      seen[m.userId] = true;
      ids.push(m.userId);
    });
    Object.keys(convMap).forEach(function (peer) {
      if (seen[peer]) return;
      /* 只展示自己的好友；成员列表加载失败（为空）时才用会话兜底 */
      if (state.members.length && !state.members.some(function (m) { return m && m.userId === peer; })) return;
      seen[peer] = true;
      ids.push(peer);
    });
    if (!ids.length) {
      listEl.innerHTML = '<div class="chat-list-empty">还没有好友<br>把邀请码发给朋友，用邀请码登录后自动成为好友</div>';
      return;
    }
    ids.sort(function (a, b) {
      var ta = convMap[a] ? convLastTime(convMap[a]) : 0;
      var tb = convMap[b] ? convLastTime(convMap[b]) : 0;
      if (ta !== tb) return tb - ta;
      return String(displayName(a)).localeCompare(String(displayName(b)), 'zh');
    });
    listEl.innerHTML = ids.map(function (peer) {
      var name = displayName(peer);
      var c = convMap[peer];
      var last = (c && c.lastMessage) || null;
      var preview = last ? msgPreview(last) : '点击发消息';
      var unread = c ? (Number(c.unreadCount) || 0) : 0;
      var timeText = c && convLastTime(c) ? formatListTime(convLastTime(c)) : '';
      var active = state.peerId === peer ? ' active' : '';
      var pinfo = friendPresenceInfo(peer);
      return '<div class="chat-row' + active + '" data-peer="' + esc(peer) + '">' +
        avatarHtml(peer, name, 'chat-avatar') +
        '<div class="chat-row-main">' +
          '<div class="chat-row-top"><span class="chat-row-name-wrap"><span class="chat-row-name" title="' + esc(name) + '">' + esc(name) + '</span>' + nameBadgesHtml(peer, true) + '</span>' +
          '<span class="chat-row-time">' + esc(timeText) + '</span></div>' +
          '<div class="chat-row-bottom"><span class="chat-row-presence ' + esc(pinfo.type) + '">' + esc(friendPresenceLine(pinfo)) + '</span>' +
          '<span class="chat-row-preview">' + esc(preview) + '</span>' +
          (unread > 0 ? '<span class="chat-unread">' + (unread > 99 ? '99+' : unread) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderConversations() {
    var me = state.auth ? state.auth.user.id : '';
    var convs = (state.conversations || []).filter(function (c) {
      if (!c || convType(c) !== 'C2C') return false;
      var peer = String(c.conversationID || '').replace(/^C2C/, '');
      if (!peer || peer === me) return false;
      if (isDeletedFriend(peer) || isBlockedFriend(peer)) return false;
      return true;
    });
    convs.sort(function (a, b) { return convLastTime(b) - convLastTime(a); });
    if (!convs.length) {
      listEl.innerHTML = '<div class="chat-list-empty">还没有聊天记录<br>去「好友」里挑一位开始聊天吧</div>';
      return;
    }
    listEl.innerHTML = convs.map(function (c) {
      var peer = String(c.conversationID || '').replace(/^C2C/, '');
      var name = displayName(peer);
      var last = c.lastMessage || {};
      var preview = msgPreview(last);
      var unread = Number(c.unreadCount) || 0;
      var active = state.peerId === peer ? ' active' : '';
      return '<div class="chat-row' + active + '" data-peer="' + esc(peer) + '">' +
        avatarHtml(peer, name, 'chat-avatar') +
        '<div class="chat-row-main">' +
          '<div class="chat-row-top"><span class="chat-row-name-wrap"><span class="chat-row-name" title="' + esc(name) + '">' + esc(name) + '</span>' + nameBadgesHtml(peer, true) + '</span>' +
          '<span class="chat-row-time">' + esc(formatListTime(convLastTime(c))) + '</span></div>' +
          '<div class="chat-row-bottom"><span class="chat-row-preview">' + esc(preview) + '</span>' +
          (unread > 0 ? '<span class="chat-unread">' + (unread > 99 ? '99+' : unread) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderFriends() {
    var me = state.auth ? state.auth.user.id : '';
    var friends = (state.members || []).filter(function (m) {
      return m.userId && m.userId !== me && !isDeletedFriend(m.userId);
    });
    var deleted = (state.members || []).filter(function (m) {
      return m.userId && m.userId !== me && isDeletedFriend(m.userId);
    });
    friends.sort(function (a, b) {
      return String(displayName(a.userId)).localeCompare(String(displayName(b.userId)), 'zh');
    });
    var html = '';
    html += '<div class="friend-code-bar">' +
      '<span>我的好友码</span>' +
      (state.friendCode
        ? '<b>' + esc(state.friendCode) + '</b><button type="button" class="friend-code-copy" data-code="' + esc(state.friendCode) + '">复制</button>'
        : '<button type="button" class="friend-code-get">获取好友码</button>') +
    '</div>';
    if (!friends.length && !deleted.length) {
      html += '<div class="chat-list-empty">还没有好友<br>把你的好友码发给朋友，让 TA 在登录页填写即可成为好友</div>';
      listEl.innerHTML = html;
      return;
    }
    html += friends.map(function (m) {
      var peer = m.userId;
      var name = displayName(peer);
      var active = state.peerId === peer ? ' active' : '';
      var blocked = isBlockedFriend(peer);
      var pinfo = friendPresenceInfo(peer);
      return '<div class="chat-row' + active + '" data-peer="' + esc(peer) + '">' +
        avatarHtml(peer, name, 'chat-avatar') +
        '<div class="chat-row-main"><div class="chat-row-top"><span class="chat-row-name-wrap"><span class="chat-row-name" title="' + esc(name) + '">' + esc(name) + '</span>' + nameBadgesHtml(peer, true) + '</span>' +
        (blocked ? '<span class="chat-row-tag">黑名单</span>' : '') + '</div>' +
        '<div class="chat-row-bottom"><span class="chat-row-presence ' + esc(pinfo.type) + '">' + esc(friendPresenceLine(pinfo)) + '</span>' +
        '<span class="chat-row-preview">点击发消息</span></div></div>' +
        '<button type="button" class="chat-row-more" data-manage="' + esc(peer) + '" title="好友管理">⋯</button>' +
      '</div>';
    }).join('');
    if (deleted.length) {
      html += '<div class="friend-section-title">已删除的好友</div>';
      html += deleted.map(function (m) {
        var peer = m.userId;
        var name = displayName(peer);
        return '<div class="chat-row deleted" data-peer="' + esc(peer) + '">' +
          avatarHtml(peer, name, 'chat-avatar') +
          '<div class="chat-row-main"><div class="chat-row-top"><span class="chat-row-name-wrap"><span class="chat-row-name" title="' + esc(name) + '">' + esc(name) + '</span>' + nameBadgesHtml(peer, true) + '</span></div>' +
          '<div class="chat-row-bottom"><span class="chat-row-preview">已删除</span></div></div>' +
          '<button type="button" class="chat-row-restore" data-restore="' + esc(peer) + '">恢复</button>' +
        '</div>';
      }).join('');
    }
    listEl.innerHTML = html;
  }

  /* ---------- 好友管理 ---------- */
  function saveFriendSetting(friendId, payload) {
    return chatApi('/api/chat/friend-setting', {
      method: 'POST',
      body: Object.assign({ friendId: friendId }, payload || {})
    }).then(function (json) {
      if (json && json.friendId && json.settings) {
        state.friendSettings[json.friendId] = json.settings;
      }
      saveMembersCache();
      renderList();
      if (state.peerId === friendId) {
        if (friendId) renderThreadHead(friendId);
        if (state.messages.length) renderMessages();
      }
      return json;
    });
  }

  function renderFriendManage() {
    var peer = state.managePeer;
    if (!peer) return;
    var s = (state.friendSettings && state.friendSettings[peer]) || {};
    var name = displayName(peer);
    var avatarEl = $id('fmAvatar');
    if (avatarEl) {
      var avatar = getAvatar(peer);
      var initial = esc((name || peer || '?').trim().slice(0, 1).toUpperCase());
      if (avatar) {
        avatarEl.innerHTML = '<img src="' + esc(avatar) + '" alt="" onerror="this.style.display=\'none\';this.parentNode.textContent=\'' + initial + '\'">';
      } else {
        avatarEl.textContent = initial;
      }
    }
    var nameEl = $id('fmName'); if (nameEl) { nameEl.innerHTML = esc(name) + nameBadgesHtml(peer); nameEl.title = name; }
    var idEl = $id('fmId'); if (idEl) idEl.textContent = '可见 ID：' + (visibleIdOf(peer) || '同步中…');
    var remarkEl = $id('fmRemark'); if (remarkEl) remarkEl.value = s.remark || '';
    var hp = $id('fmHidePhotos'); if (hp) hp.checked = !!s.hidePhotos;
    var hb = $id('fmHideBio'); if (hb) hb.checked = !!s.hideBio;
    var hl = $id('fmHideLevel'); if (hl) hl.checked = !!s.hideLevel;
    var mu = $id('fmMuted'); if (mu) mu.checked = !!s.muted;
    var bl = $id('fmBlocked'); if (bl) bl.checked = !!s.blocked;
  }

  function openFriendManage(peer) {
    if (!peer) return;
    state.managePeer = peer;
    renderFriendManage();
    var mask = $id('friendManageMask');
    if (mask) mask.classList.add('show');
  }

  function closeFriendManage() {
    state.managePeer = '';
    var mask = $id('friendManageMask');
    if (mask) mask.classList.remove('show');
  }

  function loadFriendCode() {
    chatApi('/api/friends/invite', { method: 'POST', body: {} }).then(function (json) {
      if (json && json.code) {
        state.friendCode = String(json.code);
        renderList();
        showToast('好友码已生成');
      }
    }).catch(function (e) {
      showToast((e && e.message) || '获取好友码失败');
    });
  }

  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast('好友码已复制'); }).catch(function () { showToast('复制失败，请手动复制'); });
    } else {
      showToast('复制失败，请手动复制');
    }
  }

  /* ---------- 单聊 ---------- */
  function msgReadByPeer(m) {
    if (!m) return false;
    /* 新后端已读水位（毫秒）：对方读到的最后一条消息时间 >= 我这条消息的时间 => 已读 */
    if (state.c2cReadAt && Number(m.time) * 1000 <= state.c2cReadAt) return true;
    if (m.isPeerRead === true) return true;
    var info = m.readReceiptInfo;
    return !!(info && (info.isPeerRead === true || Number(info.timestamp) > 0));
  }

  /* 上报“我读到了对方哪条消息”（毫秒时间戳，用消息自带时间） */
  function reportC2cRead(peerId) {
    if (!peerId || !state.auth || !state.auth.token || !state.auth.user) return;
    var me = state.auth.user.id;
    var latest = 0;
    state.messages.forEach(function (m) {
      if (!m || !m.from || m.from === me) return;
      var t = Number(m.time) || 0;
      if (t > latest) latest = t;
    });
    if (!latest) return;
    var readAt = latest * 1000;
    if (readAt <= state.lastReportedC2cReadAt) return;
    state.lastReportedC2cReadAt = readAt;
    chatApi('/api/chat/c2c-read', { method: 'POST', body: { peerId: peerId, readAt: readAt } })
      .catch(function () { state.lastReportedC2cReadAt = 0; });
  }

  /* 拉取对方读到了我的哪个时间点 */
  function fetchC2cReceipts(peerId) {
    if (!peerId || !state.auth || !state.auth.token) return Promise.resolve();
    return chatApi('/api/chat/c2c-receipts').then(function (json) {
      if (state.peerId !== peerId) return;
      var reads = (json && json.reads) || {};
      var v = Number(reads[peerId]) || 0;
      if (v !== state.c2cReadAt) {
        state.c2cReadAt = v;
        renderMessages();
      }
    }).catch(function () {});
  }

  function markMsgRead(m, ts) {
    if (!m) return;
    m.isPeerRead = true;
    m.readReceiptInfo = m.readReceiptInfo || {};
    m.readReceiptInfo.isPeerRead = true;
    if (!m.readReceiptInfo.timestamp && ts) m.readReceiptInfo.timestamp = ts;
  }

  function markRead(peerId) {
    if (!state.sdk || !peerId) return;
    try {
      state.sdk.setMessageRead({ conversationID: 'C2C' + peerId }).catch(function () {});
    } catch (e) {}
  }

  /* 告诉对方“我看过了”（腾讯 IM 单聊已读回执，接口不支持时静默忽略） */
  function sendReadReceipts(peerId) {
    if (!state.sdk || !state.connected || !peerId || !state.auth) return;
    try {
      if (typeof state.sdk.sendMessageReadReceipt !== 'function') return;
      var me = state.auth.user.id;
      var incoming = state.messages.filter(function (m) {
        return m && m.ID && m.from && m.from !== me && m.type === 'TIMTextElem';
      }).slice(-20);
      if (!incoming.length) return;
      var p = state.sdk.sendMessageReadReceipt(incoming);
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  /* 定时：上报已读 + 拉取对方已读水位（新后端），腾讯回执只作兜底 */
  function refreshReadState() {
    if (!state.peerId) return;
    reportC2cRead(state.peerId);
    fetchC2cReceipts(state.peerId);
    if (!state.sdk || !state.connected) return;
    var peerId = state.peerId;
    state.sdk.getMessageList({ conversationID: 'C2C' + peerId })
      .then(function (res) {
        if (state.peerId !== peerId) return;
        var list = (res && res.data && res.data.messageList) || [];
        var map = {};
        list.forEach(function (m) { if (m && m.ID) map[m.ID] = m; });
        var changed = false;
        state.messages.forEach(function (m) {
          if (msgReadByPeer(m)) return;
          var n = map[m.ID];
          if (n && msgReadByPeer(n)) {
            markMsgRead(m, n.readReceiptInfo && n.readReceiptInfo.timestamp);
            changed = true;
          }
        });
        if (changed) renderMessages();
      })
      .catch(function () {});
    fetchDeletedMessages(peerId);
  }

  function startReadPoll() {
    stopReadPoll();
    state.readTimer = setInterval(refreshReadState, 3000);
  }

  function stopReadPoll() {
    if (state.readTimer) {
      clearInterval(state.readTimer);
      state.readTimer = null;
    }
  }

  function openThread(peerId) {
    if (!peerId || !state.sdk) return;
    /* 已经停在这个对话里再点一次，不重新拉取、不清空当前消息和输入草稿 */
    if (peerId === state.peerId && state.threadOpenPeer === peerId && threadEl.classList.contains('has-thread')) return;
    resetPokeBattle();
    state.peerId = peerId;
    state.threadOpenPeer = peerId;
    state.messages = [];
    state.quoteMsg = null;
    state.editingMsgId = '';
    state.preEditDraft = '';
    state.multiMode = false;
    state.selectedMsgIds = {};
    state.deletingMsgIds = {};
    state.c2cReadAt = 0;
    state.lastReportedC2cReadAt = 0;
    hideMsgMenu();
    renderThreadHead(peerId);
    if (threadHead) threadHead.style.display = 'flex';
    composerEl.style.display = 'flex';
    if (multiBarEl) multiBarEl.style.display = 'none';
    renderComposerContext();
    threadEl.classList.add('has-thread');
    renderList();
    messagesEl.innerHTML = '<div class="chat-empty-tip">加载聊天记录中…</div>';
    state.sdk.getMessageList({ conversationID: 'C2C' + peerId })
      .then(function (res) {
        if (state.peerId !== peerId) return;
        ensureDeletionCacheLoaded();
        var rawList = (res && res.data && res.data.messageList) || [];
        var cachedDeletions = (state.deletionCache && state.deletionCache[peerId]) || [];
        var filtered = filterMessagesByDeletions(rawList, cachedDeletions);
        if (filtered.removed.length) {
          try {
            if (state.sdk && state.connected) state.sdk.deleteMessage(filtered.removed).catch(function () {});
          } catch (e) {}
        }
        var list = filtered.list.slice().sort(function (a, b) { return (a.time || 0) - (b.time || 0); });
        state.messages = list;
        renderMessages(true);
        markRead(peerId);
        sendReadReceipts(peerId);
        reportC2cRead(peerId);
        fetchC2cReceipts(peerId);
        startReadPoll();
        scheduleRefreshConversations();
        /* 缓存先过滤保证秒开不闪回；再后台拉一次最新删除记录补漏。 */
        fetchDeletedMessages(peerId);
      })
      .catch(function (e) {
        if (state.peerId !== peerId) return;
        state.threadOpenPeer = '';
        messagesEl.innerHTML = '<div class="chat-empty-tip">加载聊天记录失败：' + esc((e && e.message) || '请检查网络') + '</div>';
      });
    setTimeout(function () { try { inputEl.focus(); } catch (e) {} }, 60);
  }

  function closeThread() {
    resetPokeBattle();
    stopReadPoll();
    state.peerId = '';
    state.threadOpenPeer = '';
    state.messages = [];
    state.quoteMsg = null;
    state.editingMsgId = '';
    state.preEditDraft = '';
    state.multiMode = false;
    state.selectedMsgIds = {};
    state.deletingMsgIds = {};
    hideMsgMenu();
    if (multiBarEl) multiBarEl.style.display = 'none';
    renderComposerContext();
    threadEl.classList.remove('has-thread');
    if (threadHead) threadHead.style.display = 'none';
    composerEl.style.display = 'none';
    messagesEl.innerHTML = '<div class="chat-empty-tip">在左侧选择一位好友开始聊天</div>';
    renderList();
  }

  function renderMessages(forceScroll) {
    if (!state.messages.length) {
      messagesEl.innerHTML = '<div class="chat-empty-tip">还没有消息，说点什么吧</div>';
      return;
    }
    var stick = !!forceScroll || (messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80);
    var me = state.auth ? state.auth.user.id : '';
    var lastTime = 0;
    var parts = [];
    state.messages.forEach(function (m) {
      var outgoing = m.from === me;
      var time = Number(m.time) || 0;
      if (time - lastTime > 300) {
        parts.push('<button type="button" class="chat-time-sep chat-time-toggle" data-time-toggle="1" title="点击切换时间显示">' + esc(formatChatTime(time)) + '</button>');
        lastTime = time;
      }
      var pokeMsg = isPokeMessage(m) && !m.isRevoked;
      var counterMsg = isCounterMessage(m) && !m.isRevoked;
      var rawText = (m.type === 'TIMTextElem' && m.payload && m.payload.text) ? String(m.payload.text) : '';
      var textSticker = m.type === 'TIMTextElem' ? parseStickerCode(rawText) : null;
      var isText = m.type === 'TIMTextElem' && !textSticker;
      var revoked = !!m.isRevoked;
      var deleting = !!(m.ID && state.deletingMsgIds && state.deletingMsgIds[m.ID]);
      var body;
      if (revoked) {
        body = '<div class="chat-bubble chat-bubble-other chat-bubble-revoked">消息已撤回</div>';
      } else if (pokeMsg) {
        body = '<div class="chat-bubble">👉 ' + (outgoing ? '戳了戳对方' : '戳了戳你') + '</div>';
      } else if (counterMsg) {
        body = '<div class="chat-bubble">↩ ' + (outgoing ? '回戳了对方 · 触发反噬' : '回戳了你 · 反噬生效，12+ 暴雨继续') + '</div>';
      } else if (textSticker) {
        var tsItem = findStickerItem(textSticker.cat, textSticker.id);
        if (tsItem && tsItem.data) {
          var tsCls = (textSticker.cat === 'tencent' && tsItem.anim === false) ? ' code-anim-' + tencentMotion(textSticker.id) : '';
          body = '<img class="chat-sticker-img' + tsCls + '" src="' + esc(tsItem.data) + '" alt="[表情]" draggable="false">';
        } else {
          body = '<div class="chat-bubble chat-bubble-other">[表情]</div>';
        }
      } else if (isText) {
        body = '<div class="chat-bubble">' + esc(rawText) + '</div>';
      } else if (m.type === 'TIMImageElem') {
        var imgSrc = messageImageSrc(m);
        if (imgSrc) {
          var stickerId = messageStickerId(m);
          var legacyItem = findStickerById(stickerId);
          var codeCls = (/^tencent:/i.test(stickerId) && legacyItem && legacyItem.anim === false) ? ' code-anim-' + tencentMotion(stickerId) : '';
          body = '<img class="chat-sticker-img' + codeCls + '" src="' + esc(imgSrc) + '" alt="[图片]" draggable="false">';
        } else {
          body = '<div class="chat-bubble chat-bubble-other">' + esc(msgPreview(m)) + '</div>';
        }
      } else {
        body = '<div class="chat-bubble chat-bubble-other">' + esc(msgPreview(m)) + '</div>';
      }
      var msgCls = 'chat-msg ' + (outgoing ? 'out' : 'in');
      if (deleting) msgCls += ' deleting';
      if (state.multiMode) msgCls += ' selectable';
      if (m.ID && state.selectedMsgIds[m.ID]) msgCls += ' selected';
      var msgAttr = ' data-msg-id="' + esc(m.ID || '') + '"';
      if (outgoing) {
        var read = msgReadByPeer(m);
        var meta = deleting
          ? '<div class="chat-msg-meta chat-msg-meta-deleting">删除中…</div>'
          : '<div class="chat-msg-meta' + (read ? ' read' : '') + '">' + (read ? '已读' : '未读') + '</div>';
        parts.push('<div class="' + msgCls + '"' + msgAttr + '><div class="chat-msg-main">' + body + meta + '</div>' +
          avatarHtml(me, (state.auth.user.nickname || '我'), 'chat-msg-avatar') + '</div>');
      } else {
        var inMeta = deleting ? '<div class="chat-msg-meta chat-msg-meta-deleting">删除中…</div>' : '';
        parts.push('<div class="' + msgCls + '"' + msgAttr + '>' + avatarHtml(m.from, m.nick || displayName(m.from), 'chat-msg-avatar') +
          '<div class="chat-msg-main">' + body + inMeta + '</div></div>');
      }
    });
    messagesEl.innerHTML = parts.join('');
    if (stick) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function saveEditedMessage(text) {
    var msg = findMessageById(state.editingMsgId);
    if (!msg) { cancelComposerContext(); return; }
    if (!state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    if (state.sending) return;
    state.sending = true;
    sendBtn.disabled = true;
    var me = state.auth && state.auth.user ? state.auth.user.id : '';
    if (isSvipUser(me)) {
      svipMessageAction('edit', msg, { text: text }).then(function () {
        var current = findMessageById(msg.ID) || msg;
        applyLocalEditedText(current, text);
        state.editingMsgId = '';
        state.preEditDraft = '';
        if (inputEl) inputEl.value = '';
        renderComposerContext();
        renderMessages();
        showToast('消息已编辑');
      }).catch(function (e) {
        showToast('编辑失败：' + ((e && e.message) || '云端操作失败'));
      }).then(function () {
        state.sending = false;
        sendBtn.disabled = false;
        try { inputEl.focus(); } catch (e) {}
      });
      return;
    }
    var updated = Object.assign({}, msg);
    updated.payload = Object.assign({}, msg.payload || {}, { text: text });
    if (Array.isArray(updated._elements) && updated._elements.length) {
      updated._elements = updated._elements.map(function (el) {
        if (!el || el.type !== 'TIMTextElem') return el;
        if (el.content && typeof el.content === 'object') {
          return Object.assign({}, el, { content: Object.assign({}, el.content, { text: text }) });
        }
        return Object.assign({}, el, { content: text });
      });
    }
    state.sdk.modifyMessage(updated).then(function (res) {
      var returned = res && res.data && res.data.message;
      var current = findMessageById(msg.ID) || msg;
      current.payload = (returned && returned.payload) || updated.payload;
      if (returned) {
        if (returned._elements) current._elements = returned._elements;
        if (returned.version != null) current.version = returned.version;
        if (returned.isModified != null) current.isModified = returned.isModified;
      }
      if (!current._elements && updated._elements) current._elements = updated._elements;
      state.editingMsgId = '';
      state.preEditDraft = '';
      if (inputEl) inputEl.value = '';
      renderComposerContext();
      renderMessages();
      showToast('消息已编辑');
    }).catch(function (e) {
      var msgTextErr = (e && (e.message || e.msg)) || '';
      if (e && e.code === 20027) msgTextErr = '消息已被修改，请刷新后重试';
      showToast('编辑失败' + (msgTextErr ? '：' + msgTextErr : '，可能已超过可编辑时间'));
    }).then(function () {
      state.sending = false;
      sendBtn.disabled = false;
      try { inputEl.focus(); } catch (e) {}
    });
  }

  function sendCurrentMessage() {
    var text = String(inputEl.value || '').trim();
    if (!text || !state.peerId || state.sending) return;
    if (!state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    if (state.editingMsgId) { saveEditedMessage(text); return; }
    var outText = text;
    if (state.quoteMsg) {
      outText = '「引用 ' + state.quoteMsg.name + '：' + state.quoteMsg.text + '」\n' + text;
    }
    state.sending = true;
    sendBtn.disabled = true;
    var message;
    try {
      message = state.sdk.createTextMessage({
        to: state.peerId,
        conversationType: TencentCloudChat.TYPES.CONV_C2C,
        payload: { text: outText },
      });
    } catch (e) {
      state.sending = false;
      sendBtn.disabled = false;
      showToast('消息创建失败');
      return;
    }
    state.sdk.sendMessage(message)
      .then(function () {
        inputEl.value = '';
        state.quoteMsg = null;
        renderComposerContext();
        if (!state.messages.some(function (m) { return m.ID === message.ID; })) state.messages.push(message);
        renderMessages(true);
        scheduleRefreshConversations();
        awardPoints('text', 1);
      })
      .catch(function (e) {
        showToast('发送失败：' + ((e && (e.message || e.msg)) || '网络异常'));
      })
      .then(function () {
        state.sending = false;
        sendBtn.disabled = false;
        try { inputEl.focus(); } catch (e) {}
      });
  }

  function sendPlainText(text) {
    if (!state.peerId || !state.sdk || !state.connected) return;
    var message = state.sdk.createTextMessage({
      to: state.peerId,
      conversationType: TencentCloudChat.TYPES.CONV_C2C,
      payload: { text: text },
    });
    state.sdk.sendMessage(message)
      .then(function () {
        if (!state.messages.some(function (m) { return m.ID === message.ID; })) state.messages.push(message);
        renderMessages(true);
        scheduleRefreshConversations();
        awardPoints('text', 1);
      })
      .catch(function () { showToast('表情发送失败'); });
  }

  /* ---------- 表情面板 ---------- */
  var STICKER_CATS = [
    { key: 'wechat', label: '黄脸' },
    { key: 'qqsmall', label: 'QQ小黄脸' },
    { key: 'qqyellow', label: 'QQ黄脸' },
    { key: 'qqsuper', label: 'QQ超级表情' },
    { key: 'wechatclassic', label: '旧版黄脸' },
    { key: 'fluent3d', label: '3D' },
    { key: 'nailong', label: '奶龙' },
    { key: 'xiaoxiaomaoshao', label: '小小猫烧' },
    { key: 'taoyuan', label: '桃源猫猫' },
    { key: 'kaomoji', label: '颜文字' }
  ];
  var STICKER_PAGE_CATS = [
    ['wechat', 'qqsmall', 'qqyellow', 'qqsuper', 'wechatclassic', 'kaomoji'],
    ['fluent3d', 'nailong', 'xiaoxiaomaoshao', 'taoyuan'],
    []
  ];
  var STICKER_PAGES = [
    { key: 'emoji', label: '表情' },
    { key: 'emoji2', label: '表情2' },
    { key: 'emoji3', label: '表情3' }
  ];
  var stickerPage = 0;
  var stickerCategory = 'wechat';
  var stickerFileCache = {};
  var stickerStillCache = {};

  /* 腾讯黄脸改用 QQ 官方逐帧动画；只有极少数没有动画的兜底才使用代码动效。 */
  function tencentMotion(stickerId) {
    var m = /^T(\d+)$/i.exec(String(stickerId || '').replace(/^tencent:/i, ''));
    var n = m ? parseInt(m[1], 10) : 0;
    var pulse = [3, 29, 38, 39, 58, 63, 64];
    var shake = [9, 10, 16, 23, 28, 33, 34, 36, 41, 49, 52, 53, 66, 67, 73, 74];
    var nod = [2, 8, 12, 14, 15, 20, 21, 25, 30, 42, 43, 45, 46, 48, 50, 51, 56, 57, 59, 65, 68, 71];
    var wiggle = [1, 4, 5, 6, 11, 13, 18, 19, 22, 26, 31, 35, 44, 47, 55, 61, 62, 69, 70, 72, 75];
    if (pulse.indexOf(n) >= 0) return 'pulse';
    if (shake.indexOf(n) >= 0) return 'shake';
    if (nod.indexOf(n) >= 0) return 'nod';
    if (wiggle.indexOf(n) >= 0) return 'wiggle';
    return 'bounce';
  }

  function getStickerData() {
    return (window.MIAO_STICKER_DATA && typeof window.MIAO_STICKER_DATA === 'object') ? window.MIAO_STICKER_DATA : {};
  }

  function findStickerItem(cat, id) {
    var list = getStickerData()[cat] || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }

  function findStickerById(stickerId) {
    var raw = String(stickerId || '').trim();
    if (!raw) return null;
    var p = raw.lastIndexOf(':');
    var cat = p >= 0 ? raw.slice(0, p) : '';
    var id = p >= 0 ? raw.slice(p + 1) : raw;
    var data = getStickerData();
    if (cat && data[cat]) {
      var direct = findStickerItem(cat, id);
      if (direct) return direct;
    }
    var keys = Object.keys(data);
    for (var k = 0; k < keys.length; k++) {
      var found = findStickerItem(keys[k], id);
      if (found) return found;
    }
    return null;
  }

  function dataUrlToFile(dataUrl, filename) {
    var parts = String(dataUrl || '').split(',');
    var m = parts[0].match(/:(.*?);/);
    var mime = m ? m[1] : 'image/png';
    var bin = atob(parts[1] || '');
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], filename || 'sticker.png', { type: mime });
  }

  /* 内置表情发送改为文本编码：只发一个 [[miao:分类:ID]]，对方用本地内置素材渲染；
   不再上传图片、不依赖图片压缩，也不会出现上传失败。 */
  function sendStickerImage(item, cat) {
    if (!item || !item.id) return;
    if (!state.peerId || !state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    if (state.stickerSending) return;
    var stickerId = (cat || 'wechat') + ':' + String(item.id);
    var stickerCode = '[[miao:' + stickerId + ']]';
    var message;
    try {
      message = state.sdk.createTextMessage({
        to: state.peerId,
        conversationType: TencentCloudChat.TYPES.CONV_C2C,
        payload: { text: stickerCode }
      });
      message._miaoStickerId = stickerId;
    } catch (e) {
      console.error('[sticker] create error', e);
      showToast('表情发送失败：' + ((e && (e.message || e.msg)) || '创建消息失败'));
      return;
    }
    state.stickerSending = true;
    if (!state.messages.some(function (m) { return m.ID === message.ID; })) state.messages.push(message);
    renderMessages(true);
    state.sdk.sendMessage(message)
      .then(function () {
        renderMessages(false);
        scheduleRefreshConversations();
        awardPoints('media', 1);
      })
      .catch(function (e) {
        console.error('[sticker] send error', e);
        state.messages = state.messages.filter(function (m) { return m.ID !== message.ID; });
        renderMessages(false);
        var err = (e && (e.message || e.msg)) || (e && e.code) || '网络异常';
        showToast('表情发送失败：' + err);
      })
      .then(function () {
        state.stickerSending = false;
      });
  }

  /* 戳一戳：发送一条特殊文本编码，接收方和发送方都会抖动并播放手指戳屏动画，不限发送间隔。 */
  function sendPoke() {
    if (!state.peerId || !state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    var message;
    try {
      message = state.sdk.createTextMessage({
        to: state.peerId,
        conversationType: TencentCloudChat.TYPES.CONV_C2C,
        payload: { text: POKE_CODE }
      });
      message._miaoPoke = true;
    } catch (e) {
      console.error('[poke] create error', e);
      showToast('戳一戳发送失败：' + ((e && (e.message || e.msg)) || '创建消息失败'));
      return;
    }
    triggerPokeEffect(message, true);
    handleOutgoingPoke();
    if (!state.messages.some(function (m) { return m.ID === message.ID; })) state.messages.push(message);
    renderMessages(true);
    state.sdk.sendMessage(message)
      .then(function () {
        renderMessages(false);
        scheduleRefreshConversations();
      })
      .catch(function (e) {
        console.error('[poke] send error', e);
        state.messages = state.messages.filter(function (m) { return m.ID !== message.ID; });
        renderMessages(false);
        var err = (e && (e.message || e.msg)) || (e && e.code) || '网络异常';
        showToast('戳一戳发送失败：' + err);
      });
  }

  function sendCounterSignal() {
    var peer = pokeBattle.peerId || state.peerId;
    if (!peer || !state.sdk || !state.connected) {
      showToast('消息服务未连接，请稍后再试');
      return false;
    }
    var message;
    try {
      message = state.sdk.createTextMessage({
        to: peer,
        conversationType: TencentCloudChat.TYPES.CONV_C2C,
        payload: { text: COUNTER_CODE }
      });
      message._miaoCounter = true;
    } catch (e) {
      console.error('[counter] create error', e);
      showToast('回戳发送失败：' + ((e && (e.message || e.msg)) || '创建消息失败'));
      return false;
    }
    if (peer === state.peerId) {
      if (!state.messages.some(function (m) { return m.ID === message.ID; })) state.messages.push(message);
      renderMessages(true);
    }
    state.sdk.sendMessage(message)
      .then(function () {
        if (peer === state.peerId) renderMessages(false);
        scheduleRefreshConversations();
      })
      .catch(function (e) {
        console.error('[counter] send error', e);
        if (peer === state.peerId) {
          state.messages = state.messages.filter(function (m) { return m.ID !== message.ID; });
          renderMessages(false);
        }
        var err = (e && (e.message || e.msg)) || (e && e.code) || '网络异常';
        showToast('回戳发送失败：' + err);
      });
    return true;
  }

  function sendTauntMessage(text) {
    text = String(text == null ? '' : text).trim();
    if (!text) return;
    var peer = pokeBattle.peerId || state.peerId;
    if (!peer || !state.sdk || !state.connected) {
      showToast('消息服务未连接，请稍后再试');
      return;
    }
    var message;
    try {
      message = state.sdk.createTextMessage({
        to: peer,
        conversationType: TencentCloudChat.TYPES.CONV_C2C,
        payload: { text: text }
      });
    } catch (e) {
      showToast('挑衅发送失败');
      return;
    }
    state.sdk.sendMessage(message)
      .then(function () {
        if (peer === state.peerId) {
          if (!state.messages.some(function (m) { return m.ID === message.ID; })) state.messages.push(message);
          renderMessages(true);
        }
        scheduleRefreshConversations();
      })
      .catch(function () {
        showToast('挑衅发送失败');
      });
  }

  /* 电脑端用鼠标拖动/滚轮横滑分类栏，补上手机端的左右滑体验。 */
  function bindEmojiTabScroller(bar) {
    if (!bar) return;
    var drag = null;
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: bar.scrollLeft, moved: false };
    });
    bar.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
        if (Math.abs(dy) > Math.abs(dx) + 6) { drag = null; return; }
        drag.moved = true;
        bar.classList.add('dragging');
        try { bar.setPointerCapture(e.pointerId); } catch (_) {}
      }
      bar.scrollLeft = drag.left - dx;
      e.preventDefault();
    });
    function finish(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var moved = drag.moved;
      drag = null;
      bar.classList.remove('dragging');
      if (moved) {
        bar._miaoSuppressClick = true;
        setTimeout(function () { bar._miaoSuppressClick = false; }, 80);
      }
    }
    bar.addEventListener('pointerup', finish);
    bar.addEventListener('pointercancel', finish);
    bar.addEventListener('click', function (e) {
      if (bar._miaoSuppressClick) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    bar.addEventListener('wheel', function (e) {
      if (bar.scrollWidth <= bar.clientWidth + 1) return;
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      bar.scrollLeft += d;
      e.preventDefault();
    }, { passive: false });
  }

  function bindEmojiPageSwipe(bar) {
    if (!bar) return;
    var drag = null;
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    });
    bar.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dy) > Math.abs(dx) + 6) { drag = null; return; }
        drag.moved = true;
        bar.classList.add('dragging');
        try { bar.setPointerCapture(e.pointerId); } catch (_) {}
      }
      e.preventDefault();
    });
    function finish(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var moved = drag.moved;
      var dx = (e && typeof e.clientX === 'number') ? e.clientX - drag.x : 0;
      drag = null;
      bar.classList.remove('dragging');
      if (!moved) return;
      bar._miaoSuppressClick = true;
      setTimeout(function () { bar._miaoSuppressClick = false; }, 80);
      if (e && e.type === 'pointerup' && Math.abs(dx) >= 36) {
        var nextPage = stickerPage + (dx < 0 ? 1 : -1);
        if (nextPage >= 0 && nextPage < STICKER_PAGES.length && nextPage !== stickerPage) {
          stickerPage = nextPage;
          buildEmojiPanel();
        }
      }
    }
    bar.addEventListener('pointerup', finish);
    bar.addEventListener('pointercancel', finish);
    bar.addEventListener('click', function (e) {
      if (bar._miaoSuppressClick) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  function buildEmojiPanel() {
    var data = getStickerData();
    var isSpecialPage = stickerPage === 2;
    var cats = [];
    if (!isSpecialPage) {
      var pageKeys = STICKER_PAGE_CATS[stickerPage] || [];
      cats = STICKER_CATS.filter(function (c) { return pageKeys.indexOf(c.key) >= 0; });
      if (!cats.some(function (c) { return c.key === stickerCategory; })) {
        stickerCategory = cats.length ? cats[0].key : 'wechat';
      }
    }
    var pagesHtml = STICKER_PAGES.map(function (p, idx) {
      return '<button type="button" class="chat-emoji-page-tab' + (idx === stickerPage ? ' active' : '') + '" data-sticker-page="' + idx + '">' + esc(p.label) + '</button>';
    }).join('');
    var tabsHtml = isSpecialPage ? '' : cats.map(function (c) {
      return '<button type="button" class="chat-emoji-tab' + (c.key === stickerCategory ? ' active' : '') + '" data-sticker-cat="' + c.key + '">' + esc(c.label) + '</button>';
    }).join('');
    var specialHtml = '';
    var bodyHtml = '';
    var creditHtml = '';
    if (isSpecialPage) {
      specialHtml = '<div class="chat-emoji-special chat-emoji3-panel">' +
        '<div class="chat-emoji3-head"><strong>表情3 · 互动系列</strong><span>戳一戳是这里的第一个互动玩法，更多功能后续加入。</span></div>' +
        '<button type="button" class="chat-emoji-poke-btn" data-poke-action="1" title="戳一戳：让对方的屏幕抖一抖"><span class="chat-emoji-poke-icon">👉</span><span class="chat-emoji-poke-text"><strong>戳一戳</strong><small>晃一下对方屏幕</small></span></button>' +
        '</div>';
    } else {
      var items = data[stickerCategory] || [];
      var gridHtml;
      if (stickerCategory === 'kaomoji') {
        gridHtml = '<div class="chat-emoji-grid kaomoji">' + items.map(function (it, idx) {
          return '<button type="button" class="chat-emoji-item chat-kaomoji-item" data-sticker-cat="kaomoji" data-sticker-idx="' + idx + '" title="' + esc(it.text || '') + '">' + esc(it.text || '') + '</button>';
        }).join('') + '</div>';
      } else {
        gridHtml = '<div class="chat-emoji-grid stickers">' + items.map(function (it, idx) {
          var thumbCls = (stickerCategory === 'tencent' && it.anim === false) ? ' class="code-anim-' + tencentMotion(it.id) + '"' : '';
          return '<button type="button" class="chat-emoji-item chat-sticker-item" data-sticker-cat="' + stickerCategory + '" data-sticker-id="' + esc(it.id || '') + '" title="' + esc(it.name || '') + '"><img' + thumbCls + ' src="' + esc(it.data || '') + '" alt="' + esc(it.name || '') + '" draggable="false"></button>';
        }).join('') + '</div>';
      }
      bodyHtml = '<div class="chat-emoji-body" id="chatEmojiBody">' + gridHtml + '</div>';
      creditHtml = '<div class="chat-emoji-credit">动画素材：Noto Animated Emoji (CC BY 4.0) · Fluent Emoji (MIT) · QQ 经典黄脸 (QFace)</div>';
    }
    emojiPanel.innerHTML = '<div class="chat-emoji-pages">' + pagesHtml + '</div>' +
      specialHtml +
      (tabsHtml ? '<div class="chat-emoji-tabs">' + tabsHtml + '</div>' : '') +
      bodyHtml +
      creditHtml;
    var activeStickerTab = emojiPanel.querySelector('.chat-emoji-tab.active');
    if (activeStickerTab && activeStickerTab.parentNode) {
      var tabBar = activeStickerTab.parentNode;
      tabBar.scrollLeft = Math.max(0, activeStickerTab.offsetLeft - (tabBar.clientWidth - activeStickerTab.offsetWidth) / 2);
    }
    bindEmojiTabScroller(emojiPanel.querySelector('.chat-emoji-tabs'));
    bindEmojiPageSwipe(emojiPanel.querySelector('.chat-emoji-pages'));
  }
  buildEmojiPanel();

  /* ---------- 在线状态 ---------- */
  var PRESENCE_KEY = 'miao_pc_presence_v1';
  var PRESENCE_PREFIX = 'miao2|';
  var STATUS_TYPES = ['online', 'invisible', 'away', 'dnd', 'busy'];
  var MOOD_PRESETS = [
    ['🎧', '听歌中'], ['🔋', '我的电量'], ['🙂', 'Q我吧'], ['🧳', '出去浪'],
    ['✈️', '去旅行'], ['💤', '被掏空'], ['🏃', '运动中'], ['⛅', '今日天气'],
    ['💗', '我crush了'], ['😍', '爱你'], ['😘', '恋爱中'], ['🐟', '好运锦鲤'],
    ['🙏', '水逆退散'], ['🤩', '嗨到飞起'], ['🌼', '元气满满'], ['🍋', '一言难尽'],
    ['😵‍💫', '难得糊涂'], ['😢', 'emo中'], ['🎃', '我太难了'], ['🪷', '我想开了'],
    ['⚫', '我没事'], ['🧊', '想静静'], ['😋', '悠哉哉'], ['📶', '信号弱'],
    ['🛏️', '睡觉中'], ['📒', '肝作业'], ['📖', '学习中'], ['🧱', '搬砖中'],
    ['🐠', '摸鱼中'], ['😪', '无聊中'], ['💬', 'TiMi 中'], ['⭐', '一起元梦'],
    ['✨', '求星搭子'], ['🌸', '做好事'], ['🐼', '熬夜中'], ['📺', '追剧中']
  ];

  function defaultSelfPresence() {
    return {
      statusType: 'online', mood: '', device: '电脑在线', network: 'Wi-Fi',
      showDevice: true, showNetwork: true,
      notifyOnline: true, notifySound: true, notifyBanner: true, muteIds: ''
    };
  }

  function loadSelfPresence() {
    var p = defaultSelfPresence();
    try {
      var raw = localStorage.getItem(PRESENCE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') {
          p.statusType = STATUS_TYPES.indexOf(obj.statusType) >= 0 ? obj.statusType : 'online';
          p.mood = String(obj.mood || '').trim().slice(0, 16);
          p.device = String(obj.device || '').trim().slice(0, 28) || '电脑在线';
          p.network = String(obj.network || '').trim().slice(0, 12) || 'Wi-Fi';
          p.showDevice = obj.showDevice !== false;
          p.showNetwork = obj.showNetwork !== false;
          p.notifyOnline = obj.notifyOnline !== false;
          p.notifySound = obj.notifySound !== false;
          p.notifyBanner = obj.notifyBanner !== false;
          p.muteIds = String(obj.muteIds || '');
        }
      }
    } catch (e) {}
    return p;
  }

  function saveSelfPresence(p) {
    state.selfPresence = p;
    try { localStorage.setItem(PRESENCE_KEY, JSON.stringify(p)); } catch (e) {}
  }

  function presenceStatusLabel(type) {
    if (type === 'invisible') return '隐身';
    if (type === 'away') return '离开';
    if (type === 'dnd') return '请勿打扰';
    if (type === 'busy') return '忙碌';
    if (type === 'offline') return '离线';
    return '在线';
  }

  function moodWithIcon(mood) {
    var m = String(mood || '').trim();
    if (!m) return '';
    for (var i = 0; i < MOOD_PRESETS.length; i++) {
      if (MOOD_PRESETS[i][1] === m) return MOOD_PRESETS[i][0] + ' ' + m;
    }
    return m;
  }

  function formatSelfPresenceLine(p) {
    if (!p) return '在线';
    if (p.statusType === 'invisible') return '隐身';
    var base = p.mood ? moodWithIcon(p.mood) : presenceStatusLabel(p.statusType);
    if (p.showNetwork && p.network) base += ' - ' + p.network;
    return base;
  }

  function encodePresence(p) {
    var type = STATUS_TYPES.indexOf(p.statusType) >= 0 ? p.statusType : 'online';
    var mood = type === 'invisible' ? '' : String(p.mood || '').replace(/\|/g, ' ').slice(0, 16);
    var device = p.showDevice ? String(p.device || '').replace(/\|/g, ' ').slice(0, 28) : '';
    var network = p.showNetwork ? String(p.network || '').replace(/\|/g, ' ').slice(0, 12) : '';
    return (PRESENCE_PREFIX + type + '|' + mood + '|' + device + '|' + network).slice(0, 96);
  }

  function applyBackendPresences(payload) {
    var list = payload && payload.presences;
    var next = {};
    var now = Number(payload && payload.now) || Date.now();
    if (!state.lastSeenMap) state.lastSeenMap = {};
    (Array.isArray(list) ? list : []).forEach(function (item) {
      var id = item && item.userId ? String(item.userId) : '';
      if (!id) return;
      next[id] = { statusType: 1, customStatus: item.customStatus || '' };
      var seenAt = Math.max(Number(item.updatedAt) || 0, now);
      state.lastSeenMap[id] = Math.max(Number(state.lastSeenMap[id]) || 0, seenAt);
    });
    var seenMap = payload && payload.lastSeen;
    if (seenMap && typeof seenMap === 'object') {
      Object.keys(seenMap).forEach(function (id) {
        var ts = Number(seenMap[id]) || 0;
        if (!id || ts <= 0) return;
        state.lastSeenMap[id] = Math.max(Number(state.lastSeenMap[id]) || 0, ts);
      });
    }
    if (state.auth && state.auth.user && state.auth.user.id) {
      if (!state.selfPresence) state.selfPresence = loadSelfPresence();
      next[state.auth.user.id] = { statusType: 1, customStatus: encodePresence(state.selfPresence) };
    }
    state.userStatuses = next;
    renderList();
  }

  function pushSelfPresence() {
    if (!state.auth || !state.connected) return;
    if (!state.selfPresence) state.selfPresence = loadSelfPresence();
    var customStatus = encodePresence(state.selfPresence);
    if (state.sdk) {
      try {
        var p = state.sdk.setSelfStatus({ customStatus: customStatus });
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }
    if (state.presenceSending) return;
    state.presenceSending = true;
    chatApi('/api/presence/heartbeat', { method: 'POST', body: { customStatus: customStatus } })
      .then(function (json) {
        if (state.connected && state.auth) applyBackendPresences(json);
      })
      .catch(function () {})
      .then(function () { state.presenceSending = false; });
  }

  function startPresenceLoop() {
    stopPresenceLoop();
    pushSelfPresence();
    state.presenceTimer = setInterval(function () {
      if (!state.auth || !state.connected) return;
      pushSelfPresence();
    }, 20000);
  }

  function stopPresenceLoop() {
    if (state.presenceTimer) {
      clearInterval(state.presenceTimer);
      state.presenceTimer = null;
    }
  }

  function friendPresenceLine(pinfo) {
    var line = (pinfo && pinfo.line) ? String(pinfo.line) : '离线';
    if (line.length > 7) return presenceStatusLabel((pinfo && pinfo.type) || 'online');
    return line;
  }

  function friendPresenceInfo(userId) {
    var st = state.userStatuses && state.userStatuses[userId];
    var lastSeenLine = formatLastSeenTime(state.lastSeenMap && state.lastSeenMap[userId]);
    if (!st) return { type: 'offline', line: lastSeenLine };
    if (st.statusType !== 1 && st.statusType !== 'online' && st.statusType !== 'Online') return { type: 'offline', line: lastSeenLine };
    var raw = String(st.customStatus || '').trim();
    if (raw.indexOf(PRESENCE_PREFIX) === 0) {
      var parts = raw.slice(PRESENCE_PREFIX.length).split('|');
      var type = parts[0] || 'online';
      if (STATUS_TYPES.indexOf(type) < 0) type = 'online';
      if (type === 'invisible') return { type: 'offline', line: lastSeenLine };
      var mood = parts[1] || '', device = parts[2] || '', network = parts[3] || '';
      var base = mood ? moodWithIcon(mood) : presenceStatusLabel(type);
      var line = base;
      if (network) line += ' - ' + network;
      if (device && device !== '手机在线' && device !== '电脑在线') line += ' · ' + device;
      return { type: type, line: line };
    }
    return { type: 'online', line: '在线' };
  }

  function refreshUserStatuses() {
    if (!state.connected || !state.auth) return Promise.resolve();
    return chatApi('/api/presence/list').then(function (json) {
      if (state.connected && state.auth) applyBackendPresences(json);
    }).catch(function () {});
  }

  /* ---------- 个人主页 ---------- */
  function profileAvatarHtml(url, name, el) {
    if (!el) return;
    var initial = esc((name || '?').trim().slice(0, 1).toUpperCase());
    if (url) el.innerHTML = '<img src="' + esc(url) + '" alt="" onerror="this.style.display=\'none\';this.parentNode.textContent=\'' + initial + '\'">';
    else el.textContent = initial;
  }

  function visibleIdOf(uid) {
    if (!uid) return '';
    var p = state.profiles && state.profiles[uid];
    var vid = p && p.visibleId ? String(p.visibleId).trim().toUpperCase() : '';
    if (!vid && state.auth && state.auth.user && state.auth.user.id === uid) {
      vid = String(state.auth.user.visibleId || '').trim().toUpperCase();
    }
    return vid;
  }

  function zodiacOf(month, day) {
    var cut = [20, 19, 21, 20, 21, 22, 23, 23, 23, 24, 23, 22];
    var signs = ['摩羯座', '水瓶座', '双鱼座', '白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座', '天秤座', '天蝎座', '射手座', '摩羯座'];
    if (month === 12 && day >= 22) return '摩羯座';
    if (month < 1 || month > 12) return '';
    return day < cut[month - 1] ? signs[month - 1] : signs[month];
  }

  function computeAge(birthday) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthday || ''));
    if (!m) return 0;
    var now = new Date();
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var age = now.getFullYear() - y;
    if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age--;
    return age > 0 && age < 130 ? age : 0;
  }

  function buildProfileMetaHtml(data) {
    var gender = String(data.gender || '').trim();
    var bm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(data.birthday || '').trim());
    var html = '';
    if (gender === '女' || gender === '男') {
      html += '<span class="qq-meta-gender ' + (gender === '女' ? 'female' : 'male') + '">' + (gender === '女' ? '♀' : '♂') + ' ' + gender + '</span>';
    } else if (gender) {
      html += '<span class="qq-meta-gender">' + esc(gender) + '</span>';
    }
    if (bm) {
      var age = computeAge(data.birthday);
      if (age) html += '<span>' + age + '岁</span>';
      var dateText = Number(bm[2]) + '月' + Number(bm[3]) + '日 ' + zodiacOf(Number(bm[2]), Number(bm[3]));
      if (html) html += '<span class="qq-meta-sep">|</span>';
      html += '<span>' + esc(dateText) + '</span>';
    }
    return html;
  }

  function renderProfile(data) {
    if (!data) return;
    var isSelf = !!data.self || (state.auth && data.userId === state.auth.user.id);
    var name = data.nickname || displayName(data.userId) || data.userId;
    var visibleId = data.visibleId ? String(data.visibleId).trim().toUpperCase() : visibleIdOf(data.userId);
    var visibleIdEl = $id('profileVisibleId');
    if (visibleIdEl) visibleIdEl.textContent = visibleId || '同步中…';
    var metaEl = $id('profileMetaLine');
    if (metaEl) {
      var metaHtml = buildProfileMetaHtml(data);
      if (metaHtml) { metaEl.innerHTML = metaHtml; metaEl.style.display = ''; }
      else { metaEl.innerHTML = ''; metaEl.style.display = 'none'; }
    }
    var statusDot = $id('profileStatusDot');
    if (statusDot) statusDot.className = 'qq-status-dot' + (isSelf ? ' online' : '');
    var editVisible = $id('profileEditVisibleId'); if (editVisible) editVisible.style.display = isSelf ? '' : 'none';
    var av = $id('profileAvatar');
    if (av) {
      profileAvatarHtml(data.avatar || getAvatar(data.userId), name, av);
      av.classList.toggle('edit-available', isSelf);
      av.title = isSelf ? '点击更换头像' : '';
    }
    var editAvatar = $id('profileEditAvatar'); if (editAvatar) editAvatar.style.display = isSelf ? '' : 'none';
    var nm = $id('profileName');
    if (nm) {
      nm.textContent = name;
      nm.style.cursor = isSelf ? 'pointer' : '';
      nm.title = isSelf ? '点击编辑资料' : '';
    }
    var editName = $id('profileEditName'); if (editName) editName.style.display = isSelf ? '' : 'none';
    var sv = $id('profileSvip'); if (sv) sv.style.display = (data.svip || isSvipUser(data.userId)) ? '' : 'none';
    var lv = $id('profileLv');
    if (lv) {
      if (data.levelHidden) {
        lv.textContent = '等级已隐藏';
        lv.removeAttribute('data-level-uid');
        lv.style.cursor = 'default';
        lv.style.display = '';
      } else {
        lv.textContent = formatLevel(Number(data.level) || 1);
        lv.setAttribute('data-level-uid', data.userId || '');
        lv.setAttribute('data-level-name', name);
        lv.style.cursor = 'pointer';
        lv.style.display = '';
      }
    }
    var lk = $id('profileLikes'); if (lk) lk.textContent = data.levelHidden ? '' : ('获赞 ' + (Number(data.likes) || 0) + ' · 积分 ' + (Number(data.points) || 0));
    var bio = $id('profileBio');
    if (bio) {
      if (data.bioHidden) { bio.textContent = '对方已隐藏个性签名'; bio.className = 'profile-text muted'; }
      else if (data.bio) { bio.textContent = data.bio; bio.className = 'profile-text'; }
      else { bio.textContent = isSelf ? '还没有个性签名，点击编辑写一句吧' : '还没有个性签名'; bio.className = 'profile-text muted'; }
    }
    var editBio = $id('profileEditBio'); if (editBio) editBio.style.display = isSelf ? '' : 'none';
    var ip = $id('profileIp'); if (ip) ip.textContent = data.ipLocation || '未知';
    var ipR = $id('profileIpRefresh'); if (ipR) ipR.style.display = isSelf ? '' : 'none';
    var ipM = $id('profileIpManual'); if (ipM) ipM.style.display = isSelf ? '' : 'none';
    var photosEl = $id('profilePhotos');
    if (photosEl) {
      if (state.profileMomentLoading) photosEl.innerHTML = '<span class="profile-text muted">加载中…</span>';
      else if (state.profileMomentPhotos && state.profileMomentPhotos.length) {
        photosEl.innerHTML = state.profileMomentPhotos.slice(0, 4).map(function (src) {
          return '<span class="profile-photo"><img src="' + esc(src) + '" alt=""></span>';
        }).join('');
      } else photosEl.innerHTML = '<span class="profile-text muted">还没有发过朋友圈</span>';
    }
    var remarkEl = $id('profileRemark');
    if (remarkEl) {
      var fs = state.friendSettings && state.friendSettings[data.userId];
      var remark = fs && fs.remark ? String(fs.remark) : '';
      remarkEl.textContent = isSelf ? '本人' : (remark || '未设置');
      remarkEl.className = !isSelf && remark ? '' : 'muted';
    }
    var remarkRow = $id('profileRemarkRow');
    if (remarkRow) {
      remarkRow.classList.toggle('qq-row-click', !isSelf);
      remarkRow.title = isSelf ? '' : '点击修改备注';
      remarkRow.style.display = isSelf ? 'none' : '';
    }
    var remarkEdit = $id('profileRemarkEdit'); if (remarkEdit) remarkEdit.style.display = isSelf ? 'none' : '';
    var momentsBtn = $id('profileMomentsBtn'); if (momentsBtn) momentsBtn.title = isSelf ? '进入我的朋友圈' : '查看TA的朋友圈';
    var momentsText = $id('profileMomentsText'); if (momentsText) momentsText.textContent = isSelf ? '进入我的朋友圈' : '查看TA的朋友圈';
    var editProfileBtn = $id('profileEditBtn'); if (editProfileBtn) editProfileBtn.style.display = isSelf ? '' : 'none';
    var profileActions = $id('profileActions'); if (profileActions) profileActions.style.display = isSelf ? '' : 'none';
    var likeBtn = $id('profileLikeBtn');
    if (likeBtn) {
      if (data.levelHidden && !isSelf) {
        likeBtn.style.display = 'none';
      } else {
        var likeCount = Math.max(0, Number(data.likes) || 0);
        var thumbSvg = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v10"/><path d="M7 10l4.6-6.7a1.7 1.7 0 0 1 2.4-.4c.8.5 1.2 1.4 1.2 2.3V9h4.2c1.2 0 2 1 1.8 2.1l-1.3 7c-.2 1-1 1.9-2.1 1.9H7"/></svg>';
        likeBtn.style.display = '';
        likeBtn.classList.toggle('with-count', isSelf);
        likeBtn.innerHTML = thumbSvg + (isSelf ? '<span class="qq-like-count">' + likeCount + '</span>' : '');
        if (isSelf) {
          likeBtn.disabled = true;
          likeBtn.classList.remove('liked');
          likeBtn.title = '获赞 ' + likeCount;
        } else {
          likeBtn.disabled = !!data.likedToday;
          likeBtn.classList.toggle('liked', !!data.likedToday);
          likeBtn.title = data.likedToday ? '今日已赞' : '点赞';
        }
        likeBtn.setAttribute('aria-label', likeBtn.title);
      }
    }
  }

  /* 电脑端个人主页：修改昵称 / 更换头像 */
  function isSelfProfileOpen() {
    if (!state.auth || !state.auth.user) return false;
    var uid = state.profileUserId || (state.profileData && state.profileData.userId) || '';
    return !!uid && uid === state.auth.user.id;
  }

  function applySelfProfileUpdate(json) {
    if (!state.auth || !state.auth.user) return;
    var me = state.auth.user.id;
    var res = json || {};
    state.profiles = state.profiles || {};
    if (res.profiles && typeof res.profiles === 'object') {
      Object.keys(res.profiles).forEach(function (uid) {
        state.profiles[uid] = Object.assign({}, state.profiles[uid] || {}, res.profiles[uid] || {});
      });
    }
    var savedNick = (typeof res.nickname === 'string' && res.nickname.trim()) ? res.nickname.trim() : (state.auth.user.nickname || '');
    var savedAvatar = typeof res.avatar === 'string' ? res.avatar : (state.auth.user.avatar || '');
    state.auth.user.nickname = savedNick;
    state.auth.user.avatar = savedAvatar;
    var savedVisibleId = typeof res.visibleId === 'string' ? res.visibleId.trim().toUpperCase() : '';
    if (savedVisibleId) {
      state.auth.user.visibleId = savedVisibleId;
      if (typeof res.visibleIdEditedAt === 'number') state.auth.user.visibleIdEditedAt = res.visibleIdEditedAt;
    }
    if (!state.profiles[me]) state.profiles[me] = {};
    state.profiles[me].nickname = savedNick;
    state.profiles[me].avatar = savedAvatar;
    if (savedVisibleId) {
      state.profiles[me].visibleId = savedVisibleId;
      if (typeof res.visibleIdEditedAt === 'number') state.profiles[me].visibleIdEditedAt = res.visibleIdEditedAt;
    }
    ['gender', 'birthday', 'country', 'province', 'city'].forEach(function (k) {
      if (typeof res[k] === 'string') state.profiles[me][k] = res[k];
    });
    if (Array.isArray(state.members) && state.members.length) {
      state.members.forEach(function (m) {
        if (m && m.userId === me) {
          m.nickname = savedNick;
          if (savedAvatar) m.avatar = savedAvatar;
        }
      });
    }
    if (state.profileData && state.profileUserId === me) {
      state.profileData.nickname = savedNick;
      state.profileData.avatar = savedAvatar;
      if (savedVisibleId) {
        state.profileData.visibleId = savedVisibleId;
        if (typeof res.visibleIdEditedAt === 'number') state.profileData.visibleIdEditedAt = res.visibleIdEditedAt;
      }
      if (typeof res.bio === 'string') state.profileData.bio = res.bio;
      if (Array.isArray(res.photos)) state.profileData.photos = res.photos;
      if (typeof res.ipLocation === 'string') state.profileData.ipLocation = res.ipLocation;
      ['gender', 'birthday', 'country', 'province', 'city'].forEach(function (k) {
        if (typeof res[k] === 'string') state.profileData[k] = res[k];
      });
    }
    saveAuth();
    saveAuthHistory(state.auth);
    saveMembersCache();
    applySelfAvatar();
    if (state.profileUserId === me && state.profileData) renderProfile(state.profileData);
    if (state.peerId) renderThreadHead(state.peerId);
    if (state.messages && state.messages.length) renderMessages();
    renderList();
  }

  function saveSelfProfile(patch, successText) {
    if (!state.auth || !state.auth.user) {
      showToast('请先登录');
      return Promise.reject(new Error('请先登录'));
    }
    return chatApi('/api/chat/profile', { method: 'POST', body: patch || {} }).then(function (json) {
      applySelfProfileUpdate(json);
      if (successText) showToast(successText);
      return json;
    });
  }

  function compressProfileAvatarFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//i.test(file.type || '')) { reject(new Error('请选择图片文件')); return; }
      if (file.size > 25 * 1024 * 1024) { reject(new Error('图片太大，请换一张 25MB 以内的图片')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解析失败，请换一张试试')); };
        img.onload = function () {
          try {
            var iw = img.naturalWidth || img.width || 0;
            var ih = img.naturalHeight || img.height || 0;
            if (!iw || !ih) { reject(new Error('图片尺寸无效')); return; }
            var size = 256;
            var scale = Math.max(size / iw, size / ih);
            var sw = size / scale;
            var sh = size / scale;
            var sx = (iw - sw) / 2;
            var sy = (ih - sh) / 2;
            var canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, size, size);
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
            var limit = 106 * 1024;
            var quality = 0.88;
            var dataUrl = canvas.toDataURL('image/jpeg', quality);
            for (var i = 0; i < 16 && dataUrl.length > limit; i++) {
              quality = Math.max(0.3, quality - 0.05);
              dataUrl = canvas.toDataURL('image/jpeg', quality);
            }
            if (dataUrl.length > limit) {
              var small = document.createElement('canvas');
              small.width = 128;
              small.height = 128;
              small.getContext('2d').drawImage(canvas, 0, 0, 128, 128);
              dataUrl = small.toDataURL('image/jpeg', 0.55);
            }
            if (dataUrl.length > 108 * 1024) { reject(new Error('头像压缩后仍过大，请换一张试试')); return; }
            resolve(dataUrl);
          } catch (e) {
            reject(e || new Error('处理图片失败'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function layoutProfileCard(anchorEl) {
    var mask = $id('profileMask');
    if (!mask) return;
    var card = mask.querySelector('.profile-card');
    if (!card) return;
    if (!anchorEl) {
      mask.classList.remove('anchored');
      card.style.position = '';
      card.style.left = '';
      card.style.top = '';
      card.style.maxHeight = '';
      return;
    }
    mask.classList.add('anchored');
    var hr = anchorEl.getBoundingClientRect();
    var cardW = card.offsetWidth || 344;
    var cardH = card.offsetHeight || 380;
    var acctCard = $id('acctCard');
    var isAcctAnchor = anchorEl === acctCard || (acctCard && acctCard.contains(anchorEl));
    var isMsgAvatarAnchor = !!(anchorEl.classList && anchorEl.classList.contains('chat-msg-avatar'));
    var left, top;
    if (isMsgAvatarAnchor) {
      var isOutMsg = !!(anchorEl.closest && anchorEl.closest('.chat-msg.out'));
      left = Math.round(isOutMsg ? (hr.left - cardW - 10) : (hr.right + 10));
      left = Math.max(12, Math.min(left, window.innerWidth - cardW - 12));
      top = Math.round(hr.top - 6);
      top = Math.max(12, Math.min(top, window.innerHeight - cardH - 12));
    } else if (isAcctAnchor) {
      var sidebar = document.querySelector('.sidebar');
      var sr = sidebar ? sidebar.getBoundingClientRect() : anchorEl.getBoundingClientRect();
      left = Math.round(sr.right - 2);
      top = Math.round(hr.top + 2);
    } else {
      var pane = $id('chatThread');
      var host = pane || anchorEl.parentNode || anchorEl;
      var pr = host.getBoundingClientRect();
      left = Math.round(pr.left + 18);
      top = Math.round(hr.bottom + 6);
    }
    var maxLeft = window.innerWidth - cardW - 12;
    if (left > maxLeft) left = Math.max(12, maxLeft);
    var maxH = Math.max(240, window.innerHeight - top - 16);
    card.style.position = 'fixed';
    card.style.left = left + 'px';
    card.style.top = top + 'px';
    card.style.maxHeight = maxH + 'px';
  }

  function loadProfileMomentPhotos(uid, reqId) {
    chatApi('/api/chat/moments?userId=' + encodeURIComponent(uid)).then(function (json) {
      if (state.profileUserId !== uid || state.profileMomentReqId !== reqId) return;
      var pics = [];
      var list = Array.isArray(json && json.moments) ? json.moments : [];
      for (var i = 0; i < list.length && pics.length < 4; i++) {
        var imgs = Array.isArray(list[i].images) ? list[i].images : [];
        for (var j = 0; j < imgs.length && pics.length < 4; j++) {
          if (imgs[j]) pics.push(imgs[j]);
        }
      }
      state.profileMomentLoading = false;
      state.profileMomentPhotos = pics;
      if (state.profileData) renderProfile(state.profileData);
      if (state.profileAnchor) layoutProfileCard(state.profileAnchor);
    }).catch(function () {
      if (state.profileUserId !== uid || state.profileMomentReqId !== reqId) return;
      state.profileMomentLoading = false;
      state.profileMomentPhotos = [];
      if (state.profileData) renderProfile(state.profileData);
    });
  }

  function openProfile(userId, anchorEl) {
    if (!state.auth) return;
    var uid = userId || state.auth.user.id;
    state.profileUserId = uid;
    state.profileAnchor = anchorEl || null;
    state.profileMomentPhotos = [];
    state.profileMomentLoading = true;
    var momentReqId = ++state.profileMomentReqId;
    var bioEd = $id('profileBioEditor'); if (bioEd) bioEd.style.display = 'none';
    var mask = $id('profileMask');
    if (mask) mask.classList.add('show');
    var cached = uid === state.auth.user.id
      ? Object.assign({ userId: uid, self: true, nickname: displayName(uid), avatar: getAvatar(uid) }, state.profiles[uid] || {})
      : Object.assign({ userId: uid, nickname: displayName(uid), avatar: getAvatar(uid) }, state.profiles[uid] || {});
    renderProfile(cached);
    layoutProfileCard(state.profileAnchor);
    loadProfileMomentPhotos(uid, momentReqId);
    chatApi('/api/chat/home?userId=' + encodeURIComponent(uid)).then(function (json) {
      if (state.profileUserId !== uid) return;
      if (json && json.nickname) {
        state.profiles[uid] = Object.assign({}, state.profiles[uid] || {}, {
          nickname: json.nickname, avatar: json.avatar || (state.profiles[uid] && state.profiles[uid].avatar) || '',
          svip: json.svip, level: json.level, points: json.points, likes: json.likes,
          visibleId: json.visibleId || (state.profiles[uid] && state.profiles[uid].visibleId) || '',
          visibleIdEditedAt: typeof json.visibleIdEditedAt === 'number' ? json.visibleIdEditedAt : ((state.profiles[uid] && state.profiles[uid].visibleIdEditedAt) || 0),
          gender: typeof json.gender === 'string' ? json.gender : ((state.profiles[uid] && state.profiles[uid].gender) || ''),
          birthday: typeof json.birthday === 'string' ? json.birthday : ((state.profiles[uid] && state.profiles[uid].birthday) || ''),
          country: typeof json.country === 'string' ? json.country : ((state.profiles[uid] && state.profiles[uid].country) || ''),
          province: typeof json.province === 'string' ? json.province : ((state.profiles[uid] && state.profiles[uid].province) || ''),
          city: typeof json.city === 'string' ? json.city : ((state.profiles[uid] && state.profiles[uid].city) || '')
        });
        saveMembersCache();
      }
      state.profileData = json;
      renderProfile(json);
      layoutProfileCard(state.profileAnchor);
      if (uid === state.auth.user.id) applyAccountCard();
      renderList();
    }).catch(function (err) {
      showToast((err && err.message) || '加载个人主页失败');
    });
  }

  function closeProfile() {
    state.profileUserId = '';
    state.profileData = null;
    state.profileAnchor = null;
    state.profileMomentPhotos = [];
    state.profileMomentLoading = false;
    state.profileMomentReqId++;
    var mask = $id('profileMask');
    if (mask) {
      mask.classList.remove('show');
      mask.classList.remove('anchored');
      var card = mask.querySelector('.profile-card');
      if (card) {
        card.style.position = '';
        card.style.left = '';
        card.style.top = '';
        card.style.maxHeight = '';
      }
    }
    var picker = $id('avatarPickerMask');
    if (picker) picker.classList.remove('show');
  }

  window.addEventListener('resize', function () {
    if (state.profileUserId && state.profileAnchor) layoutProfileCard(state.profileAnchor);
  });

  /* ---------- 朋友圈 ---------- */
  var momentsState = {
    targetUserId: '',
    targetName: '',
    targetAvatar: '',
    selfTarget: false,
    friendTarget: false,
    showAll: true,
    moments: [],
    cover: '',
    loading: false,
    picked: []
  };
  var momentsReqId = 0;
  var MOMENTS_GUIDE_KEY = 'miao_moments_camera_guide_seen_v1';

  function momentAvatarHtml(url, name) {
    var initial = esc((name || '?').trim().slice(0, 1).toUpperCase() || '?');
    if (url) return '<img src="' + esc(url) + '" alt="">';
    return initial;
  }

  function momentTimeText(ts) {
    var t = Number(ts) || 0;
    if (!t) return '';
    var diff = Date.now() - t;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.max(1, Math.floor(diff / 60000)) + ' 分钟前';
    if (diff < 86400000) return Math.max(1, Math.floor(diff / 3600000)) + ' 小时前';
    if (diff < 7 * 86400000) return Math.max(1, Math.floor(diff / 86400000)) + ' 天前';
    var d = new Date(t);
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function momentsQueryTarget() {
    if (momentsState.friendTarget) return momentsState.targetUserId;
    if (momentsState.selfTarget && !momentsState.showAll) return state.auth ? state.auth.user.id : '';
    return '';
  }

  function openMomentsFromProfile() {
    if (!state.auth || !state.auth.user) return;
    var uid = state.profileUserId || state.auth.user.id;
    var data = state.profileData || {};
    var name = data.nickname || displayName(uid) || uid;
    var avatar = data.avatar || getAvatar(uid) || '';
    closeProfile();
    openMoments(uid, name, avatar);
  }

  function openMoments(uid, name, avatar) {
    if (!state.auth || !state.auth.user) return;
    var selfId = state.auth.user.id;
    var target = uid || selfId;
    var selfTarget = target === selfId;
    momentsState.targetUserId = target;
    momentsState.targetName = name || displayName(target) || target;
    momentsState.targetAvatar = avatar || getAvatar(target) || '';
    momentsState.selfTarget = selfTarget;
    momentsState.friendTarget = !selfTarget;
    momentsState.showAll = !momentsState.friendTarget;
    momentsState.moments = [];
    momentsState.cover = '';
    var mask = $id('momentsMask');
    if (mask) mask.classList.add('show');
    var title = $id('momentsTitle');
    if (title) title.textContent = momentsState.friendTarget ? (momentsState.targetName + '的朋友圈') : '朋友圈';
    var pub = $id('momentsPublishBtn');
    if (pub) pub.style.display = momentsState.friendTarget ? 'none' : '';
    var tabs = $id('momentsTabs');
    if (tabs) tabs.style.display = selfTarget ? '' : 'none';
    updateMomentsTabs();
    loadMoments();
  }

  function closeMoments() {
    closeMomentCompose();
    hideMomentSheetNow($id('momentsGuideMask'));
    hideMomentSheetNow($id('momentsCameraSheetMask'));
    hideMomentSheetNow($id('momentsCoverSheetMask'));
    momentsReqId++;
    momentsState.moments = [];
    var mask = $id('momentsMask');
    if (mask) mask.classList.remove('show');
  }

  function showMomentSheet(mask) {
    if (!mask) return;
    mask.classList.remove('closing');
    mask.classList.add('show');
  }

  function hideMomentSheetNow(mask) {
    if (mask) mask.classList.remove('show', 'closing');
  }

  function hideMomentSheet(mask, after) {
    if (!mask || !mask.classList.contains('show')) {
      if (after) after();
      return;
    }
    if (mask.classList.contains('closing')) return;
    mask.classList.add('closing');
    setTimeout(function () {
      mask.classList.remove('show', 'closing');
      if (after) after();
    }, 200);
  }

  function openMomentCameraEntry() {
    if (momentsState.friendTarget) return;
    var seen = false;
    try { seen = localStorage.getItem(MOMENTS_GUIDE_KEY) === '1'; } catch (e) {}
    if (!seen) {
      showMomentSheet($id('momentsGuideMask'));
      return;
    }
    showMomentSheet($id('momentsCameraSheetMask'));
  }

  function openMomentCoverSheet() {
    if (momentsState.friendTarget) return;
    showMomentSheet($id('momentsCoverSheetMask'));
  }

  function pickMomentCoverFile() {
    var inp = $id('momentCoverInput');
    if (!inp) return;
    inp.value = '';
    inp.click();
  }

  function compressMomentCoverFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解析失败')); };
        img.onload = function () {
          try {
            var w = 960, h = 640;
            var iw = img.width || 0, ih = img.height || 0;
            if (!iw || !ih) { reject(new Error('图片尺寸无效')); return; }
            var scale = Math.max(w / iw, h / ih);
            var sw = w / scale, sh = h / scale;
            var sx = (iw - sw) / 2, sy = (ih - sh) / 2;
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
            var quality = 0.78;
            var dataUrl = canvas.toDataURL('image/jpeg', quality);
            for (var attempt = 0; attempt < 14 && dataUrl.length > 86 * 1024; attempt++) {
              quality = Math.max(0.3, quality - 0.05);
              dataUrl = canvas.toDataURL('image/jpeg', quality);
            }
            if (dataUrl.length > 90 * 1024) {
              var small = document.createElement('canvas');
              small.width = 720;
              small.height = 480;
              small.getContext('2d').drawImage(canvas, 0, 0, 720, 480);
              dataUrl = small.toDataURL('image/jpeg', 0.6);
            }
            if (dataUrl.length > 90 * 1024) { reject(new Error('图片压缩后仍过大，请换一张试试')); return; }
            resolve(dataUrl);
          } catch (e) { reject(e); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function uploadMomentCoverFile(file) {
    if (!file) return;
    showToast('正在处理背景…');
    compressMomentCoverFile(file).then(function (dataUrl) {
      return chatApi('/api/chat/moments/cover', { method: 'POST', body: { cover: dataUrl } }).then(function (json) {
        momentsState.cover = (json && typeof json.cover === 'string' && json.cover) ? json.cover : dataUrl;
        renderMoments();
        showToast('朋友圈背景已更换');
      });
    }).catch(function (err) {
      showToast((err && err.message) || '背景更换失败');
    });
  }

  function openMomentComposeWithPicker() {
    hideMomentSheetNow($id('momentsCameraSheetMask'));
    openMomentCompose();
    var inp = $id('momentFileInput');
    if (inp) { inp.value = ''; inp.click(); }
  }

  function updateMomentsTabs() {
    var all = $id('momentsTabAll');
    var mine = $id('momentsTabMine');
    if (all) all.classList.toggle('active', !!momentsState.showAll);
    if (mine) mine.classList.toggle('active', !momentsState.showAll);
  }

  function loadMoments(keepPosition) {
    var body = $id('momentsBody');
    var scroll = $id('momentsScroll');
    var keepY = keepPosition && scroll ? scroll.scrollTop : 0;
    var reqId = ++momentsReqId;
    if (!keepPosition && body) body.innerHTML = '<div class="moments-empty">加载中…</div>';
    var path = '/api/chat/moments';
    var target = momentsQueryTarget();
    if (target) path += '?userId=' + encodeURIComponent(target);
    chatApi(path).then(function (json) {
      if (reqId !== momentsReqId) return;
      momentsState.moments = Array.isArray(json.moments) ? json.moments : [];
      momentsState.cover = (typeof json.cover === 'string' && json.cover) ? json.cover : '';
      renderMoments();
      if (scroll) scroll.scrollTop = keepY;
    }).catch(function (err) {
      if (reqId !== momentsReqId) return;
      if (body) body.innerHTML = '<div class="moments-empty">' + esc((err && err.message) || '加载失败') + '\n点这里重试</div>';
      var retry = body ? body.querySelector('.moments-empty') : null;
      if (retry) {
        retry.style.cursor = 'pointer';
        retry.addEventListener('click', function () { loadMoments(); });
      }
    });
  }

  function momentCardHtml(m) {
    var id = esc(m.id || '');
    var name = m.nickname || displayName(m.userId) || m.userId || '';
    var avatar = m.avatar || getAvatar(m.userId) || '';
    var likes = Array.isArray(m.likes) ? m.likes : [];
    var comments = Array.isArray(m.comments) ? m.comments : [];
    var images = Array.isArray(m.images) ? m.images : [];
    var liked = !!m.likedByMe;
    var html = '<div class="moment-card" data-moment-id="' + id + '">';
    html += '<div class="moment-avatar">' + momentAvatarHtml(avatar, name) + '</div>';
    html += '<div class="moment-main">';
    html += '<div class="moment-name">' + esc(name) + '</div>';
    if (m.content) html += '<div class="moment-content">' + esc(m.content) + '</div>';
    if (images.length) {
      html += '<div class="moment-images' + (images.length === 1 ? ' single' : '') + '">';
      for (var i = 0; i < images.length && i < 9; i++) {
        html += '<div class="moment-image"><img src="' + esc(images[i]) + '" alt="" data-moment-image="' + esc(images[i]) + '"></div>';
      }
      html += '</div>';
    }
    html += '<div class="moment-meta"><span class="moment-time">' + esc(momentTimeText(m.createdAt)) + '</span>' +
      '<button class="moment-like-btn' + (liked ? ' liked' : '') + '" type="button" data-moment-like>' +
      (liked ? ('♥ 已赞' + (likes.length ? ' ' + likes.length : '')) : '♡ 赞') + '</button>' +
      '<button class="moment-comment-btn" type="button" data-moment-comment>评论</button>' +
      (m.canDelete ? '<button class="moment-del" type="button" data-moment-delete>删除</button>' : '') +
      '</div>';
    if (likes.length || comments.length) {
      html += '<div class="moment-panel">';
      if (likes.length) {
        html += '<div class="moment-likes"><span class="heart">♡</span><span>' + likes.map(function (x) {
          return esc(x.nickname || x.userId || '');
        }).join('，') + '</span></div>';
      }
      if (likes.length && comments.length) html += '<div class="moment-divider"></div>';
      if (comments.length) {
        html += '<div class="moment-comments">';
        comments.forEach(function (c) {
          var cid = esc(c.id || '');
          html += '<div class="moment-comment-row" data-comment-id="' + cid + '">' +
            '<div class="moment-comment-text"><b>' + esc(c.nickname || c.userId || '') + '：</b>' + esc(c.text || '') + '</div>' +
            (c.canDelete ? '<button class="moment-comment-del" type="button" data-comment-delete>删除</button>' : '') +
            '</div>';
        });
        html += '</div>';
      }
      html += '</div>';
    }
    html += '<div class="moment-comment-form" style="display:none">' +
      '<input type="text" maxlength="200" placeholder="写一句评论…">' +
      '<button type="button" data-moment-comment-send>发送</button></div>';
    html += '</div></div>';
    return html;
  }

  function renderMoments() {
    var body = $id('momentsBody');
    if (!body) return;
    var list = momentsState.moments || [];
    var selfId = state.auth ? state.auth.user.id : '';
    var isSelf = !momentsState.friendTarget;
    var coverName = momentsState.friendTarget ? (momentsState.targetName || momentsState.targetUserId) : (displayName(selfId) || selfId);
    var coverAvatar = momentsState.friendTarget ? momentsState.targetAvatar : getAvatar(selfId);
    var cameraSvg = '<svg viewBox="0 0 24 24" width="22" height="22" fill="#fff" aria-hidden="true"><path d="M9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.65 0-3 1.35-3 3s1.35 3 3 3 3-1.35 3-3-1.35-3-3-3z"/></svg>';
    var coverSrc = momentsState.cover || 'moments_cover.jpg';
    var html = '<div class="moments-cover' + (isSelf ? ' changeable' : '') + '">' +
      '<img class="moments-cover-img" src="' + esc(coverSrc) + '" alt=""' + (isSelf ? ' data-moments-cover-pick title="更换背景"' : '') + '>' +
      '<button class="moments-cover-back" type="button" data-moments-back title="返回">‹</button>' +
      (momentsState.friendTarget ? '' : '<button class="moments-cover-camera" type="button" data-moments-camera title="发朋友圈" aria-label="发朋友圈">' + cameraSvg + '</button>') +
      (isSelf ? '<button class="moments-cover-change" type="button" data-moments-cover-pick title="更换朋友圈背景">更换背景</button>' : '') +
      '<div class="moments-cover-name">' + esc(coverName) + '</div>' +
      '<div class="moments-cover-avatar' + (isSelf ? ' self' : '') + '"' + (isSelf ? ' data-moments-toggle title="切换朋友动态 / 我的动态"' : '') + '>' +
      '<div>' + momentAvatarHtml(coverAvatar, coverName) + '</div></div>' +
      '</div>';
    if (!list.length) {
      var empty = momentsState.friendTarget ? 'TA 还没有发过朋友圈' : (momentsState.showAll ? '朋友们还没有发过动态' : '你还没有发过朋友圈');
      html += '<div class="moments-empty">' + esc(empty) + '\n点右上角相机记录这一刻</div>';
    } else {
      list.forEach(function (m) { html += momentCardHtml(m); });
    }
    body.innerHTML = html;
  }

  function findMomentById(id) {
    var list = momentsState.moments || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i];
    }
    return null;
  }

  function bindMomentsEvents() {
    var mask = $id('momentsMask');
    if (mask) {
      mask.addEventListener('click', function (e) { if (e.target === mask) closeMoments(); });
    }
    var back = $id('momentsBack'); if (back) back.addEventListener('click', closeMoments);
    var pub = $id('momentsPublishBtn'); if (pub) pub.addEventListener('click', openMomentCompose);
    var tabAll = $id('momentsTabAll');
    if (tabAll) tabAll.addEventListener('click', function () {
      if (momentsState.showAll) return;
      momentsState.showAll = true;
      updateMomentsTabs();
      loadMoments();
    });
    var tabMine = $id('momentsTabMine');
    if (tabMine) tabMine.addEventListener('click', function () {
      if (!momentsState.showAll) return;
      momentsState.showAll = false;
      updateMomentsTabs();
      loadMoments();
    });
    var body = $id('momentsBody');
    if (body) {
      body.addEventListener('click', function (e) {
        var coverBack = e.target.closest ? e.target.closest('[data-moments-back]') : null;
        if (coverBack) { closeMoments(); return; }
        var coverCamera = e.target.closest ? e.target.closest('[data-moments-camera]') : null;
        if (coverCamera) { openMomentCameraEntry(); return; }
        var coverPick = e.target.closest ? e.target.closest('[data-moments-cover-pick]') : null;
        if (coverPick) { openMomentCoverSheet(); return; }
        var coverToggle = e.target.closest ? e.target.closest('[data-moments-toggle]') : null;
        if (coverToggle) {
          momentsState.showAll = !momentsState.showAll;
          showToast(momentsState.showAll ? '查看朋友动态' : '只看我的动态');
          loadMoments();
          return;
        }
        var card = e.target.closest ? e.target.closest('.moment-card') : null;
        var likeBtn = e.target.closest ? e.target.closest('[data-moment-like]') : null;
        if (likeBtn && card) {
          var mid = card.getAttribute('data-moment-id');
          var moment = findMomentById(mid);
          if (!moment || likeBtn.disabled) return;
          likeBtn.disabled = true;
          chatApi('/api/chat/moments/like', { method: 'POST', body: { momentId: mid, liked: !moment.likedByMe } })
            .then(function () { loadMoments(true); })
            .catch(function (err) { likeBtn.disabled = false; showToast((err && err.message) || '点赞失败'); });
          return;
        }
        var delBtn = e.target.closest ? e.target.closest('[data-moment-delete]') : null;
        if (delBtn && card) {
          var did = card.getAttribute('data-moment-id');
          openConfirmDialog('删除动态', '确定删除这条朋友圈吗？删除后无法恢复。', function () {
            chatApi('/api/chat/moments/delete', { method: 'POST', body: { momentId: did } })
              .then(function () { showToast('动态已删除'); loadMoments(true); })
              .catch(function (err) { showToast((err && err.message) || '删除失败'); });
          }, '删除');
          return;
        }
        var commentBtn = e.target.closest ? e.target.closest('[data-moment-comment]') : null;
        if (commentBtn && card) {
          var form = card.querySelector('.moment-comment-form');
          if (!form) return;
          var opening = form.style.display === 'none';
          form.style.display = opening ? 'flex' : 'none';
          if (opening) {
            var inp = form.querySelector('input');
            if (inp) setTimeout(function () { try { inp.focus(); } catch (err) {} }, 20);
          }
          return;
        }
        var sendBtn = e.target.closest ? e.target.closest('[data-moment-comment-send]') : null;
        if (sendBtn && card) {
          var input = card.querySelector('.moment-comment-form input');
          var txt = input ? input.value.trim() : '';
          if (!txt) { showToast('评论内容不能为空'); return; }
          if (sendBtn.disabled) return;
          sendBtn.disabled = true;
          sendBtn.textContent = '发送中…';
          chatApi('/api/chat/moments/comment', { method: 'POST', body: { momentId: card.getAttribute('data-moment-id'), content: txt } })
            .then(function () { loadMoments(true); })
            .catch(function (err) {
              sendBtn.disabled = false;
              sendBtn.textContent = '发送';
              showToast((err && err.message) || '评论失败');
            });
          return;
        }
        var cdel = e.target.closest ? e.target.closest('[data-comment-delete]') : null;
        if (cdel) {
          var row = cdel.closest('.moment-comment-row');
          var cid = row ? row.getAttribute('data-comment-id') : '';
          if (!cid) return;
          openConfirmDialog('删除评论', '确定删除这条评论吗？', function () {
            chatApi('/api/chat/moments/comment/delete', { method: 'POST', body: { commentId: cid } })
              .then(function () { showToast('评论已删除'); loadMoments(true); })
              .catch(function (err) { showToast((err && err.message) || '删除失败'); });
          }, '删除');
          return;
        }
        var img = e.target.closest ? e.target.closest('[data-moment-image]') : null;
        if (img) {
          var url = img.getAttribute('data-moment-image');
          var ov = document.createElement('div');
          ov.style.cssText = 'position:fixed;inset:0;z-index:980;background:rgba(8,16,30,.86);display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out';
          var big = document.createElement('img');
          big.src = url;
          big.style.cssText = 'max-width:100%;max-height:100%;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.5)';
          ov.appendChild(big);
          ov.addEventListener('click', function () { if (ov.parentNode) ov.parentNode.removeChild(ov); });
          document.body.appendChild(ov);
        }
      });
    }
    var composeMask = $id('momentsComposeMask');
    if (composeMask) {
      composeMask.addEventListener('click', function (e) { if (e.target === composeMask) closeMomentCompose(); });
    }
    var cc = $id('momentComposeCancel'); if (cc) cc.addEventListener('click', closeMomentCompose);
    var cs = $id('momentComposeSend'); if (cs) cs.addEventListener('click', submitMomentCompose);
    var fi = $id('momentFileInput');
    if (fi) fi.addEventListener('change', handleMomentFiles);
    var picked = $id('momentComposePicked');
    if (picked) {
      picked.addEventListener('click', function (e) {
        var rm = e.target.closest ? e.target.closest('[data-picked-remove]') : null;
        if (rm) {
          var idx = Number(rm.getAttribute('data-picked-remove'));
          if (!isNaN(idx) && idx >= 0 && idx < momentsState.picked.length) {
            momentsState.picked.splice(idx, 1);
            renderMomentPicked();
          }
          return;
        }
        if (e.target.closest && e.target.closest('#momentPickAdd')) {
          var inp = $id('momentFileInput');
          if (inp) { inp.value = ''; inp.click(); }
        }
      });
    }
    ['momentsGuideMask', 'momentsCameraSheetMask', 'momentsCoverSheetMask'].forEach(function (id) {
      var m = $id(id);
      if (!m) return;
      m.addEventListener('click', function (e) { if (e.target === m) hideMomentSheet(m); });
    });
    var guideOk = $id('momentsGuideOk');
    if (guideOk) guideOk.addEventListener('click', function () {
      try { localStorage.setItem(MOMENTS_GUIDE_KEY, '1'); } catch (e) {}
      hideMomentSheet($id('momentsGuideMask'), function () {
        showMomentSheet($id('momentsCameraSheetMask'));
      });
    });
    var shootBtn = $id('momentsShootBtn');
    if (shootBtn) shootBtn.addEventListener('click', openMomentComposeWithPicker);
    var albumBtn = $id('momentsAlbumBtn');
    if (albumBtn) albumBtn.addEventListener('click', openMomentComposeWithPicker);
    var cameraCancel = $id('momentsCameraCancelBtn');
    if (cameraCancel) cameraCancel.addEventListener('click', function () { hideMomentSheet($id('momentsCameraSheetMask')); });
    var coverPickBtn = $id('momentsCoverPickBtn');
    if (coverPickBtn) coverPickBtn.addEventListener('click', function () {
      hideMomentSheetNow($id('momentsCoverSheetMask'));
      pickMomentCoverFile();
    });
    var coverCancelBtn = $id('momentsCoverCancelBtn');
    if (coverCancelBtn) coverCancelBtn.addEventListener('click', function () { hideMomentSheet($id('momentsCoverSheetMask')); });
    var coverInput = $id('momentCoverInput');
    if (coverInput) coverInput.addEventListener('change', function (e) {
      var f = e.target && e.target.files ? e.target.files[0] : null;
      if (e.target) e.target.value = '';
      if (f) uploadMomentCoverFile(f);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var gm = $id('momentsGuideMask'), cm = $id('momentsCameraSheetMask'), vm = $id('momentsCoverSheetMask');
      if (gm && gm.classList.contains('show')) { hideMomentSheet(gm); return; }
      if (cm && cm.classList.contains('show')) { hideMomentSheet(cm); return; }
      if (vm && vm.classList.contains('show')) { hideMomentSheet(vm); return; }
      var composeMask = $id('momentsComposeMask');
      if (composeMask && composeMask.classList.contains('show')) { closeMomentCompose(); return; }
      var momentsMask = $id('momentsMask');
      if (momentsMask && momentsMask.classList.contains('show')) closeMoments();
    });
  }

  function openMomentCompose() {
    if (momentsState.friendTarget) return;
    momentsState.picked = [];
    var input = $id('momentComposeInput'); if (input) input.value = '';
    var send = $id('momentComposeSend'); if (send) { send.disabled = false; send.textContent = '发布'; }
    renderMomentPicked();
    var mask = $id('momentsComposeMask');
    if (mask) mask.classList.add('show');
    if (input) setTimeout(function () { try { input.focus(); } catch (e) {} }, 30);
  }

  function closeMomentCompose() {
    var mask = $id('momentsComposeMask');
    if (mask) mask.classList.remove('show');
    momentsState.picked = [];
  }

  function renderMomentPicked() {
    var box = $id('momentComposePicked');
    if (!box) return;
    var html = '';
    momentsState.picked.forEach(function (src, i) {
      html += '<div class="moments-picked-tile"><img src="' + esc(src) + '" alt="">' +
        '<button class="moments-picked-x" type="button" data-picked-remove="' + i + '">×</button></div>';
    });
    if (momentsState.picked.length < 9) {
      html += '<button class="moments-picked-add" type="button" id="momentPickAdd">+</button>';
    }
    box.innerHTML = html;
  }

  function compressMomentFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解析失败')); };
        img.onload = function () {
          try {
            var size = 640;
            var side = Math.min(img.width || 0, img.height || 0);
            if (!side) { reject(new Error('图片尺寸无效')); return; }
            var canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            var ctx = canvas.getContext('2d');
            var sx = ((img.width || 0) - side) / 2;
            var sy = ((img.height || 0) - side) / 2;
            ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
            var quality = 0.72;
            var dataUrl = canvas.toDataURL('image/jpeg', quality);
            for (var attempt = 0; attempt < 7 && dataUrl.length > 90 * 1024; attempt++) {
              quality -= 0.08;
              if (quality < 0.2) quality = 0.2;
              dataUrl = canvas.toDataURL('image/jpeg', quality);
            }
            if (dataUrl.length > 90 * 1024) {
              var small = document.createElement('canvas');
              small.width = 480;
              small.height = 480;
              small.getContext('2d').drawImage(canvas, 0, 0, 480, 480);
              dataUrl = small.toDataURL('image/jpeg', 0.5);
            }
            resolve(dataUrl);
          } catch (e) { reject(e); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function handleMomentFiles(e) {
    var files = Array.prototype.slice.call((e.target && e.target.files) || []);
    if (!files.length) return;
    var room = Math.max(0, 9 - momentsState.picked.length);
    files = files.slice(0, room);
    if (!files.length) { showToast('最多选择 9 张图片'); return; }
    showToast('正在处理图片…');
    Promise.all(files.map(function (file) {
      return compressMomentFile(file).catch(function () { return null; });
    })).then(function (urls) {
      var added = 0;
      urls.forEach(function (url) {
        if (url && momentsState.picked.length < 9) { momentsState.picked.push(url); added++; }
      });
      if (e.target) e.target.value = '';
      renderMomentPicked();
      if (!added) showToast('图片处理失败，请换一张图片试试');
    });
  }

  function submitMomentCompose() {
    var input = $id('momentComposeInput');
    var send = $id('momentComposeSend');
    var content = input ? input.value.trim() : '';
    var images = (momentsState.picked || []).slice(0, 9);
    if (!content && !images.length) { showToast('写点内容或选择图片再发布'); return; }
    if (send && send.disabled) return;
    if (send) { send.disabled = true; send.textContent = '发布中…'; }
    chatApi('/api/chat/moments', { method: 'POST', body: { content: content, images: images } })
      .then(function () {
        closeMomentCompose();
        showToast('已发布到朋友圈');
        loadMoments();
      })
      .catch(function (err) {
        if (send) { send.disabled = false; send.textContent = '发布'; }
        showToast((err && err.message) || '发布失败，请稍后重试');
      });
  }

  /* ---------- SVIP 特权弹窗 / 等级中心 ---------- */
  function openSvipModal() {
    var mask = $id('svipMask');
    if (mask) mask.classList.add('show');
  }

  function closeSvipModal() {
    var mask = $id('svipMask');
    if (mask) mask.classList.remove('show');
  }

  function openLevelCenter(uid, name) {
    if (!state.auth || !state.auth.user) return;
    var target = uid || state.auth.user.id;
    state.levelUserId = target;
    state.levelName = name || displayName(target) || target;
    state.levelData = null;
    state.levelReqId++;
    var mask = $id('levelMask');
    if (mask) mask.classList.add('show');
    var badge = $id('levelBadge'); if (badge) badge.textContent = formatLevel(userLevel(target) || 1);
    var nameEl = $id('levelName'); if (nameEl) nameEl.textContent = state.levelName;
    var pointsEl = $id('levelPoints'); if (pointsEl) pointsEl.textContent = '累计 0 积分';
    var fill = $id('levelBarFill'); if (fill) fill.style.width = '0%';
    var progressText = $id('levelProgressText'); if (progressText) progressText.textContent = '加载中…';
    var content = $id('levelContent'); if (content) content.style.display = 'none';
    var loading = $id('levelLoading'); if (loading) { loading.style.display = ''; loading.textContent = '正在读取积分明细…'; }
    var svipInput = $id('levelSvipInput'); if (svipInput) svipInput.value = '';
    loadLevelSummary();
  }

  function closeLevelCenter() {
    state.levelReqId++;
    state.levelUserId = '';
    state.levelName = '';
    state.levelData = null;
    var mask = $id('levelMask');
    if (mask) mask.classList.remove('show');
  }

  function levelMilestonesText() {
    var milestones = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 50, 100, 200, 500, 999];
    return milestones.map(function (lv) {
      var need = (lv - 1) * LEVEL_STEP;
      if (lv >= LEVEL_MAX) return 'Lv999+  ·  累计 ' + need + ' 分（满级）';
      return 'Lv' + lv + '  ·  累计 ' + need + ' 分';
    }).join('\n');
  }

  function loadLevelSummary() {
    if (!state.auth) return;
    var uid = state.levelUserId;
    var reqId = ++state.levelReqId;
    var path = '/api/points/summary';
    if (uid) path += '?userId=' + encodeURIComponent(uid);
    var loading = $id('levelLoading');
    if (loading) { loading.style.display = ''; loading.textContent = '正在读取积分明细…'; }
    var progressText = $id('levelProgressText'); if (progressText) progressText.textContent = '加载中…';
    chatApi(path).then(function (json) {
      if (reqId !== state.levelReqId) return;
      if (!json || json.ok === false) throw new Error((json && json.message) || '读取失败');
      var data = json;
      if (!data.level && data.data && data.data.level) data = data.data;
      if (!data.level && data.summary && data.summary.level) data = data.summary;
      renderLevel(data);
    }).catch(function (err) {
      if (reqId !== state.levelReqId) return;
      var loadingEl2 = $id('levelLoading');
      if (loadingEl2) {
        loadingEl2.style.display = '';
        loadingEl2.textContent = '加载失败：' + ((err && err.message) || '请稍后再试') + '\n点击重试';
      }
      var pt = $id('levelProgressText'); if (pt) pt.textContent = '无法读取等级信息';
      var content = $id('levelContent'); if (content) content.style.display = 'none';
    });
  }

  function renderLevel(data) {
    if (!data) return;
    state.levelData = data;
    var isSelf = data.self === true || !!(state.auth && data.userId === state.auth.user.id);
    var level = Math.max(1, Number(data.level) || 1);
    var points = Math.max(0, Number(data.points) || 0);
    var levelLabel = data.levelLabel || formatLevel(level);
    var maxed = data.maxed != null ? !!data.maxed : level >= LEVEL_MAX;
    var inLevel = data.progressInLevel != null ? Number(data.progressInLevel) : (maxed ? 100 : points % LEVEL_STEP);
    if (isNaN(inLevel)) inLevel = 0;
    inLevel = Math.max(0, Math.min(LEVEL_STEP, inLevel));
    var toNext = Math.max(0, Number(data.pointsToNext) || 0);
    var nextLabel = data.nextLevelLabel || formatLevel(Math.min(LEVEL_MAX, level + 1));

    var badge = $id('levelBadge'); if (badge) badge.textContent = levelLabel;
    var nameEl = $id('levelName'); if (nameEl) nameEl.textContent = state.levelName || data.userId || '好朋友';
    var pointsEl = $id('levelPoints'); if (pointsEl) pointsEl.textContent = '累计 ' + points + ' 积分';
    var fill = $id('levelBarFill'); if (fill) fill.style.width = (maxed ? 100 : inLevel) + '%';
    var progressText = $id('levelProgressText');
    if (progressText) {
      progressText.textContent = maxed
        ? '已满级 ' + levelLabel + '，继续累计积分仍会保留'
        : '本级 ' + inLevel + ' / 100 分 · 还差 ' + toNext + ' 分升级 ' + nextLabel;
    }
    if (isSelf && state.auth && state.auth.user) {
      var selfId = state.auth.user.id;
      var selfP = Object.assign({}, state.profiles[selfId] || {});
      selfP.level = level;
      selfP.points = points;
      if (data.svip != null) selfP.svip = !!data.svip;
      state.profiles[selfId] = selfP;
      applyAccountCard();
      renderList();
    }

    /* 积分规则 */
    var rulesEl = $id('levelRules');
    if (rulesEl) {
      var rules = Array.isArray(data.rules) && data.rules.length ? data.rules : [
        { title: '每日有效登录', points: 1, limitText: '每日 1 次' },
        { title: '发送普通消息', points: 1, limitText: '每日最多 10 条' },
        { title: '照片 / 视频 / 语音', points: 2, limitText: '每日最多 20 分' },
        { title: '音视频通话', points: 1, limitText: '每日最多 180 秒' }
      ];
      rulesEl.innerHTML = rules.map(function (r) {
        return '<div class="level-rule-row"><span class="lr-title">' + esc(r.title || '积分行为') + '</span>' +
          '<span class="lr-limit">' + esc(r.limitText || '') + '</span>' +
          '<span class="lr-points">+' + (Number(r.points) || 0) + '</span></div>';
      }).join('');
    }
    var multEl = $id('levelMultiplier');
    if (multEl) {
      var x = Number(data.svipMultiplier) || 0;
      if (x > 1) {
        multEl.style.display = '';
        multEl.textContent = 'SVIP 积分速度 ×' + x + '，到账积分自动放大（每日次数上限不变）';
      } else multEl.style.display = 'none';
    }

    /* 今日进度（仅本人） */
    var todaySec = $id('levelTodaySection');
    var todayEl = $id('levelToday');
    var today = data.today;
    if (todaySec && todayEl) {
      if (!isSelf || !today) {
        todaySec.style.display = 'none';
      } else {
        todaySec.style.display = '';
        var rows = [
          ['今日已获得', (Number(today.earned) || 0) + ' 积分'],
          ['每日有效登录', (Number(today.loginUsed) || 0) + ' / ' + (Number(today.loginLimit) || 1)],
          ['普通消息', (Number(today.textUsed) || 0) + ' / ' + (Number(today.textLimit) || 10) + ' 条'],
          ['照片 / 视频 / 语音', (Number(today.mediaUsed) || 0) + ' / ' + (Number(today.mediaLimit) || 10) + ' 条'],
          ['音视频通话', (Number(today.callSecondsUsed) || 0) + ' / ' + (Number(today.callSecondsLimit) || 180) + ' 秒']
        ];
        todayEl.innerHTML = rows.map(function (r) {
          return '<div class="level-today-row"><span class="lt-left">' + esc(r[0]) + '</span><span class="lt-right">' + esc(r[1]) + '</span></div>';
        }).join('');
      }
    }

    /* SVIP 隐藏加积分（仅本人且服务端确认可加） */
    var svipSec = $id('levelSvipSection');
    var hidden = data.hiddenTask;
    var canSvipAdd = isSelf && !!data.canAddPoints && !!data.svip && hidden != null;
    if (svipSec) {
      svipSec.style.display = canSvipAdd ? '' : 'none';
      if (canSvipAdd) {
        var desc = $id('levelSvipDesc');
        if (desc) desc.textContent = hidden.description || '手动给自己加积分，不占每日获取上限。';
        var quick = $id('levelSvipQuick');
        if (quick) quick.textContent = '+' + (Number(hidden.quickAmount) || 100);
      }
    }

    var levelsEl = $id('levelLevels'); if (levelsEl) levelsEl.textContent = levelMilestonesText();

    /* 积分明细 */
    var logsEl = $id('levelLogs');
    if (logsEl) {
      if (!isSelf) {
        logsEl.innerHTML = '<div class="level-empty-tip">积分明细仅本人可见</div>';
      } else if (!Array.isArray(data.logs) || !data.logs.length) {
        logsEl.innerHTML = '<div class="level-empty-tip">还没有积分记录，发消息或登录后就会出现</div>';
      } else {
        logsEl.innerHTML = data.logs.map(function (log) {
          if (!log) return '';
          var ts = Number(log.createdAt) || 0;
          var dt = ts ? new Date(ts < 1e12 ? ts * 1000 : ts) : null;
          var timeText = '';
          if (dt && !isNaN(dt.getTime())) {
            timeText = ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2) + ' ' +
              ('0' + dt.getHours()).slice(-2) + ':' + ('0' + dt.getMinutes()).slice(-2);
          }
          var base = Number(log.basePoints) || 0;
          var delta = Number(log.delta) || 0;
          if (base > 0 && delta !== base) timeText += (timeText ? ' · ' : '') + '基础 ' + base;
          var gold = String(log.reasonCode || '') === 'svip_hidden';
          return '<div class="level-log-row"><div class="level-log-left">' +
            '<div class="level-log-reason">' + esc(log.reasonText || '积分变动') + '</div>' +
            '<div class="level-log-time">' + esc(timeText) + '</div></div>' +
            '<div class="level-log-delta' + (gold ? ' gold' : '') + '">' + (delta >= 0 ? '+' : '') + delta + '</div></div>';
        }).join('');
      }
    }

    var loading = $id('levelLoading'); if (loading) loading.style.display = 'none';
    var content = $id('levelContent'); if (content) content.style.display = '';
  }

  function submitSvipAdd(amount) {
    amount = Math.floor(Number(amount) || 0);
    if (amount < 1) { showToast('请输入大于 0 的积分数量'); return; }
    var quick = $id('levelSvipQuick');
    var addBtn = $id('levelSvipAdd');
    if (quick) quick.disabled = true;
    if (addBtn) addBtn.disabled = true;
    chatApi('/api/points/svip-add', { method: 'POST', body: { amount: amount } }).then(function (json) {
      if (quick) quick.disabled = false;
      if (addBtn) addBtn.disabled = false;
      var summary = json && (json.summary || (json.data && json.data.summary));
      var input = $id('levelSvipInput'); if (input) input.value = '';
      showToast('+' + amount + ' 积分已到账');
      if (summary) {
        if (summary.level || summary.points) syncSelfPoints(summary);
        renderLevel(Object.assign({}, state.levelData || {}, summary, { self: true }));
      } else {
        loadLevelSummary();
      }
    }).catch(function (err) {
      if (quick) quick.disabled = false;
      if (addBtn) addBtn.disabled = false;
      showToast((err && err.message) || '添加失败');
    });
  }

  /* ---------- 在线状态编辑 ---------- */
  function renderPresenceModal(draft) {
    var p = draft || state.presenceDraft || loadSelfPresence();
    state.presenceDraft = p;
    var cur = $id('presenceCurrent');
    if (cur) cur.textContent = formatSelfPresenceLine(p) + (p.showDevice && p.device ? ' · ' + p.device : '');
    Array.prototype.forEach.call(document.querySelectorAll('#presenceStatusRow .presence-status-btn'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-ps') === p.statusType);
    });
    var grid = $id('presenceMoodGrid');
    if (grid && !grid.dataset.built) {
      grid.dataset.built = '1';
      grid.innerHTML = MOOD_PRESETS.map(function (m) {
        return '<button class="presence-mood" type="button" data-mood="' + esc(m[1]) + '">' + m[0] + ' ' + esc(m[1]) + '</button>';
      }).join('');
    }
    if (grid) {
      Array.prototype.forEach.call(grid.querySelectorAll('.presence-mood'), function (b) {
        b.classList.toggle('active', b.getAttribute('data-mood') === p.mood);
      });
    }
    var cm = $id('presenceCustomMood'); if (cm && document.activeElement !== cm) cm.value = p.mood && !MOOD_PRESETS.some(function (m) { return m[1] === p.mood; }) ? p.mood : '';
    var sd = $id('presenceShowDevice'); if (sd) sd.checked = !!p.showDevice;
    var dev = $id('presenceDevice'); if (dev && document.activeElement !== dev) dev.value = p.device || '';
    var sn = $id('presenceShowNetwork'); if (sn) sn.checked = !!p.showNetwork;
    var net = $id('presenceNetwork'); if (net && document.activeElement !== net) net.value = p.network || '';
    var no = $id('presenceNotifyOnline'); if (no) no.checked = !!p.notifyOnline;
    var ns = $id('presenceNotifySound'); if (ns) ns.checked = !!p.notifySound;
    var nb = $id('presenceNotifyBanner'); if (nb) nb.checked = !!p.notifyBanner;
  }

  function openPresence() {
    state.presenceDraft = loadSelfPresence();
    renderPresenceModal(state.presenceDraft);
    var mask = $id('presenceMask');
    if (mask) mask.classList.add('show');
  }

  function closePresence() {
    state.presenceDraft = null;
    var mask = $id('presenceMask');
    if (mask) mask.classList.remove('show');
  }

  function applySelfPresenceUI() {
    if (!state.selfPresence) state.selfPresence = loadSelfPresence();
    var line = state.auth ? formatSelfPresenceLine(state.selfPresence) : '';
    if (acctPresence) acctPresence.textContent = line;
  }

  /* ---------- 通用输入/确认弹窗（替代不支持 window.prompt 的环境） ---------- */
  var inputDialogCb = null;
  function openInputDialog(title, placeholder, value, onOk, maxLength) {
    var mask = $id('inputMask');
    if (!mask) return;
    var t = $id('inputTitle'); if (t) t.textContent = title || '输入';
    var inp = $id('inputValue');
    if (inp) {
      inp.value = value || '';
      inp.placeholder = placeholder || '';
      inp.maxLength = Number(maxLength) > 0 ? Number(maxLength) : 60;
    }
    inputDialogCb = onOk || null;
    mask.classList.add('show');
    if (inp) setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) {} }, 30);
  }
  function closeInputDialog() {
    inputDialogCb = null;
    var mask = $id('inputMask'); if (mask) mask.classList.remove('show');
  }
  var confirmDialogCb = null;
  function openConfirmDialog(title, text, onOk, okText) {
    var mask = $id('confirmMask');
    if (!mask) return;
    var t = $id('confirmTitle'); if (t) t.textContent = title || '确认';
    var tx = $id('confirmText'); if (tx) tx.textContent = text || '';
    var ok = $id('confirmOk'); if (ok) ok.textContent = okText || '确定';
    confirmDialogCb = onOk || null;
    mask.classList.add('show');
  }
  function closeConfirmDialog() {
    confirmDialogCb = null;
    var mask = $id('confirmMask'); if (mask) mask.classList.remove('show');
  }

  /* ---------- 最近登录账号（快捷登录） ---------- */
  var AUTH_HISTORY_KEY = 'miao_pc_auth_history_v1';
  function loadAuthHistory() {
    try {
      var arr = JSON.parse(localStorage.getItem(AUTH_HISTORY_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter(function (x) { return x && x.user && x.user.id && x.token; }) : [];
    } catch (e) { return []; }
  }
  function saveAuthHistory(auth) {
    if (!auth || !auth.token || !auth.user || !auth.user.id) return;
    var list = loadAuthHistory().filter(function (x) { return x.user.id !== auth.user.id; });
    list.unshift({ token: auth.token, user: auth.user, savedAt: Date.now() });
    if (list.length > 5) list = list.slice(0, 5);
    try { localStorage.setItem(AUTH_HISTORY_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function renderRecentAccounts() {
    var el = $id('chatRecent');
    if (!el) return;
    var list = loadAuthHistory();
    if (!list.length) { el.style.display = 'none'; el.innerHTML = ''; return; }
    el.style.display = '';
    var html = '<div class="chat-recent-title">最近登录（点一下直接登录）</div>';
    html += list.map(function (item) {
      var u = item.user || {};
      var nm = u.nickname || u.visibleId || '成员';
      var avatar = u.avatar || DEFAULT_AVATAR;
      var initial = esc((nm || '?').trim().slice(0, 1).toUpperCase());
      var av = avatar
        ? '<span class="chat-recent-avatar"><img src="' + esc(avatar) + '" alt=""></span>'
        : '<span class="chat-recent-avatar">' + initial + '</span>';
      return '<button class="chat-recent-item" type="button" data-recent="' + esc(u.id) + '">' + av +
        '<span><span class="chat-recent-name">' + esc(nm) + '</span><span class="chat-recent-id"> · 账号 ' + esc(u.id) + '</span></span>' +
        '<span class="chat-recent-go">登录</span></button>';
    }).join('');
    el.innerHTML = html;
  }

  /* ---------- 事件绑定 ---------- */
  /* SVIP 徽章与等级徽章：全局面板内统一拦截（捕获阶段），避免同时触发进入聊天 */
  /* 消息列表里的徽章只做展示，不响应点击；聊天顶部/资料卡里的徽章仍可点开面板 */
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    if (target.closest('.chat-row')) return;
    var svipBadge = target.closest('[data-svip]');
    if (svipBadge) {
      e.preventDefault();
      e.stopPropagation();
      openSvipModal();
      return;
    }
    var lvBadge = target.closest('[data-level-uid]');
    if (lvBadge) {
      e.preventDefault();
      e.stopPropagation();
      var uid = lvBadge.getAttribute('data-level-uid');
      if (uid) openLevelCenter(uid, lvBadge.getAttribute('data-level-name') || '');
    }
  }, true);

  (function () {
    var svipMask = $id('svipMask');
    if (svipMask) svipMask.addEventListener('click', function (e) { if (e.target === svipMask) closeSvipModal(); });
    var svipClose = $id('svipClose');
    if (svipClose) svipClose.addEventListener('click', closeSvipModal);

    var levelMask = $id('levelMask');
    if (levelMask) levelMask.addEventListener('click', function (e) { if (e.target === levelMask) closeLevelCenter(); });
    var levelClose = $id('levelClose');
    if (levelClose) levelClose.addEventListener('click', closeLevelCenter);
    var levelLoading = $id('levelLoading');
    if (levelLoading) levelLoading.addEventListener('click', function () { loadLevelSummary(); });
    var svipQuick = $id('levelSvipQuick');
    if (svipQuick) svipQuick.addEventListener('click', function () {
      var hidden = state.levelData && state.levelData.hiddenTask;
      submitSvipAdd((hidden && Number(hidden.quickAmount)) || 100);
    });
    var svipAdd = $id('levelSvipAdd');
    if (svipAdd) svipAdd.addEventListener('click', function () {
      var input = $id('levelSvipInput');
      submitSvipAdd(input ? input.value : 0);
    });
    var svipInput = $id('levelSvipInput');
    if (svipInput) svipInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var v = svipInput.value; submitSvipAdd(v); }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (svipMask && svipMask.classList.contains('show')) { closeSvipModal(); return; }
      if (levelMask && levelMask.classList.contains('show')) closeLevelCenter();
    });
  })();

  loginBtn.addEventListener('click', doInviteLogin);
  loginCode.addEventListener('keydown', function (e) { if (e.key === 'Enter') doInviteLogin(); });

  /* 消息页顶部小 Tab：消息 / 好友 */
  (function () {
    var tabsEl = document.querySelector('.chat-sub-tabs');
    if (!tabsEl) return;
    tabsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.chat-sub-tab');
      if (!btn) return;
      var tab = btn.getAttribute('data-ctab') || 'messages';
      state.listTab = tab;
      Array.prototype.forEach.call(tabsEl.querySelectorAll('.chat-sub-tab'), function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderList();
    });
  })();

  if (messagesEl) messagesEl.addEventListener('click', function (e) {
    var timeToggle = e.target.closest('.chat-time-toggle');
    if (timeToggle) {
      e.preventDefault();
      e.stopPropagation();
      toggleChatTimeStyle();
      return;
    }
    var av = e.target.closest('.chat-msg-avatar');
    if (!av) return;
    var uid = av.getAttribute('data-uid');
    if (uid) openProfile(uid, av);
  });

  listEl.addEventListener('click', function (e) {
    var manageBtn = e.target.closest('[data-manage]');
    if (manageBtn) {
      e.stopPropagation();
      openFriendManage(manageBtn.getAttribute('data-manage'));
      return;
    }
    var restoreBtn = e.target.closest('[data-restore]');
    if (restoreBtn) {
      e.stopPropagation();
      var rid = restoreBtn.getAttribute('data-restore');
      restoreBtn.disabled = true;
      saveFriendSetting(rid, { action: 'restore' }).then(function () {
        showToast('已恢复好友');
      }).catch(function (err) {
        restoreBtn.disabled = false;
        showToast((err && err.message) || '恢复失败');
      });
      return;
    }
    var codeGet = e.target.closest('.friend-code-get');
    if (codeGet) {
      e.stopPropagation();
      codeGet.disabled = true;
      loadFriendCode();
      return;
    }
    var codeCopy = e.target.closest('.friend-code-copy');
    if (codeCopy) {
      e.stopPropagation();
      copyText(codeCopy.getAttribute('data-code') || state.friendCode);
      return;
    }
    var row = e.target.closest('.chat-row');
    if (!row) return;
    var peer = row.getAttribute('data-peer');
    if (!peer || isDeletedFriend(peer)) return;
    openThread(peer);
  });

  /* 好友管理弹窗 */
  (function () {
    var mask = $id('friendManageMask');
    if (!mask) return;
    mask.addEventListener('click', function (e) { if (e.target === mask) closeFriendManage(); });
    var closeBtn = $id('fmClose');
    if (closeBtn) closeBtn.addEventListener('click', closeFriendManage);

    function withBusy(btn, fn) {
      if (btn) btn.disabled = true;
      return fn().catch(function (err) {
        showToast((err && err.message) || '操作失败，请稍后重试');
      }).then(function () {
        if (btn) btn.disabled = false;
      });
    }

    var saveRemarkBtn = $id('fmSaveRemark');
    if (saveRemarkBtn) saveRemarkBtn.addEventListener('click', function () {
      var peer = state.managePeer;
      var input = $id('fmRemark');
      if (!peer || !input) return;
      var remark = input.value.trim();
      withBusy(saveRemarkBtn, function () {
        return saveFriendSetting(peer, { action: 'remark', remark: remark }).then(function () {
          showToast(remark ? '备注已保存' : '备注已清除');
          renderFriendManage();
        });
      });
    });

    function bindPrivacy(id) {
      var el = $id(id);
      if (!el) return;
      el.addEventListener('change', function () {
        var peer = state.managePeer;
        if (!peer) return;
        var hp = $id('fmHidePhotos'), hb = $id('fmHideBio'), hl = $id('fmHideLevel');
        saveFriendSetting(peer, {
          action: 'privacy',
          hidePhotos: !!(hp && hp.checked),
          hideBio: !!(hb && hb.checked),
          hideLevel: !!(hl && hl.checked)
        }).then(function () { showToast('隐私设置已更新'); }).catch(function (err) {
          showToast((err && err.message) || '保存失败');
          renderFriendManage();
        });
      });
    }
    bindPrivacy('fmHidePhotos'); bindPrivacy('fmHideBio'); bindPrivacy('fmHideLevel');

    var muteEl = $id('fmMuted');
    if (muteEl) muteEl.addEventListener('change', function () {
      var peer = state.managePeer;
      if (!peer) return;
      saveFriendSetting(peer, { action: 'mute', muted: !!muteEl.checked }).then(function () {
        showToast(muteEl.checked ? '已开启消息免打扰' : '已关闭消息免打扰');
      }).catch(function (err) {
        showToast((err && err.message) || '保存失败');
        renderFriendManage();
      });
    });

    var blockEl = $id('fmBlocked');
    if (blockEl) blockEl.addEventListener('change', function () {
      var peer = state.managePeer;
      if (!peer) return;
      saveFriendSetting(peer, { action: 'block', blocked: !!blockEl.checked }).then(function () {
        showToast(blockEl.checked ? '已加入黑名单' : '已移出黑名单');
      }).catch(function (err) {
        showToast((err && err.message) || '保存失败');
        renderFriendManage();
      });
    });

    var delBtn = $id('fmDelete');
    if (delBtn) delBtn.addEventListener('click', function () {
      var peer = state.managePeer;
      if (!peer) return;
      delBtn.disabled = true;
      saveFriendSetting(peer, { action: 'delete' }).then(function () {
        if (state.peerId === peer) closeThread();
        closeFriendManage();
        showToast('已删除好友，可在好友页底部恢复');
      }).catch(function (err) {
        delBtn.disabled = false;
        showToast((err && err.message) || '删除失败');
      });
    });
  })();

  /* 个人主页弹窗 */
  (function () {
    var mask = $id('profileMask');
    if (!mask) return;
    mask.addEventListener('click', function (e) { if (e.target === mask) closeProfile(); });
    var closeBtn = $id('profileClose');
    if (closeBtn) closeBtn.addEventListener('click', closeProfile);
    var momentsBtn = $id('profileMomentsBtn');
    if (momentsBtn) momentsBtn.addEventListener('click', openMomentsFromProfile);
    var remarkRow = $id('profileRemarkRow');
    if (remarkRow) remarkRow.addEventListener('click', function () {
      var uid = state.profileUserId;
      if (!uid || isSelfProfileOpen()) return;
      var fs = (state.friendSettings && state.friendSettings[uid]) || {};
      openInputDialog('修改备注', '最多 20 个字，留空可清除备注', fs.remark || '', function (val) {
        var remark = String(val || '').trim().slice(0, 20);
        saveFriendSetting(uid, { action: 'remark', remark: remark }).then(function () {
          showToast(remark ? '备注已保存' : '备注已清除');
          if (state.profileData) renderProfile(state.profileData);
        }).catch(function (err) {
          showToast((err && err.message) || '备注保存失败');
        });
      }, 20);
    });
    var shareBtn = $id('profileShareBtn');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      var uid = state.profileUserId || '';
      var d = state.profileData || {};
      var name = d.nickname || displayName(uid) || '';
      var vid = d.visibleId || visibleIdOf(uid) || '';
      var text = '喵喵酱名片\n名字：' + name + (vid ? '\n可见 ID：' + vid : '');
      function done() { showToast('名片已复制，可以粘贴发给好友'); }
      function fallback() {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus(); ta.select();
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          if (ok) done(); else showToast('复制失败，请手动记下可见 ID');
        } catch (e) { showToast('复制失败，请手动记下可见 ID'); }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
      else fallback();
    });
    var callBtn = $id('profileCallBtn');
    if (callBtn) callBtn.addEventListener('click', function () {
      showToast('电脑版暂未接入音视频通话，请先在手机版使用');
    });
    var msgBtn = $id('profileMessageBtn');
    if (msgBtn) msgBtn.addEventListener('click', function () {
      var uid = state.profileUserId;
      var selfId = state.auth && state.auth.user && state.auth.user.id;
      if (!uid) return;
      if (uid === selfId) {
        closeProfile();
        if (state.peerId) {
          setTimeout(function () { var inp = $id('chatInput'); if (inp) { try { inp.focus(); } catch (e) {} } }, 0);
        } else {
          showToast('先在左侧选择一位好友开始聊天');
        }
        return;
      }
      var needOpen = state.peerId !== uid;
      closeProfile();
      if (needOpen) openThread(uid);
      setTimeout(function () {
        var inp = $id('chatInput');
        if (inp) { try { inp.focus(); } catch (e) {} }
      }, needOpen ? 120 : 0);
    });
    bindMomentsEvents();
    var editBioBtn = $id('profileEditBio');
    if (editBioBtn) editBioBtn.addEventListener('click', function () {
      var editor = $id('profileBioEditor');
      var input = $id('profileBioInput');
      if (!editor || !input) return;
      input.value = (state.profileData && state.profileData.bio) || '';
      editor.style.display = '';
      try { input.focus(); } catch (e) {}
    });
    var bioCancel = $id('profileBioCancel');
    if (bioCancel) bioCancel.addEventListener('click', function () {
      var editor = $id('profileBioEditor');
      if (editor) editor.style.display = 'none';
    });
    var bioSave = $id('profileBioSave');
    if (bioSave) bioSave.addEventListener('click', function () {
      var input = $id('profileBioInput');
      var bio = input ? input.value.trim().slice(0, 60) : '';
      bioSave.disabled = true;
      chatApi('/api/chat/profile', { method: 'POST', body: { bio: bio } }).then(function () {
        if (state.profileData) state.profileData.bio = bio;
        var editor = $id('profileBioEditor');
        if (editor) editor.style.display = 'none';
        showToast('个性签名已保存');
        refreshMembers().catch(function () {});
        renderProfile(state.profileData);
      }).catch(function (err) {
        showToast((err && err.message) || '保存失败');
      }).then(function () { bioSave.disabled = false; });
    });
    var ipRefresh = $id('profileIpRefresh');
    if (ipRefresh) ipRefresh.addEventListener('click', function () {
      ipRefresh.disabled = true;
      chatApi('/api/chat/profile/ip', { method: 'POST', body: { action: 'refresh' } }).then(function (json) {
        if (state.profileData) state.profileData.ipLocation = json.ipLocation || state.profileData.ipLocation;
        var ip = $id('profileIp'); if (ip) ip.textContent = (json && json.ipLocation) || '未知';
        showToast('IP 属地已刷新');
      }).catch(function (err) {
        showToast((err && err.message) || '获取失败，请手动选择');
      }).then(function () { ipRefresh.disabled = false; });
    });
    var ipManual = $id('profileIpManual');
    if (ipManual) ipManual.addEventListener('click', function () {
      var cur = (state.profileData && state.profileData.ipLocation) || '';
      openInputDialog('更改 IP 属地', '例如：河南 郑州', cur, function (loc) {
        if (!loc) { showToast('请输入有效的 IP 属地'); return; }
        chatApi('/api/chat/profile/ip', { method: 'POST', body: { action: 'set', location: loc } }).then(function (json) {
          if (state.profileData) state.profileData.ipLocation = json.ipLocation || loc;
          var ip = $id('profileIp'); if (ip) ip.textContent = (json && json.ipLocation) || loc;
          showToast('IP 属地已更新');
          refreshMembers().catch(function () {});
        }).catch(function (err) { showToast((err && err.message) || '保存失败'); });
      });
    });
    var profileBusy = false;
    var editMask = $id('profileEditMask');
    var editDraft = null;
    var avatarPickerDraft = false;
    var avatarInput = $id('profileAvatarInput');
    var editAvatarBtn = $id('profileEditAvatar');
    var profileAvatarEl = $id('profileAvatar');
    var avatarPickerMask = $id('avatarPickerMask');
    var avatarPresetGrid = $id('avatarPresetGrid');
    function currentSelfAvatar() {
      if (avatarPickerDraft && editDraft) return editDraft.avatar || '';
      return (state.profileData && state.profileData.avatar) ||
        (state.auth && state.auth.user && state.auth.user.avatar) || '';
    }
    function setAvatarBusy(busy) {
      profileBusy = !!busy;
      if (editAvatarBtn) {
        editAvatarBtn.disabled = !!busy;
        editAvatarBtn.textContent = busy ? '保存中…' : '更换头像';
      }
    }
    function closeAvatarPicker() {
      if (avatarPickerMask) avatarPickerMask.classList.remove('show');
    }
    function renderAvatarPresetGrid() {
      if (!avatarPresetGrid) return;
      var presets = Array.isArray(window.MIAO_PRESET_AVATARS) ? window.MIAO_PRESET_AVATARS : [];
      var cur = currentSelfAvatar();
      var html = presets.map(function (src, i) {
        var selected = cur && cur === src;
        return '<button class="avatar-preset-item' + (selected ? ' selected' : '') + '" type="button" data-avatar-preset="' + i + '" title="预设头像 ' + (i + 1) + '">' +
          '<img src="' + src + '" alt="预设头像 ' + (i + 1) + '"></button>';
      }).join('');
      avatarPresetGrid.innerHTML = html || '<div class="profile-text muted" style="grid-column:1/-1;text-align:center">暂无预设头像</div>';
    }
    function openAvatarPicker(draftMode) {
      if ((!draftMode && !isSelfProfileOpen()) || profileBusy) return;
      avatarPickerDraft = !!draftMode;
      renderAvatarPresetGrid();
      if (avatarPickerMask) avatarPickerMask.classList.add('show');
    }
    function saveSelectedAvatar(dataUrl) {
      if (!dataUrl || profileBusy) return;
      var prevAvatar = state.profileData && state.profileData.avatar;
      setAvatarBusy(true);
      if (state.profileData) {
        state.profileData.avatar = dataUrl;
        renderProfile(state.profileData);
      }
      saveSelfProfile({ avatar: dataUrl }, '头像已更换').catch(function (err) {
        if (state.profileData) {
          state.profileData.avatar = prevAvatar;
          renderProfile(state.profileData);
        }
        showToast((err && err.message) || '头像修改失败');
      }).then(function () { setAvatarBusy(false); });
    }
    function pickProfileAvatar() {
      if (!isSelfProfileOpen() || profileBusy) return;
      openAvatarPicker(false);
    }
    if (editAvatarBtn) editAvatarBtn.addEventListener('click', pickProfileAvatar);
    if (profileAvatarEl) profileAvatarEl.addEventListener('click', function () {
      if (isSelfProfileOpen()) pickProfileAvatar();
    });
    if (avatarPickerMask) avatarPickerMask.addEventListener('click', function (e) {
      if (e.target === avatarPickerMask) { avatarPickerDraft = false; closeAvatarPicker(); }
    });
    var avatarPickerClose = $id('avatarPickerClose');
    if (avatarPickerClose) avatarPickerClose.addEventListener('click', function () { avatarPickerDraft = false; closeAvatarPicker(); });
    if (avatarPresetGrid) avatarPresetGrid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-avatar-preset]');
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-avatar-preset'));
      var presets = Array.isArray(window.MIAO_PRESET_AVATARS) ? window.MIAO_PRESET_AVATARS : [];
      var picked = presets[idx];
      if (!picked || profileBusy) return;
      var wasDraft = avatarPickerDraft;
      avatarPickerDraft = false;
      closeAvatarPicker();
      if (wasDraft && editDraft) {
        editDraft.avatar = picked;
        renderEditAvatarPreview();
        return;
      }
      saveSelectedAvatar(picked);
    });
    var avatarUploadBtn = $id('avatarUploadFromPicker');
    if (avatarUploadBtn) avatarUploadBtn.addEventListener('click', function () {
      if (profileBusy || !avatarInput || (!isSelfProfileOpen() && !avatarPickerDraft)) return;
      var wasDraft = avatarPickerDraft;
      avatarPickerDraft = false;
      closeAvatarPicker();
      avatarInput.value = '';
      avatarInput.dataset.draft = wasDraft ? '1' : '';
      avatarInput.click();
    });
    if (avatarInput) avatarInput.addEventListener('change', function () {
      var file = avatarInput.files && avatarInput.files[0];
      var isDraft = avatarInput.dataset.draft === '1';
      avatarInput.dataset.draft = '';
      avatarInput.value = '';
      if (!file || profileBusy || (!isSelfProfileOpen() && !isDraft)) return;
      setAvatarBusy(true);
      compressProfileAvatarFile(file).then(function (dataUrl) {
        if (isDraft) {
          if (editDraft) {
            editDraft.avatar = dataUrl;
            renderEditAvatarPreview();
          }
          setAvatarBusy(false);
          return;
        }
        if (!isSelfProfileOpen()) { setAvatarBusy(false); return; }
        var prevAvatar = state.profileData && state.profileData.avatar;
        if (state.profileData) {
          state.profileData.avatar = dataUrl;
          renderProfile(state.profileData);
        }
        return saveSelfProfile({ avatar: dataUrl }, '头像已更换').catch(function (err) {
          if (state.profileData) {
            state.profileData.avatar = prevAvatar;
            renderProfile(state.profileData);
          }
          showToast((err && err.message) || '头像修改失败');
        }).then(function () { setAvatarBusy(false); });
      }).catch(function (err) {
        setAvatarBusy(false);
        showToast((err && err.message) || '头像修改失败');
      });
    });
    var PE_COUNTRIES = ['中国', '中国香港', '中国澳门', '中国台湾', '日本', '韩国', '新加坡', '马来西亚', '美国', '英国', '加拿大', '澳大利亚', '其他国家'];
    var PE_PROVINCES = ['北京市', '天津市', '河北省', '山西省', '内蒙古自治区', '辽宁省', '吉林省', '黑龙江省', '上海市', '江苏省', '浙江省', '安徽省', '福建省', '江西省', '山东省', '河南省', '湖北省', '湖南省', '广东省', '广西壮族自治区', '海南省', '重庆市', '四川省', '贵州省', '云南省', '西藏自治区', '陕西省', '甘肃省', '青海省', '宁夏回族自治区', '新疆维吾尔自治区', '台湾省', '香港特别行政区', '澳门特别行政区'];
    function setPeSelectOptions(sel, list, value) {
      if (!sel) return;
      var html = '<option value="">请选择</option>' + list.map(function (v) {
        return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
      }).join('');
      if (value && list.indexOf(value) === -1) html += '<option value="' + esc(value) + '">' + esc(value) + '</option>';
      sel.innerHTML = html;
      sel.value = value || '';
    }
    function setPeCount(id, value, max) {
      var el = $id(id);
      if (el) el.textContent = Array.from(String(value || '')).length + '/' + max;
    }
    function updateEditProfileCounts() {
      var n = $id('peNickname'), b = $id('peBio'), v = $id('peVisibleId');
      setPeCount('peNicknameCount', n ? n.value : '', 12);
      setPeCount('peBioCount', b ? b.value : '', 60);
      setPeCount('peVisibleIdCount', v ? v.value : '', 6);
    }
    function renderEditAvatarPreview() {
      var el = $id('peAvatar');
      if (!el) return;
      var name = editDraft && editDraft.nickname ? editDraft.nickname : '我';
      profileAvatarHtml((editDraft && editDraft.avatar) || '', name, el);
    }
    function openEditProfileModal() {
      if (!state.auth || !state.auth.user) return;
      var me = state.auth.user.id;
      var d = (state.profileData && state.profileData.userId === me) ? state.profileData : (state.profiles && state.profiles[me]) || {};
      editDraft = {
        avatar: d.avatar || state.auth.user.avatar || getAvatar(me) || '',
        nickname: d.nickname || state.auth.user.nickname || '',
        bio: d.bio || '',
        visibleId: String(d.visibleId || state.auth.user.visibleId || visibleIdOf(me) || '').trim().toUpperCase(),
        gender: d.gender || '',
        birthday: d.birthday || '',
        country: d.country || '',
        province: d.province || '',
        city: d.city || ''
      };
      closeProfile();
      var nick = $id('peNickname'), bio = $id('peBio'), vid = $id('peVisibleId');
      var gender = $id('peGender'), birthday = $id('peBirthday'), city = $id('peCity');
      if (nick) nick.value = editDraft.nickname;
      if (bio) bio.value = editDraft.bio;
      if (vid) vid.value = editDraft.visibleId;
      if (gender) gender.value = editDraft.gender;
      if (birthday) birthday.value = editDraft.birthday;
      if (city) city.value = editDraft.city;
      setPeSelectOptions($id('peCountry'), PE_COUNTRIES, editDraft.country);
      setPeSelectOptions($id('peProvince'), PE_PROVINCES, editDraft.province);
      renderEditAvatarPreview();
      updateEditProfileCounts();
      if (editMask) editMask.classList.add('show');
    }
    function closeEditProfileModal() {
      editDraft = null;
      avatarPickerDraft = false;
      if (editMask) editMask.classList.remove('show');
      if (avatarPickerMask) avatarPickerMask.classList.remove('show');
    }
    function saveEditProfileModal() {
      if (!editDraft || profileBusy) return;
      var nickEl = $id('peNickname'), bioEl = $id('peBio'), vidEl = $id('peVisibleId');
      var genderEl = $id('peGender'), birthdayEl = $id('peBirthday');
      var countryEl = $id('peCountry'), provinceEl = $id('peProvince'), cityEl = $id('peCity');
      var nickname = String(nickEl ? nickEl.value : '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
      if (!nickname) { showToast('昵称不能为空'); return; }
      if (Array.from(nickname).length > 12) { showToast('昵称最多 12 个字'); return; }
      var vid = String(vidEl ? vidEl.value : '').trim().toUpperCase();
      if (!vid && editDraft.visibleId) { showToast('可见 ID 不能为空'); return; }
      if (vid && !/^[A-Z0-9]{6}$/.test(vid)) { showToast('可见 ID 需为 6 位字母或数字'); return; }
      var birthday = String(birthdayEl ? birthdayEl.value : '').trim();
      if (birthday && !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) { showToast('生日格式不正确'); return; }
      var patch = {
        nickname: nickname,
        bio: String(bioEl ? bioEl.value : '').trim().slice(0, 60),
        gender: String(genderEl ? genderEl.value : ''),
        birthday: birthday,
        country: String(countryEl ? countryEl.value : ''),
        province: String(provinceEl ? provinceEl.value : ''),
        city: String(cityEl ? cityEl.value : '').trim().slice(0, 20)
      };
      if (vid) patch.visibleId = vid;
      if (editDraft.avatar && /^data:image\//.test(editDraft.avatar)) patch.avatar = editDraft.avatar;
      var saveBtn = $id('peSave');
      if (saveBtn) saveBtn.disabled = true;
      profileBusy = true;
      saveSelfProfile(patch, '资料已保存').then(function () {
        profileBusy = false;
        if (saveBtn) saveBtn.disabled = false;
        closeEditProfileModal();
      }).catch(function (err) {
        profileBusy = false;
        if (saveBtn) saveBtn.disabled = false;
        showToast((err && err.message) || '保存失败');
      });
    }
    (function bindEditProfileModal() {
      var openBtn = $id('profileEditBtn');
      if (openBtn) openBtn.addEventListener('click', openEditProfileModal);
      if (editMask) editMask.addEventListener('click', function (e) { if (e.target === editMask) closeEditProfileModal(); });
      var peClose = $id('peClose'); if (peClose) peClose.addEventListener('click', closeEditProfileModal);
      var peCancel = $id('peCancel'); if (peCancel) peCancel.addEventListener('click', closeEditProfileModal);
      var peSave = $id('peSave'); if (peSave) peSave.addEventListener('click', saveEditProfileModal);
      var peAvatar = $id('peAvatar');
      if (peAvatar) peAvatar.addEventListener('click', function () {
        if (!editDraft || profileBusy) return;
        openAvatarPicker(true);
      });
      var peNickname = $id('peNickname');
      if (peNickname) peNickname.addEventListener('input', updateEditProfileCounts);
      var peBio = $id('peBio');
      if (peBio) peBio.addEventListener('input', updateEditProfileCounts);
      var peVisibleId = $id('peVisibleId');
      if (peVisibleId) peVisibleId.addEventListener('input', function () {
        var pos = peVisibleId.selectionStart;
        peVisibleId.value = peVisibleId.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        try { peVisibleId.setSelectionRange(Math.min(pos, peVisibleId.value.length), Math.min(pos, peVisibleId.value.length)); } catch (e) {}
        updateEditProfileCounts();
      });
    })();

    function editNickname() {
      if (!isSelfProfileOpen() || profileBusy) return;
      var current = (state.profileData && state.profileData.nickname) || ((state.auth && state.auth.user && state.auth.user.nickname) || '');
      openInputDialog('修改昵称', '最多 12 个字', current, function (val) {
        var name = String(val || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
        if (!name) { showToast('昵称不能为空'); return; }
        if (Array.from(name).length > 12) { showToast('昵称最多 12 个字'); return; }
        if (name === current) return;
        if (profileBusy) return;
        profileBusy = true;
        saveSelfProfile({ nickname: name }, '昵称已修改').catch(function (err) {
          showToast((err && err.message) || '昵称修改失败');
        }).then(function () { profileBusy = false; });
      }, 12);
    }
    var editNameBtn = $id('profileEditName');
    if (editNameBtn) editNameBtn.addEventListener('click', editNickname);
    var profileNameEl = $id('profileName');
    if (profileNameEl) profileNameEl.addEventListener('click', function () {
      if (isSelfProfileOpen()) openEditProfileModal();
    });
    var editVisibleIdBtn = $id('profileEditVisibleId');
    if (editVisibleIdBtn) editVisibleIdBtn.addEventListener('click', function () {
      if (!isSelfProfileOpen() || profileBusy) return;
      var myId = state.auth && state.auth.user ? state.auth.user.id : state.profileUserId;
      var current = String((state.profileData && state.profileData.visibleId) || visibleIdOf(myId) || '').trim().toUpperCase();
      openInputDialog('修改可见 ID', '6 位字母或数字，普通账号每天 1 次，SVIP 不限次数', current, function (val) {
        var vid = String(val || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(vid)) { showToast('可见 ID 需为 6 位字母或数字'); return; }
        if (vid === current) return;
        if (profileBusy) return;
        profileBusy = true;
        saveSelfProfile({ visibleId: vid }, '可见 ID 已修改').catch(function (err) {
          showToast((err && err.message) || '可见 ID 修改失败');
        }).then(function () { profileBusy = false; });
      }, 6);
    });
    var likeBtn = $id('profileLikeBtn');
    if (likeBtn) likeBtn.addEventListener('click', function () {
      var uid = state.profileUserId;
      if (!uid || likeBtn.disabled) return;
      likeBtn.disabled = true;
      chatApi('/api/chat/like', { method: 'POST', body: { toUserId: uid } }).then(function (json) {
        if (state.profileData) {
          state.profileData.likedToday = true;
          if (json && typeof json.likes === 'number') state.profileData.likes = json.likes;
          if (json && typeof json.points === 'number') state.profileData.points = json.points;
          if (json && typeof json.level === 'number') state.profileData.level = json.level;
        }
        renderProfile(state.profileData);
        showToast((json && json.message) || '已点赞');
      }).catch(function (err) {
        likeBtn.disabled = false;
        showToast((err && err.message) || '点赞失败');
      });
    });
  })();

  /* 在线状态弹窗 */
  (function () {
    var mask = $id('presenceMask');
    if (!mask) return;
    mask.addEventListener('click', function (e) { if (e.target === mask) closePresence(); });
    var closeBtn = $id('presenceClose');
    if (closeBtn) closeBtn.addEventListener('click', closePresence);
    var rowEl = $id('presenceStatusRow');
    if (rowEl) rowEl.addEventListener('click', function (e) {
      var b = e.target.closest('.presence-status-btn');
      if (!b || !state.presenceDraft) return;
      state.presenceDraft.statusType = b.getAttribute('data-ps') || 'online';
      renderPresenceModal(state.presenceDraft);
    });
    var grid = $id('presenceMoodGrid');
    if (grid) grid.addEventListener('click', function (e) {
      var b = e.target.closest('.presence-mood');
      if (!b || !state.presenceDraft) return;
      var mood = b.getAttribute('data-mood') || '';
      state.presenceDraft.mood = (state.presenceDraft.mood === mood) ? '' : mood;
      var cm = $id('presenceCustomMood'); if (cm) cm.value = '';
      renderPresenceModal(state.presenceDraft);
    });
    var customSave = $id('presenceCustomSave');
    if (customSave) customSave.addEventListener('click', function () {
      if (!state.presenceDraft) return;
      var cm = $id('presenceCustomMood');
      var val = cm ? cm.value.trim().slice(0, 16) : '';
      if (!val) { showToast('请输入在线文字'); return; }
      state.presenceDraft.mood = val;
      renderPresenceModal(state.presenceDraft);
      showToast('已选择自定义在线文字');
    });
    var saveBtn = $id('presenceSave');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      if (!state.presenceDraft) return;
      var p = state.presenceDraft;
      var dev = $id('presenceDevice'); if (dev) p.device = dev.value.trim().slice(0, 28) || '电脑在线';
      var net = $id('presenceNetwork'); if (net) p.network = net.value.trim().slice(0, 12) || 'Wi-Fi';
      var sd = $id('presenceShowDevice'); p.showDevice = sd ? !!sd.checked : true;
      var sn = $id('presenceShowNetwork'); p.showNetwork = sn ? !!sn.checked : true;
      var no = $id('presenceNotifyOnline'); p.notifyOnline = no ? !!no.checked : true;
      var ns = $id('presenceNotifySound'); p.notifySound = ns ? !!ns.checked : true;
      var nb = $id('presenceNotifyBanner'); p.notifyBanner = nb ? !!nb.checked : true;
      saveSelfPresence(p);
      if (state.auth && state.auth.user) {
        state.userStatuses[state.auth.user.id] = { statusType: 1, customStatus: encodePresence(p) };
      }
      pushSelfPresence();
      applySelfPresenceUI();
      closePresence();
      showToast('在线状态已保存');
    });
  })();

  /* 通用输入 / 确认弹窗 & 最近登录快捷登录 */
  (function () {
    var inputMask = $id('inputMask');
    function submitInput() {
      var inp = $id('inputValue');
      var val = inp ? inp.value.trim() : '';
      var cb = inputDialogCb;
      closeInputDialog();
      if (cb) cb(val);
    }
    if (inputMask) {
      inputMask.addEventListener('click', function (e) { if (e.target === inputMask) closeInputDialog(); });
      var ic = $id('inputClose'); if (ic) ic.addEventListener('click', closeInputDialog);
      var ica = $id('inputCancel'); if (ica) ica.addEventListener('click', closeInputDialog);
      var iok = $id('inputOk'); if (iok) iok.addEventListener('click', submitInput);
      var iv = $id('inputValue');
      if (iv) iv.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitInput(); } });
    }
    var confirmMask = $id('confirmMask');
    if (confirmMask) {
      confirmMask.addEventListener('click', function (e) { if (e.target === confirmMask) closeConfirmDialog(); });
      var cc = $id('confirmClose'); if (cc) cc.addEventListener('click', closeConfirmDialog);
      var cca = $id('confirmCancel'); if (cca) cca.addEventListener('click', closeConfirmDialog);
      var cok = $id('confirmOk'); if (cok) cok.addEventListener('click', function () {
        var cb = confirmDialogCb;
        closeConfirmDialog();
        if (cb) cb();
      });
    }
    var recentEl = $id('chatRecent');
    if (recentEl) recentEl.addEventListener('click', function (e) {
      var item = e.target.closest('[data-recent]');
      if (!item) return;
      var uid = item.getAttribute('data-recent');
      var rec = loadAuthHistory().filter(function (x) { return x.user && x.user.id === uid; })[0];
      if (!rec) { renderRecentAccounts(); return; }
      state.auth = { token: rec.token, user: rec.user };
      saveAuth();
      showLoginMsg('', false);
      showLoadingView('正在连接消息服务…');
      connectChat();
    });
  })();

  /* 点击头像进入个人主页；点状态改在线状态；未登录则打开登录 */
  var acctCardEl = $id('acctCard');
  var acctMenuEl = $id('acctMenu');
  if (acctCardEl) {
    acctCardEl.addEventListener('click', function (e) {
      if (e.target.closest('#acctPresence')) {
        e.stopPropagation();
        if (state.auth) openPresence();
        return;
      }
      e.stopPropagation();
      if (!state.auth) {
        if (window.__setMainView) window.__setMainView('chat');
        showLoginView();
        return;
      }
      openProfile(state.auth.user.id, acctCardEl);
    });
  }
  if (threadHead) {
    threadHead.style.cursor = 'pointer';
    threadHead.addEventListener('click', function () {
      if (state.peerId) openProfile(state.peerId, threadHead);
    });
  }
  var refreshBtnEl = $id('chatRefreshBtn');
  if (refreshBtnEl) {
    refreshBtnEl.addEventListener('click', function () {
      if (!state.connected) return;
      state.membersRetry = 0;
      Promise.all([refreshMembers().catch(function () {}), refreshConversations().catch(function () {})])
        .then(function () { showToast('已刷新'); });
    });
  }

  function doLogout() {
    var sdk = state.sdk;
    stopPresenceLoop();
    if (state.auth && state.auth.token) {
      chatApi('/api/presence/heartbeat', { method: 'POST', body: { offline: true } }).catch(function () {});
    }
    if (acctMenuEl) acctMenuEl.classList.remove('open');
    closeProfile();
    closePresence();
    closeFriendManage();
    stopReadPoll();
    if (state.membersTimer) { clearTimeout(state.membersTimer); state.membersTimer = null; }
    state.membersRetry = 0;
    state.auth = null;
    state.connected = false;
    state.peerId = '';
    state.messages = [];
    state.members = [];
    state.profiles = {};
    state.userStatuses = {};
    state.statusSubscribed = false;
    state.conversations = [];
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
    closeThread();
    updateBadge();
    applyAccountCard();
    showChatBlank();
    showLoginMsg('', false);
    if (sdk) { try { sdk.logout().catch(function () {}); } catch (e) {} }
  }
  var acctLogoutBtn = $id('acctLogoutBtn');
  if (acctLogoutBtn) acctLogoutBtn.addEventListener('click', function () {
    if (acctMenuEl) acctMenuEl.classList.remove('open');
    var settingsMaskEl = $id('settingsMask');
    if (settingsMaskEl) settingsMaskEl.classList.remove('show');
    openConfirmDialog('退出登录', '确定要退出当前账号吗？退出后可在登录页点“最近登录”快速回来。', doLogout, '退出登录');
  });
  function wipeDeletedAccountLocal(userId, sdk) {
    try { localStorage.removeItem(PRESENCE_KEY); } catch (e) {}
    try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
    try {
      var list = loadAuthHistory().filter(function (x) { return x.user && x.user.id !== userId; });
      localStorage.setItem(AUTH_HISTORY_KEY, JSON.stringify(list));
    } catch (e) {}
    try { renderRecentAccounts(); } catch (e) {}
    setTimeout(function () {
      try {
        if (sdk && typeof sdk.destroy === 'function') sdk.destroy();
      } catch (e) {}
      if (state.sdk === sdk) {
        state.sdk = null;
        state.sdkAppId = 0;
        state.bound = false;
      }
      try {
        if (window.indexedDB && indexedDB.databases) {
          indexedDB.databases().then(function (list) {
            (list || []).forEach(function (db) {
              if (db && db.name) { try { indexedDB.deleteDatabase(db.name); } catch (e) {} }
            });
          }).catch(function () {});
        }
      } catch (e) {}
    }, 800);
  }
  function doDeleteAccount() {
    if (!state.auth || !state.auth.user || !state.auth.user.id) return;
    var deletedUserId = state.auth.user.id;
    chatApi('/api/chat/account/delete', { method: 'POST', body: { confirm: true } })
      .then(function () {
        var sdk = state.sdk;
        doLogout();
        wipeDeletedAccountLocal(deletedUserId, sdk);
        showToast('账号已注销，相关信息已删除');
      })
      .catch(function (e) {
        showToast((e && e.message) || '注销失败，请稍后重试');
      });
  }
  var acctDeleteBtn = $id('acctDeleteBtn');
  if (acctDeleteBtn) acctDeleteBtn.addEventListener('click', function () {
    if (acctMenuEl) acctMenuEl.classList.remove('open');
    var settingsMaskEl = $id('settingsMask');
    if (settingsMaskEl) settingsMaskEl.classList.remove('show');
    if (!state.auth) return;
    if (isOwnerUser(state.auth.user && state.auth.user.id)) {
      openOwnerManager();
      return;
    }
    openConfirmDialog('注销账号', '确定要注销当前账号吗？注销后，你的个人资料、头像与昵称、等级积分、获赞、好友关系、邀请码和本机聊天记录将永久删除，且无法恢复。', doDeleteAccount, '确认注销');
  });
  function closeOwnerManager() {
    var mask = $id('ownerManageMask');
    if (mask) mask.classList.remove('show');
  }
  function openOwnerManager() {
    if (!(state.auth && state.auth.user && isOwnerUser(state.auth.user.id))) return;
    var mask = $id('ownerManageMask');
    if (!mask) return;
    mask.classList.add('show');
    loadOwnerManagerData();
  }
  function loadOwnerManagerData() {
    var box = $id('ownerManageList');
    if (!box) return;
    box.innerHTML = '<div class="owner-acct-empty">加载中…</div>';
    Promise.all([chatApi('/api/chat/members'), chatApi('/api/chat/account/deleted')]).then(function (res) {
      var members = (res[0] && res[0].chatMembers) || [];
      var profiles = (res[0] && res[0].profiles) || {};
      var deleted = (res[1] && res[1].accounts) || [];
      var me = state.auth && state.auth.user && state.auth.user.id;
      var html = '<div class="owner-acct-section">当前成员</div>';
      var memberCount = 0;
      members.forEach(function (m) {
        var uid = m && m.userId;
        if (!uid || uid === me) return;
        var p = profiles[uid] || {};
        var nm = p.nickname || m.nickname || '成员';
        var visibleId = String(p.visibleId || '').trim().toUpperCase();
        memberCount += 1;
        html += '<div class="owner-acct-row">' +
          '<div class="owner-acct-info"><div class="owner-acct-name">' + esc(nm) + '</div>' +
          '<div class="owner-acct-sub">' + esc(visibleId ? ('可见 ID · ' + visibleId) : '可见 ID 同步中') + '</div></div>' +
          '<button class="owner-acct-btn" type="button" data-owner-action="delete" data-uid="' + esc(uid) + '" data-name="' + esc(nm) + '">注销</button>' +
          '</div>';
      });
      if (!memberCount) html += '<div class="owner-acct-empty">暂无其他成员</div>';
      html += '<div class="owner-acct-section">已注销账号（可撤销恢复）</div>';
      if (!deleted.length) {
        html += '<div class="owner-acct-empty">暂无已注销账号</div>';
      } else {
        deleted.forEach(function (a) {
          var uid = a.userId || '';
          var nm = a.nickname || '成员';
          var visibleId = String(a.visibleId || '').trim().toUpperCase();
          var tm = a.deletedAt ? new Date(Number(a.deletedAt)).toLocaleString('zh-CN', { hour12: false }) : '';
          var sub = (visibleId ? '可见 ID · ' + visibleId : '') + (tm ? (visibleId ? ' · ' : '') + tm : '');
          html += '<div class="owner-acct-row">' +
            '<div class="owner-acct-info"><div class="owner-acct-name">' + esc(nm) + '</div>' +
            '<div class="owner-acct-sub">' + esc(sub || '已注销') + '</div></div>' +
            '<button class="owner-acct-btn restore" type="button" data-owner-action="restore" data-uid="' + esc(uid) + '" data-name="' + esc(nm) + '">撤销注销</button>' +
            '</div>';
        });
      }
      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<div class="owner-acct-empty">' + esc((e && e.message) || '加载失败，请稍后重试') + '</div>';
    });
  }
  function ownerDeleteMember(uid) {
    chatApi('/api/chat/account/delete', { method: 'POST', body: { confirm: true, userId: uid } }).then(function (json) {
      showToast((json && json.message) || '账号已注销，可随时恢复');
      loadOwnerManagerData();
      refreshMembers().catch(function () {});
      refreshConversations().catch(function () {});
    }).catch(function (e) {
      showToast((e && e.message) || '注销失败，请稍后重试');
    });
  }
  function ownerRestoreMember(uid) {
    chatApi('/api/chat/account/restore', { method: 'POST', body: { userId: uid } }).then(function (json) {
      showToast((json && json.message) || '账号已恢复');
      loadOwnerManagerData();
      refreshMembers().catch(function () {});
      refreshConversations().catch(function () {});
    }).catch(function (e) {
      showToast((e && e.message) || '恢复失败，请稍后重试');
    });
  }
  var ownerBtnEl = $id('acctOwnerBtn');
  if (ownerBtnEl) ownerBtnEl.addEventListener('click', function () {
    if (acctMenuEl) acctMenuEl.classList.remove('open');
    var settingsMaskEl = $id('settingsMask');
    if (settingsMaskEl) settingsMaskEl.classList.remove('show');
    openOwnerManager();
  });
  var ownerBox = $id('ownerManageList');
  if (ownerBox) ownerBox.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-owner-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-owner-action');
    var uid = btn.getAttribute('data-uid') || '';
    var nm = btn.getAttribute('data-name') || uid;
    if (!uid) return;
    if (action === 'delete') {
      openConfirmDialog('注销成员账号', '确定要注销「' + nm + '」的账号吗？注销后对方将无法登录；你可以稍后在「成员账号管理 → 已注销账号」里撤销注销并完整恢复数据。', function () {
        ownerDeleteMember(uid);
      }, '确认注销');
    } else if (action === 'restore') {
      openConfirmDialog('撤销注销', '确定要恢复「' + nm + '」的账号吗？其资料、头像、等级积分、好友关系、邀请码和已读记录都会还原，原账号可重新登录。', function () {
        ownerRestoreMember(uid);
      }, '撤销注销并恢复');
    }
  });
  var ownerMask = $id('ownerManageMask');
  if (ownerMask) ownerMask.addEventListener('click', function (e) {
    if (e.target === ownerMask) closeOwnerManager();
  });
  var ownerClose = $id('ownerManageClose');
  if (ownerClose) ownerClose.addEventListener('click', closeOwnerManager);

  function revokeChatMessage(m) {
    if (!m || m.isRevoked) return;
    if (!state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    var me = state.auth && state.auth.user ? state.auth.user.id : '';
    if (isSvipUser(me)) {
      svipMessageAction('revoke', m).then(function () {
        m.isRevoked = true;
        renderMessages();
        scheduleRefreshConversations();
        showToast('消息已撤回');
      }).catch(function (e) {
        showToast('撤回失败：' + ((e && e.message) || '云端操作失败'));
      });
      return;
    }
    state.sdk.revokeMessage(m).then(function () {
      m.isRevoked = true;
      renderMessages();
      scheduleRefreshConversations();
      showToast('消息已撤回');
    }).catch(function (e) {
      var msg = (e && (e.message || e.msg)) || '';
      showToast('撤回失败' + (msg ? '：' + msg : '，可能已超过可撤回时间'));
    });
  }

  function parseDeletionLong(v) {
    if (v == null) return 0;
    var n = Number(String(v).trim());
    return isFinite(n) ? n : 0;
  }

  function pcMessageMatchesDeletion(m, d) {
    if (!m || !d) return false;
    if (d.msgId && m.ID && String(d.msgId) === String(m.ID)) return true;
    var sender = String(d.senderId || '');
    var senderOk = !sender || !m.from || sender === m.from;
    var dSeq = parseDeletionLong(d.seq);
    var mSeq = parseDeletionLong(m.sequence);
    if (dSeq > 0 && mSeq > 0 && dSeq === mSeq && senderOk) return true;
    var dRandom = parseDeletionLong(d.random);
    var mRandom = parseDeletionLong(m.random);
    if (dRandom > 0 && mRandom > 0 && dRandom === mRandom && senderOk) return true;
    var dTime = parseDeletionLong(d.time);
    if (dTime > 100000000000) dTime = Math.floor(dTime / 1000);
    var mTime = parseDeletionLong(m.time);
    if (mTime > 100000000000) mTime = Math.floor(mTime / 1000);
    if (dTime > 0 && mTime > 0 && Math.abs(dTime - mTime) <= 2 && senderOk) {
      var text = String(d.text || '');
      if (text && msgText(m) === text) return true;
      if (!text && (m.type === 'TIMImageElem' || m.type === 'TIMSoundElem')) return true;
    }
    return false;
  }

  function deletionCacheKey() {
    var uid = state.auth && state.auth.user && state.auth.user.id;
    return uid ? ('miao_chat_deletions_v1_' + uid) : '';
  }

  function ensureDeletionCacheLoaded() {
    var uid = state.auth && state.auth.user && state.auth.user.id;
    if (!uid) {
      state.deletionCache = {};
      state.deletionCacheOwner = '';
      return;
    }
    if (state.deletionCacheOwner === uid) return;
    state.deletionCacheOwner = uid;
    state.deletionCache = {};
    try {
      var raw = localStorage.getItem(deletionCacheKey());
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') {
          Object.keys(obj).forEach(function (peer) {
            if (Array.isArray(obj[peer])) state.deletionCache[peer] = obj[peer];
          });
        }
      }
    } catch (e) {}
  }

  function saveDeletionCache() {
    var key = deletionCacheKey();
    if (!key) return;
    try {
      var out = {};
      Object.keys(state.deletionCache || {}).forEach(function (peer) {
        var arr = (state.deletionCache[peer] || []).slice().sort(function (a, b) {
          return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0);
        }).slice(0, 300);
        if (arr.length) out[peer] = arr;
      });
      localStorage.setItem(key, JSON.stringify(out));
    } catch (e) {}
  }

  function mergeDeletionRecords(peerId, list) {
    ensureDeletionCacheLoaded();
    state.deletionCache = state.deletionCache || {};
    var byKey = {};
    (state.deletionCache[peerId] || []).forEach(function (d) {
      if (d) byKey[d.msgKey || JSON.stringify(d)] = d;
    });
    (list || []).forEach(function (d) {
      if (d) byKey[d.msgKey || JSON.stringify(d)] = d;
    });
    var merged = Object.keys(byKey).map(function (k) { return byKey[k]; });
    state.deletionCache[peerId] = merged;
    saveDeletionCache();
    return merged;
  }

  function filterMessagesByDeletions(list, deletions) {
    if (!Array.isArray(list)) return { list: [], removed: [] };
    if (!deletions || !deletions.length) return { list: list.slice(), removed: [] };
    var removed = [];
    var kept = list.filter(function (m) {
      var hit = deletions.some(function (d) { return pcMessageMatchesDeletion(m, d); });
      if (hit) removed.push(m);
      return !hit;
    });
    return { list: kept, removed: removed };
  }

  function fetchDeletionRecords(peerId) {
    ensureDeletionCacheLoaded();
    if (!peerId || !state.auth || !state.auth.token) {
      return Promise.resolve((state.deletionCache && state.deletionCache[peerId]) || []);
    }
    return chatApi('/api/chat/deletions?peerId=' + encodeURIComponent(peerId)).then(function (json) {
      var list = Array.isArray(json && json.deletions) ? json.deletions : [];
      return mergeDeletionRecords(peerId, list);
    }).catch(function () {
      return (state.deletionCache && state.deletionCache[peerId]) || [];
    });
  }

  function fetchDeletedMessages(peerId) {
    return fetchDeletionRecords(peerId).then(function (list) {
      if (state.peerId !== peerId || !list.length || !state.messages.length) return list;
      var filtered = filterMessagesByDeletions(state.messages, list);
      if (!filtered.removed.length) return list;
      var ids = {};
      filtered.removed.forEach(function (m) { ids[m.ID] = true; if (state.deletingMsgIds) delete state.deletingMsgIds[m.ID]; });
      state.messages = filtered.list;
      try {
        if (state.sdk && state.connected) state.sdk.deleteMessage(filtered.removed).catch(function () {});
      } catch (e) {}
      renderMessages();
      scheduleRefreshConversations();
      return list;
    });
  }

  function prefetchAllDeletions() {
    ensureDeletionCacheLoaded();
    if (!state.auth || !state.auth.token) return;
    var now = Date.now();
    if (now - (state.lastDeletionPrefetchAt || 0) < 15000) return;
    state.lastDeletionPrefetchAt = now;
    var me = (state.auth.user && state.auth.user.id) || '';
    var peers = [];
    (state.members || []).forEach(function (m) {
      if (m && m.userId && m.userId !== me) peers.push(String(m.userId));
    });
    (state.conversations || []).forEach(function (c) {
      if (!c || convType(c) !== 'C2C') return;
      var p = String(c.conversationID || '').replace(/^C2C/, '');
      if (p && p !== me && peers.indexOf(p) < 0) peers.push(p);
    });
    peers.forEach(function (peer) {
      if (peer === state.peerId) return;
      fetchDeletionRecords(peer).then(function () {
        if (state.peerId === peer) fetchDeletedMessages(peer);
      }).catch(function () {});
    });
  }

  function deleteBothChatMessage(m) {
    if (!m || !m.ID) return;
    var peer = state.peerId || '';
    state.deletingMsgIds = state.deletingMsgIds || {};
    if (state.deletingMsgIds[m.ID]) return;
    state.deletingMsgIds[m.ID] = true;
    renderMessages();
    svipMessageAction('delete-both', m).then(function () {
      try {
        if (state.sdk && state.connected) state.sdk.deleteMessage([m]).catch(function () {});
      } catch (e) {}
      delete state.deletingMsgIds[m.ID];
      var seq = m.sequence != null ? String(m.sequence) : '';
      var rnd = m.random != null ? String(m.random) : '';
      if (peer) {
        mergeDeletionRecords(peer, [{
          msgKey: 'local:' + (m.ID || (seq + '_' + rnd + '_' + (m.time || ''))),
          msgId: m.ID || '',
          senderId: m.from || '',
          seq: seq,
          random: rnd,
          time: m.time || 0,
          text: m.type === 'TIMTextElem' ? msgText(m) : '',
          createdAt: Date.now()
        }]);
      }
      var ids = {};
      ids[m.ID] = true;
      state.messages = state.messages.filter(function (x) { return !(x && ids[x.ID]); });
      if (state.multiMode) exitMultiMode();
      else renderMessages();
      scheduleRefreshConversations();
      showToast('已删除双方记录');
    }).catch(function (e) {
      delete state.deletingMsgIds[m.ID];
      renderMessages();
      showToast('删除失败：' + ((e && e.message) || '云端操作失败'));
    });
  }

  function deleteChatMessages(list, exitAfter) {
    var msgs = (list || []).filter(function (m) { return m && m.ID; });
    if (!msgs.length) return;
    if (!state.sdk || !state.connected) { showToast('消息服务未连接，请稍后再试'); return; }
    state.sdk.deleteMessage(msgs).then(function () {
      var ids = {};
      msgs.forEach(function (m) { ids[m.ID] = true; });
      state.messages = state.messages.filter(function (m) { return !(m && ids[m.ID]); });
      if (exitAfter || state.multiMode) exitMultiMode();
      else renderMessages();
      scheduleRefreshConversations();
      showToast('已删除');
    }).catch(function (e) {
      showToast('删除失败：' + ((e && (e.message || e.msg)) || '网络异常'));
    });
  }

  function handleMsgMenuAction(act) {
    var msg = findMessageById(state.menuMsgId);
    hideMsgMenu();
    if (!msg) return;
    if (act === 'copy') copyMessageText(msgText(msg));
    else if (act === 'quote') startQuoteMessage(msg);
    else if (act === 'edit') startEditMessage(msg);
    else if (act === 'forward') openForwardModal(msgText(msg));
    else if (act === 'select') enterMultiMode(msg.ID);
    else if (act === 'revoke') {
      openConfirmDialog('撤回消息', '撤回后对方也将看不到这条消息，确定撤回吗？', function () {
        revokeChatMessage(msg);
      }, '撤回');
    } else if (act === 'delete') {
      openConfirmDialog('删除消息', '删除后只在你这边的聊天记录里隐藏，不影响对方；也不会同步到手机端。确定删除吗？', function () {
        deleteChatMessages([msg], false);
      }, '删除');
    } else if (act === 'delete-both') {
      openConfirmDialog('删除双方记录', 'SVIP 特权：将从你和对方的聊天记录里同时删除这条消息，删除后无法恢复。确定删除吗？', function () {
        deleteBothChatMessage(msg);
      }, '删除双方记录');
    }
  }

  sendBtn.addEventListener('click', sendCurrentMessage);
  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (state.editingMsgId || state.quoteMsg)) {
      e.preventDefault();
      e.stopPropagation();
      cancelComposerContext();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendCurrentMessage();
    }
  });

  var ctxCancelBtn = $id('chatCtxCancel');
  if (ctxCancelBtn) ctxCancelBtn.addEventListener('click', cancelComposerContext);

  messagesEl.addEventListener('contextmenu', function (e) {
    var el = e.target.closest('.chat-msg');
    if (!el) return;
    var id = el.getAttribute('data-msg-id');
    var msg = findMessageById(id);
    if (!msg) return;
    e.preventDefault();
    if (isPokeMessage(msg) || isCounterMessage(msg)) return;
    if (state.multiMode) { toggleSelectMessage(id); return; }
    openMsgMenu(msg, e.clientX, e.clientY);
  });
  messagesEl.addEventListener('click', function (e) {
    if (!state.multiMode) return;
    var el = e.target.closest('.chat-msg');
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    toggleSelectMessage(el.getAttribute('data-msg-id'));
  }, true);
  messagesEl.addEventListener('scroll', hideMsgMenu, { passive: true });

  if (msgMenuEl) {
    msgMenuEl.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-msg-act]');
      if (!btn) return;
      e.stopPropagation();
      handleMsgMenuAction(btn.getAttribute('data-msg-act'));
    });
    msgMenuEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  document.addEventListener('click', function (e) {
    if (msgMenuEl && msgMenuEl.classList.contains('show') && !msgMenuEl.contains(e.target)) hideMsgMenu();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && msgMenuEl && msgMenuEl.classList.contains('show')) hideMsgMenu();
  });
  window.addEventListener('resize', hideMsgMenu);

  var multiCopyBtn = $id('chatMultiCopy');
  var multiForwardBtn = $id('chatMultiForward');
  var multiDeleteBtn = $id('chatMultiDelete');
  var multiCancelBtn = $id('chatMultiCancel');
  if (multiCopyBtn) multiCopyBtn.addEventListener('click', function () {
    var list = selectedMessages();
    if (!list.length) return;
    copyMessageText(list.map(msgText).join('\n'));
    exitMultiMode();
  });
  if (multiForwardBtn) multiForwardBtn.addEventListener('click', function () {
    var list = selectedMessages();
    if (!list.length) return;
    var text = list.map(function (m) { return msgText(m); }).join('\n');
    exitMultiMode();
    openForwardModal(text);
  });
  if (multiDeleteBtn) multiDeleteBtn.addEventListener('click', function () {
    var list = selectedMessages();
    if (!list.length) return;
    openConfirmDialog('删除消息', '确定删除选中的 ' + list.length + ' 条消息吗？删除只影响你这边，对方不受影响，也不会同步到手机端。', function () {
      deleteChatMessages(list, true);
    }, '删除');
  });
  if (multiCancelBtn) multiCancelBtn.addEventListener('click', exitMultiMode);

  if (forwardListEl) forwardListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-forward-uid]');
    if (!btn) return;
    forwardTextToFriend(btn.getAttribute('data-forward-uid'));
  });
  if (forwardCloseEl) forwardCloseEl.addEventListener('click', closeForwardModal);
  if (forwardMaskEl) forwardMaskEl.addEventListener('click', function (e) {
    if (e.target === forwardMaskEl) closeForwardModal();
  });

  emojiBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    emojiPanel.classList.toggle('show');
  });
  emojiPanel.addEventListener('click', function (e) {
    e.stopPropagation();
    var pokeBtn = e.target.closest('[data-poke-action]');
    if (pokeBtn) {
      sendPoke();
      return;
    }
    var pageTab = e.target.closest('.chat-emoji-page-tab');
    if (pageTab) {
      var nextPage = parseInt(pageTab.getAttribute('data-sticker-page'), 10);
      if (nextPage !== stickerPage && nextPage >= 0 && nextPage < STICKER_PAGES.length) {
        stickerPage = nextPage;
        buildEmojiPanel();
      }
      return;
    }
    var tab = e.target.closest('.chat-emoji-tab');
    if (tab) {
      var nextCat = tab.getAttribute('data-sticker-cat');
      if (nextCat && nextCat !== stickerCategory) {
        stickerCategory = nextCat;
        buildEmojiPanel();
      }
      return;
    }
    var b = e.target.closest('.chat-emoji-item');
    if (!b) return;
    var cat = b.getAttribute('data-sticker-cat');
    if (cat === 'kaomoji') {
      var idx = parseInt(b.getAttribute('data-sticker-idx'), 10);
      var list = getStickerData().kaomoji || [];
      var k = list[idx];
      if (k && k.text && state.peerId) sendPlainText(k.text);
      return;
    }
    if (cat) {
      var item = findStickerItem(cat, b.getAttribute('data-sticker-id'));
      if (item) sendStickerImage(item, cat);
    }
  });
  document.addEventListener('click', function (e) {
    if (!emojiPanel.classList.contains('show')) return;
    if (emojiPanel.contains(e.target) || e.target === emojiBtn) return;
    emojiPanel.classList.remove('show');
  });

  /* ---------- 生命周期 ---------- */
  var loginCloseBtn = $id('chatLoginClose');
  if (loginCloseBtn) loginCloseBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    showLoginMsg('', false);
    showChatBlank();
  });
  if (loginEl) loginEl.addEventListener('click', function (e) {
    if (e.target === loginEl) { showLoginMsg('', false); showChatBlank(); }
  });

  function bootChat() {
    state.auth = loadAuth();
    if (!state.auth) {
      applyAccountCard();
      showChatBlank();
      return;
    }
    /* 有登录缓存时先放启动动画，不要再闪登录页 */
    showLoadingView('正在连接消息服务…');
    connectChat();
  }

  window.__chatOnShow = function () {
    if (!state.auth) {
      if (state.loginOpen) showLoginView(); else showChatBlank();
      return;
    }
    if (!state.connected && !state.connecting) connectChat();
    if (state.connected) {
      if (state.peerId) {
        markRead(state.peerId);
        sendReadReceipts(state.peerId);
        refreshReadState();
      }
      if (!state.members.length) {
        state.membersRetry = 0;
        refreshMembers().catch(function () {});
      }
      if (!state.conversations.length) refreshConversations().catch(function () {});
    }
  };

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.auth && state.connected) pushSelfPresence();
  });
  window.addEventListener('focus', function () {
    if (state.auth && state.connected) pushSelfPresence();
  });

  bootChat();
})();

/* ====================== 左下角设置弹窗（微信式分类布局） ====================== */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var mask = $('settingsMask');
  var openBtn = $('sidebarSettingsBtn');
  if (!mask || !openBtn) return;
  var closeBtn = $('settingsClose');
  var navItems = mask.querySelectorAll('[data-settings-tab]');
  var panels = mask.querySelectorAll('[data-settings-panel]');
  var fontSizeKey = 'miao_setting_chat_font_v1';
  var soundKey = 'miao_setting_msg_sound_v1';
  var themeKey = 'miao_setting_theme_v1';
  var decorKey = 'miao_setting_theme_decor_v2';
  var decorLegacyKey = 'miao_setting_theme_decor_v1';
  var accentKey = 'miao_setting_theme_accent_v1';
  var modeKey = 'miao_setting_theme_mode_v1';
  var bubbleKey = 'miao_setting_bubble_v1';
  var wallKey = 'miao_setting_wall_v1';
  var wallPresetKey = 'miao_setting_wall_preset_v1';
  var wallBlurKey = 'miao_setting_wall_blur_v1';
  var wallDimKey = 'miao_setting_wall_dim_v1';
  var zoomKey = 'miao_setting_ui_zoom_v1';
  var layoutSideKey = 'miao_setting_layout_sidebar_v1';
  var layoutChatKey = 'miao_setting_layout_chatlist_v1';
  var layoutMusicKey = 'miao_setting_layout_musicside_v1';
  var layoutColsKey = 'miao_setting_layout_musiccols_v1';
  var fullscreenBtnKey = 'miao_setting_fullscreen_btn_v1';
  var AUTH_KEY = 'miao_pc_chat_auth_v1';

  var THEMES = [
    { id: 'aurora', name: '极光蓝', desc: '清透玻璃', mark: '✦', preview: 'linear-gradient(135deg,#9ad4ff 0%,#c4a4ff 52%,#8fe9c9 100%)' },
    { id: 'white', name: '纯白', desc: '极简留白', mark: '◻', markColor: '#8a9bb0', preview: 'linear-gradient(135deg,#ffffff 0%,#f8fafc 58%,#eef2f7 100%)' },
    { id: 'sakura', name: '樱花粉', desc: '花瓣飘落', mark: '🌸', preview: 'linear-gradient(135deg,#ffd1e5 0%,#f7b7d8 48%,#d9b8ff 100%)' },
    { id: 'mint', name: '薄荷绿', desc: '清爽薄荷', mark: '🍃', preview: 'linear-gradient(135deg,#c2f7e7 0%,#a4ecd9 48%,#b9e8ff 100%)' },
    { id: 'cream', name: '奶油暖阳', desc: '柔和暖光', mark: '☀', preview: 'linear-gradient(135deg,#ffe4b5 0%,#ffd09a 48%,#ffc3b8 100%)' },
    { id: 'night', name: '星夜极光', desc: '点点星光', mark: '☾', preview: 'linear-gradient(135deg,#1c2b5c 0%,#2b2466 52%,#3a2a70 100%)' }
  ];
  var ACCENTS = [
    { id: 'auto', name: '跟随主题', auto: true },
    { id: 'blue', name: '天空蓝', main: '#2f7df6', dark: '#1f66dc', light: '#5aa7ff', soft: '#eaf3ff', glow: 'rgba(47,125,246,.3)' },
    { id: 'pink', name: '樱花粉', main: '#e86aa6', dark: '#cf4e8f', light: '#ffa6cf', soft: '#fff0f7', glow: 'rgba(232,106,166,.3)' },
    { id: 'mint', name: '薄荷绿', main: '#18a58a', dark: '#118772', light: '#6fe0c3', soft: '#e6fbf4', glow: 'rgba(24,165,138,.28)' },
    { id: 'orange', name: '暖阳橙', main: '#e48a32', dark: '#c6701f', light: '#ffc178', soft: '#fff3e2', glow: 'rgba(228,138,50,.28)' },
    { id: 'purple', name: '星光紫', main: '#8b5cf6', dark: '#7043df', light: '#b79cff', soft: '#f3edff', glow: 'rgba(139,92,246,.3)' },
    { id: 'cyan', name: '湖水青', main: '#0ea5b7', dark: '#0b8392', light: '#5fd6e3', soft: '#e6fafc', glow: 'rgba(14,165,183,.28)' }
  ];
  var WALLPAPERS = [
    { id: 'aurora-ice', name: '极光冰川', src: 'assets/backgrounds/wall-aurora-ice.jpg' },
    { id: 'sakura-glow', name: '樱花微光', src: 'assets/backgrounds/wall-sakura-glow.jpg' },
    { id: 'mint-mist', name: '薄荷晨雾', src: 'assets/backgrounds/wall-mint-mist.jpg' },
    { id: 'warm-clouds', name: '暖阳云海', src: 'assets/backgrounds/wall-warm-clouds.jpg' },
    { id: 'star-river', name: '星夜银河', src: 'assets/backgrounds/wall-star-river.jpg' },
    { id: 'violet-dream', name: '紫霞梦境', src: 'assets/backgrounds/wall-violet-dream.jpg' }
  ];
  var themeGrid = $('themeGrid');
  var themeDecorRow = $('themeDecorRow');
  var themeAccentRow = $('themeAccentRow');
  var themeModeRow = $('themeModeRow');
  var themeBubbleRow = $('themeBubbleRow');
  var customWallpaper = $('customWallpaper');
  var wallImg = customWallpaper ? customWallpaper.querySelector('i') : null;
  var themeWallPresets = $('themeWallPresets');
  var themeWallPick = $('themeWallPick');
  var themeWallClear = $('themeWallClear');
  var themeWallInput = $('themeWallInput');
  var themeWallBlur = $('themeWallBlur');
  var themeWallDim = $('themeWallDim');
  var themeWallBlurVal = $('themeWallBlurVal');
  var themeWallDimVal = $('themeWallDimVal');
  var themeHold = null;
  var currentAccentId = 'auto';
  var currentBubbleStyle = 'round';
  var currentDecorLevel = 'light';
  var modePref = 'light';
  var wallSource = '';
  var wallPresetId = '';

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === id) return THEMES[i];
    }
    return THEMES[0];
  }
  function accentById(id) {
    for (var i = 0; i < ACCENTS.length; i++) {
      if (ACCENTS[i].id === id) return ACCENTS[i];
    }
    return ACCENTS[0];
  }
  function wallPresetById(id) {
    for (var i = 0; i < WALLPAPERS.length; i++) {
      if (WALLPAPERS[i].id === id) return WALLPAPERS[i];
    }
    return null;
  }
  function currentThemeId() {
    return document.documentElement.getAttribute('data-miao-theme') || 'aurora';
  }
  function renderSegActive(container, attr, value) {
    if (!container) return;
    var btns = container.querySelectorAll('button[' + attr + ']');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute(attr) === value;
      btns[i].classList.toggle('active', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  function renderThemeGrid() {
    if (!themeGrid) return;
    var cur = currentThemeId();
    themeGrid.innerHTML = THEMES.map(function (t) {
      var active = t.id === cur;
      return '<button class="theme-card' + (active ? ' active' : '') + '" type="button" data-theme-id="' + t.id + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="' + t.name + ' · ' + t.desc + '">' +
        '<span class="theme-preview" style="background:' + t.preview + '"><span class="theme-mark"' + (t.markColor ? ' style="color:' + t.markColor + ';text-shadow:none"' : '') + '>' + t.mark + '</span></span>' +
        '<span class="theme-meta"><span class="theme-name">' + t.name + '</span><span class="theme-check">✓</span></span>' +
        '<span class="theme-desc">' + t.desc + '</span></button>';
    }).join('');
  }
  function applyMiaoTheme(id, persist, skipRender) {
    var t = themeById(id);
    document.documentElement.setAttribute('data-miao-theme', t.id);
    if (persist) { try { localStorage.setItem(themeKey, t.id); } catch (e) {} }
    if (!skipRender) renderThemeGrid();
  }
  function applyDecorLevel(level, persist) {
    if (level !== 'off' && level !== 'light' && level !== 'rich') level = 'light';
    currentDecorLevel = level;
    document.documentElement.classList.toggle('theme-decor-off', level === 'off');
    document.documentElement.classList.toggle('theme-decor-rich', level === 'rich');
    renderSegActive(themeDecorRow, 'data-decor-level', level);
    if (persist) { try { localStorage.setItem(decorKey, level); } catch (e) {} }
  }
  function applyMode(pref, persist) {
    modePref = (pref === 'dark' || pref === 'system' || pref === 'light') ? pref : 'light';
    var dark = modePref === 'dark' || (modePref === 'system' && !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
    document.documentElement.setAttribute('data-miao-mode', dark ? 'dark' : 'light');
    renderSegActive(themeModeRow, 'data-theme-mode', modePref);
    if (persist) { try { localStorage.setItem(modeKey, modePref); } catch (e) {} }
  }
  function applyBubble(style, persist) {
    if (style !== 'square' && style !== 'tail') style = 'round';
    currentBubbleStyle = style;
    document.documentElement.setAttribute('data-miao-bubble', style);
    renderSegActive(themeBubbleRow, 'data-bubble-style', style);
    if (persist) { try { localStorage.setItem(bubbleKey, style); } catch (e) {} }
  }
  function applyAccent(id, persist, skipRender) {
    var a = accentById(id);
    currentAccentId = a.id;
    var root = document.documentElement;
    var props = ['--blue', '--blue-dark', '--blue-soft', '--theme-accent-light', '--theme-accent', '--theme-accent-2', '--theme-accent-glow', '--theme-check'];
    if (a.id === 'auto') {
      props.forEach(function (p) { root.style.removeProperty(p); });
    } else {
      root.style.setProperty('--blue', a.main);
      root.style.setProperty('--blue-dark', a.dark);
      root.style.setProperty('--blue-soft', a.soft);
      root.style.setProperty('--theme-accent-light', a.light);
      root.style.setProperty('--theme-accent', a.main);
      root.style.setProperty('--theme-accent-2', a.light);
      root.style.setProperty('--theme-accent-glow', a.glow);
      root.style.setProperty('--theme-check', a.main);
    }
    if (themeAccentRow && !skipRender) {
      var html = '';
      for (var i = 0; i < ACCENTS.length; i++) {
        var ac = ACCENTS[i];
        var sel = ac.id === a.id;
        html += '<button class="theme-swatch' + (ac.id === 'auto' ? ' auto' : '') + (sel ? ' selected' : '') + '" type="button" data-accent-id="' + ac.id + '" title="' + ac.name + '" aria-label="' + ac.name + '" aria-pressed="' + (sel ? 'true' : 'false') + '"' + (ac.auto ? '' : ' style="background:' + ac.main + '"') + '></button>';
      }
      themeAccentRow.innerHTML = html;
    }
    if (persist) { try { localStorage.setItem(accentKey, a.id); } catch (e) {} }
  }
  function renderWallPresets() {
    if (!themeWallPresets) return;
    themeWallPresets.innerHTML = WALLPAPERS.map(function (w) {
      var active = wallPresetId === w.id;
      return '<button class="theme-wall-thumb' + (active ? ' active' : '') + '" type="button" data-wall-preset="' + w.id + '" title="' + w.name + '" aria-label="' + w.name + '" aria-pressed="' + (active ? 'true' : 'false') + '" style="background-image:url(\'' + w.src + '\')"></button>';
    }).join('');
  }
  function applyWallpaper(source, persist, presetId, skipRender) {
    var has = !!source;
    wallSource = has ? String(source) : '';
    if (presetId !== undefined) wallPresetId = presetId || '';
    if (customWallpaper) customWallpaper.classList.toggle('show', has);
    if (wallImg) wallImg.style.backgroundImage = has ? 'url("' + wallSource.replace(/"/g, '%22') + '")' : '';
    document.documentElement.setAttribute('data-has-wall', has ? '1' : '0');
    if (themeWallPick) themeWallPick.textContent = '本地图片';
    if (themeWallClear) themeWallClear.style.display = has ? '' : 'none';
    if (!skipRender) renderWallPresets();
    if (persist) {
      try {
        if (has) {
          if (wallPresetId) {
            localStorage.setItem(wallPresetKey, wallPresetId);
            localStorage.removeItem(wallKey);
          } else {
            localStorage.setItem(wallKey, wallSource);
            localStorage.removeItem(wallPresetKey);
          }
        } else {
          localStorage.removeItem(wallKey);
          localStorage.removeItem(wallPresetKey);
        }
      } catch (e) {
        notify('背景图片较大，本地保存失败，请换一张更小的图片');
      }
    }
  }
  function applyWallTune(persist) {
    var blur = themeWallBlur ? parseInt(themeWallBlur.value, 10) : 6;
    var dim = themeWallDim ? parseInt(themeWallDim.value, 10) : 20;
    if (isNaN(blur)) blur = 6;
    if (isNaN(dim)) dim = 20;
    document.documentElement.style.setProperty('--wall-blur', blur + 'px');
    document.documentElement.style.setProperty('--wall-dim', (dim / 100).toFixed(2));
    if (themeWallBlurVal) themeWallBlurVal.textContent = String(blur);
    if (themeWallDimVal) themeWallDimVal.textContent = dim + '%';
    if (persist) {
      try {
        localStorage.setItem(wallBlurKey, String(blur));
        localStorage.setItem(wallDimKey, String(dim));
      } catch (e) {}
    }
  }
  function compressWallpaperFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        try {
          var maxSide = 1920;
          var scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          var w = Math.max(1, Math.round((img.width || 1) * scale));
          var h = Math.max(1, Math.round((img.height || 1) * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#eef4ff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var quality = 0.82;
          var data = canvas.toDataURL('image/jpeg', quality);
          while (data.length > 1300000 && quality > 0.45) {
            quality -= 0.08;
            data = canvas.toDataURL('image/jpeg', quality);
          }
          if (data.length > 1600000) {
            notify('图片太大，请换一张小一点的图片');
            return;
          }
          applyWallpaper(data, true, '');
          applyWallTune(true);
          notify('已应用自定义背景');
        } catch (err) {
          notify('图片处理失败，请换一张重试');
        }
      };
      img.onerror = function () { notify('图片读取失败，请换一张重试'); };
      img.src = ev.target.result;
    };
    reader.onerror = function () { notify('图片读取失败，请换一张重试'); };
    reader.readAsDataURL(file);
  }

  function cancelThemeHold(revert) {
    if (!themeHold) return;
    var st = themeHold;
    themeHold = null;
    if (mask) mask.classList.remove('theme-peeking');
    if (revert) { try { st.revert(); } catch (e) {} }
  }
  function beginThemeHold(el, preview, revert) {
    if (!mask) return;
    if (themeHold) cancelThemeHold(true);
    themeHold = { el: el, revert: revert };
    try { preview(); } catch (e) { themeHold = null; return; }
    mask.classList.add('theme-peeking');
  }
  function finishThemeHold(e, cancelled) {
    if (!themeHold) return;
    var st = themeHold;
    var inside = false;
    if (!cancelled && e && e.target && st.el) inside = (e.target === st.el || st.el.contains(e.target));
    if (inside) {
      themeHold = null;
      if (mask) mask.classList.remove('theme-peeking');
    } else {
      cancelThemeHold(true);
    }
  }
  document.addEventListener('pointerup', function (e) { finishThemeHold(e, false); });
  document.addEventListener('pointercancel', function (e) { finishThemeHold(e, true); });
  window.addEventListener('blur', function () { cancelThemeHold(true); });

  applyMiaoTheme(currentThemeId(), false);
  if (themeGrid) {
    themeGrid.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var card = e.target && e.target.closest ? e.target.closest('[data-theme-id]') : null;
      if (!card) return;
      var id = card.getAttribute('data-theme-id');
      var prev = currentThemeId();
      if (id === prev) return;
      beginThemeHold(card,
        function () { applyMiaoTheme(id, false, true); },
        function () { applyMiaoTheme(prev, false); }
      );
    });
    themeGrid.addEventListener('click', function (e) {
      var card = e.target && e.target.closest ? e.target.closest('[data-theme-id]') : null;
      if (!card) return;
      var t = themeById(card.getAttribute('data-theme-id'));
      applyMiaoTheme(t.id, true);
      notify('已切换主题：' + t.name);
    });
  }

  var initDecor = 'light';
  var initMode = 'light';
  var initAccent = 'auto';
  var initBubble = 'round';
  var initWall = '';
  var initWallPreset = '';
  var initBlur = 6;
  var initDim = 20;
  try {
    var dv = localStorage.getItem(decorKey);
    if (dv === 'off' || dv === 'light' || dv === 'rich') initDecor = dv;
    else if (localStorage.getItem(decorLegacyKey) === '0') initDecor = 'off';
    var mv = localStorage.getItem(modeKey);
    if (mv === 'light' || mv === 'dark' || mv === 'system') initMode = mv;
    var av = localStorage.getItem(accentKey);
    if (av) initAccent = av;
    var bv = localStorage.getItem(bubbleKey);
    if (bv === 'round' || bv === 'square' || bv === 'tail') initBubble = bv;
    initWall = localStorage.getItem(wallKey) || '';
    var wpv = localStorage.getItem(wallPresetKey) || '';
    if (wpv && wallPresetById(wpv)) {
      initWallPreset = wpv;
      initWall = wallPresetById(wpv).src;
    }
    var bl = parseInt(localStorage.getItem(wallBlurKey), 10);
    if (!isNaN(bl)) initBlur = Math.max(0, Math.min(20, bl));
    var dm = parseInt(localStorage.getItem(wallDimKey), 10);
    if (!isNaN(dm)) initDim = Math.max(0, Math.min(60, dm));
  } catch (e) {}
  applyDecorLevel(initDecor, false);
  applyMode(initMode, false);
  applyBubble(initBubble, false);
  applyAccent(initAccent, false);
  if (themeWallBlur) themeWallBlur.value = String(initBlur);
  if (themeWallDim) themeWallDim.value = String(initDim);
  applyWallTune(false);
  applyWallpaper(initWall, false, initWallPreset);
  if (themeDecorRow) {
    themeDecorRow.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var btn = e.target && e.target.closest ? e.target.closest('[data-decor-level]') : null;
      if (!btn) return;
      var lv = btn.getAttribute('data-decor-level');
      if (lv === currentDecorLevel) return;
      var prev = currentDecorLevel;
      beginThemeHold(btn,
        function () { applyDecorLevel(lv, false); },
        function () { applyDecorLevel(prev, false); }
      );
    });
    themeDecorRow.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-decor-level]') : null;
      if (!btn) return;
      var lv = btn.getAttribute('data-decor-level');
      applyDecorLevel(lv, true);
      notify(lv === 'off' ? '主题装饰已关闭' : (lv === 'rich' ? '主题装饰：丰富' : '主题装饰：轻柔'));
    });
  }
  if (themeAccentRow) {
    themeAccentRow.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var sw = e.target && e.target.closest ? e.target.closest('[data-accent-id]') : null;
      if (!sw) return;
      var id = sw.getAttribute('data-accent-id');
      if (id === currentAccentId) return;
      var prev = currentAccentId;
      beginThemeHold(sw,
        function () { applyAccent(id, false, true); },
        function () { applyAccent(prev, false); }
      );
    });
    themeAccentRow.addEventListener('click', function (e) {
      var sw = e.target && e.target.closest ? e.target.closest('[data-accent-id]') : null;
      if (!sw) return;
      var a = accentById(sw.getAttribute('data-accent-id'));
      applyAccent(a.id, true);
      notify('主色调：' + a.name);
    });
  }
  if (themeModeRow) {
    themeModeRow.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var btn = e.target && e.target.closest ? e.target.closest('[data-theme-mode]') : null;
      if (!btn) return;
      var mv = btn.getAttribute('data-theme-mode');
      if (mv === modePref) return;
      var prev = modePref;
      beginThemeHold(btn,
        function () { applyMode(mv, false); },
        function () { applyMode(prev, false); }
      );
    });
    themeModeRow.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-theme-mode]') : null;
      if (!btn) return;
      var mv = btn.getAttribute('data-theme-mode');
      applyMode(mv, true);
      notify(mv === 'dark' ? '外观：深色' : (mv === 'system' ? '外观：跟随系统' : '外观：浅色'));
    });
  }
  if (themeBubbleRow) {
    themeBubbleRow.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var btn = e.target && e.target.closest ? e.target.closest('[data-bubble-style]') : null;
      if (!btn) return;
      var bv = btn.getAttribute('data-bubble-style');
      if (bv === currentBubbleStyle) return;
      var prev = currentBubbleStyle;
      beginThemeHold(btn,
        function () { applyBubble(bv, false); },
        function () { applyBubble(prev, false); }
      );
    });
    themeBubbleRow.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-bubble-style]') : null;
      if (!btn) return;
      var bv = btn.getAttribute('data-bubble-style');
      applyBubble(bv, true);
      notify(bv === 'square' ? '气泡样式：方角' : (bv === 'tail' ? '气泡样式：小尾巴' : '气泡样式：圆角'));
    });
  }
  if (themeWallPick && themeWallInput) {
    themeWallPick.addEventListener('click', function () { themeWallInput.click(); });
    themeWallInput.addEventListener('change', function () {
      var f = themeWallInput.files && themeWallInput.files[0];
      if (f) compressWallpaperFile(f);
      themeWallInput.value = '';
    });
  }
  if (themeWallPresets) {
    themeWallPresets.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var thumb = e.target && e.target.closest ? e.target.closest('[data-wall-preset]') : null;
      if (!thumb) return;
      var w = wallPresetById(thumb.getAttribute('data-wall-preset'));
      if (!w || w.id === wallPresetId) return;
      var prevSrc = wallSource;
      var prevId = wallPresetId;
      beginThemeHold(thumb,
        function () { applyWallpaper(w.src, false, w.id, true); },
        function () { applyWallpaper(prevSrc, false, prevId); }
      );
    });
    themeWallPresets.addEventListener('click', function (e) {
      var thumb = e.target && e.target.closest ? e.target.closest('[data-wall-preset]') : null;
      if (!thumb) return;
      var w = wallPresetById(thumb.getAttribute('data-wall-preset'));
      if (!w) return;
      applyWallpaper(w.src, true, w.id);
      notify('已应用背景：' + w.name);
    });
  }
  if (themeWallClear) {
    themeWallClear.addEventListener('click', function () {
      applyWallpaper('', true, '');
      notify('已清除自定义背景');
    });
  }
  if (themeWallBlur) themeWallBlur.addEventListener('input', function () { applyWallTune(true); });
  if (themeWallDim) themeWallDim.addEventListener('input', function () { applyWallTune(true); });
  if (window.matchMedia) {
    var darkMq = window.matchMedia('(prefers-color-scheme: dark)');
    if (darkMq && darkMq.addEventListener) {
      darkMq.addEventListener('change', function () { if (modePref === 'system') applyMode('system', false); });
    } else if (darkMq && darkMq.addListener) {
      darkMq.addListener(function () { if (modePref === 'system') applyMode('system', false); });
    }
  }

  var acctAvatar = $('settingsAccountAvatar');
  var acctName = $('settingsAccountName');
  var acctId = $('settingsAccountId');
  var acctBtn = $('settingsAccountBtn');
  var clearBtn = $('settingsClearCache');
  var fontRange = $('settingsChatFont');
  var fontLabel = $('settingsFontLabel');
  var fontPreview = $('settingsFontPreview');
  var soundChk = $('setMsgSound');
  var metaEl = $('settingsMeta');
  var storagePercent = $('settingsStoragePercent');
  var storageBar = $('settingsStorageBar');
  var storageText = $('settingsStorageText');
  var storageFolder = $('settingsStorageFolder');
  var downloadDirEl = $('settingsDownloadDir');
  var changeDirBtn = $('settingsChangeDir');
  var openDirBtn = $('settingsOpenDir');
  var refreshStorageBtn = $('settingsRefreshStorage');

  /* ---------- 页面布局设置 ---------- */
  var zoomRow = $('setUiZoom');
  var layoutSideRow = $('setLayoutSidebar');
  var layoutChatRow = $('setLayoutChatList');
  var layoutMusicRow = $('setLayoutMusicSide');
  var layoutColsRow = $('setLayoutMusicCols');
  var layoutResetBtn = $('setLayoutReset');
  var fullscreenBtn = $('sidebarFullscreenBtn');
  var fullscreenToggle = $('setShowFullscreenBtn');
  var rememberBoundsToggle = $('setRememberWindowBounds');
  var closeActionSelect = $('setCloseAction');
  var uiZoom = 1;
  var showFullscreenBtn = true;
  var isFullscreenNow = false;
  var layoutState = { sidebar: 64, chatList: 200, musicSide: 182, musicCols: 4 };

  function applyWindowBehaviorToUI(settings) {
    if (!settings) return;
    if (rememberBoundsToggle) rememberBoundsToggle.checked = settings.rememberWindowBounds !== false;
    if (closeActionSelect) closeActionSelect.value = settings.closeAction === 'quit' ? 'quit' : 'tray';
  }
  function loadWindowBehavior() {
    if (!window.electronAPI || !window.electronAPI.getSettings) return;
    try {
      var p = window.electronAPI.getSettings();
      if (p && p.then) p.then(function (res) { if (res && res.ok) applyWindowBehaviorToUI(res.settings); }).catch(function () {});
    } catch (e) {}
  }
  function saveWindowBehavior(patch) {
    if (!window.electronAPI || !window.electronAPI.setSetting) return;
    try {
      var p = window.electronAPI.setSetting(patch);
      if (p && p.then) p.then(function (res) {
        if (res && res.ok) applyWindowBehaviorToUI(res.settings);
        else if (res && res.error) notify(res.error);
      }).catch(function () {});
    } catch (e) {}
  }

  function setFullscreenUI(on) {
    isFullscreenNow = !!on;
    if (!fullscreenBtn) return;
    fullscreenBtn.classList.toggle('is-fullscreen', isFullscreenNow);
    fullscreenBtn.title = isFullscreenNow ? '退出全屏 (F11)' : '进入全屏 (F11)';
    fullscreenBtn.setAttribute('aria-label', isFullscreenNow ? '退出全屏' : '全屏');
    fullscreenBtn.setAttribute('aria-pressed', isFullscreenNow ? 'true' : 'false');
  }
  function applyFullscreenBtnSetting(persist) {
    showFullscreenBtn = fullscreenToggle ? !!fullscreenToggle.checked : true;
    if (fullscreenBtn) fullscreenBtn.style.display = showFullscreenBtn ? '' : 'none';
    if (fullscreenToggle) fullscreenToggle.checked = showFullscreenBtn;
    if (persist) { try { localStorage.setItem(fullscreenBtnKey, showFullscreenBtn ? '1' : '0'); } catch (e) {} }
  }
  function toggleFullscreenNow() {
    if (!window.electronAPI || !window.electronAPI.toggleFullscreen) return;
    try {
      var p = window.electronAPI.toggleFullscreen();
      if (p && p.then) p.then(function (v) { if (typeof v === 'boolean') setFullscreenUI(v); }).catch(function () {});
    } catch (e) {}
  }

  function pickAllowedNumber(raw, allowed, fallback) {
    var n = Number(raw);
    for (var i = 0; i < allowed.length; i++) {
      if (allowed[i] === n) return n;
    }
    return fallback;
  }
  function readStoredNumber(key, allowed, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null || raw === '') return fallback;
      return pickAllowedNumber(raw, allowed, fallback);
    } catch (e) { return fallback; }
  }
  function applyUiZoom(val, persist) {
    var n = pickAllowedNumber(val, [0.9, 1, 1.1, 1.25], 1);
    uiZoom = n;
    renderSegActive(zoomRow, 'data-ui-zoom', String(n));
    if (persist) { try { localStorage.setItem(zoomKey, String(n)); } catch (e) {} }
    if (window.electronAPI && window.electronAPI.setUiZoom) {
      try { window.electronAPI.setUiZoom(n); } catch (e) {}
    }
  }
  function applyLayoutState(persist) {
    var root = document.documentElement;
    root.style.setProperty('--app-sidebar-w', layoutState.sidebar + 'px');
    root.style.setProperty('--chat-list-w', layoutState.chatList + 'px');
    root.style.setProperty('--music-side-w', layoutState.musicSide + 'px');
    root.style.setProperty('--music-card-cols', String(layoutState.musicCols));
    root.setAttribute('data-music-cols', String(layoutState.musicCols));
    renderSegActive(layoutSideRow, 'data-layout-sidebar', String(layoutState.sidebar));
    renderSegActive(layoutChatRow, 'data-layout-chatlist', String(layoutState.chatList));
    renderSegActive(layoutMusicRow, 'data-layout-musicside', String(layoutState.musicSide));
    renderSegActive(layoutColsRow, 'data-layout-musiccols', String(layoutState.musicCols));
    if (persist) {
      try {
        localStorage.setItem(layoutSideKey, String(layoutState.sidebar));
        localStorage.setItem(layoutChatKey, String(layoutState.chatList));
        localStorage.setItem(layoutMusicKey, String(layoutState.musicSide));
        localStorage.setItem(layoutColsKey, String(layoutState.musicCols));
      } catch (e) {}
    }
  }
  function loadLayoutSettings() {
    uiZoom = readStoredNumber(zoomKey, [0.9, 1, 1.1, 1.25], 1);
    layoutState.sidebar = readStoredNumber(layoutSideKey, [56, 64, 76], 64);
    layoutState.chatList = readStoredNumber(layoutChatKey, [180, 200, 240], 200);
    layoutState.musicSide = readStoredNumber(layoutMusicKey, [160, 182, 208], 182);
    layoutState.musicCols = readStoredNumber(layoutColsKey, [3, 4, 5], 4);
    try { showFullscreenBtn = localStorage.getItem(fullscreenBtnKey) !== '0'; } catch (e) { showFullscreenBtn = true; }
    if (fullscreenToggle) fullscreenToggle.checked = showFullscreenBtn;
    if (fullscreenBtn) fullscreenBtn.style.display = showFullscreenBtn ? '' : 'none';
    applyUiZoom(uiZoom, false);
    applyLayoutState(false);
  }

  /* ---------- 音乐设置 ---------- */
  var musicQualityRow = $('setMusicQuality');
  var musicVolume = $('setMusicVolume');
  var musicVolumeVal = $('setMusicVolumeVal');
  var musicAutoNext = $('setMusicAutoNext');
  var musicFallback = $('setMusicFallback');
  var musicAvatar = $('setMusicAvatar');
  var musicName = $('setMusicName');
  var musicDesc = $('setMusicDesc');
  var musicAccountBtn = $('setMusicAccountBtn');
  var musicRefreshBtn = $('setMusicRefreshBtn');
  var musicHistoryCount = $('setMusicHistoryCount');
  var musicFavCount = $('setMusicFavCount');
  var musicClearHistoryBtn = $('setMusicClearHistory');
  var musicClearFavBtn = $('setMusicClearFav');
  var musicLoadQueueSelect = $('setMusicLoadQueue');
  var musicTaskbarToggle = $('setMusicTaskbarProgress');
  var musicPauseBufferToggle = $('setMusicPauseOnBuffer');
  var musicStallTimeoutInput = $('setMusicStallTimeout');
  var musicMaxRecoverInput = $('setMusicMaxRecover');
  var musicResumeTimeoutInput = $('setMusicResumeTimeout');
  var musicQualityNames = { '128': '标准', '320': '高品', 'flac': '无损' };

  function renderMusicSettings() {
    var get = window.__musicGetSettings;
    if (!get) return;
    var d;
    try { d = get(); } catch (e) { return; }
    if (!d) return;
    renderSegActive(musicQualityRow, 'data-music-quality', d.quality);
    if (musicVolume) musicVolume.value = String(d.volume);
    if (musicVolumeVal) musicVolumeVal.textContent = d.volume + '%';
    if (musicAutoNext) musicAutoNext.checked = !!d.autoNext;
    if (musicFallback) musicFallback.checked = !!d.autoFallback;
    if (musicLoadQueueSelect) musicLoadQueueSelect.value = d.loadQueue === 'list' ? 'list' : 'current';
    if (musicTaskbarToggle) musicTaskbarToggle.checked = !!d.taskbarProgress;
    if (musicPauseBufferToggle) musicPauseBufferToggle.checked = !!d.pauseOnBuffer;
    if (musicStallTimeoutInput) musicStallTimeoutInput.value = String(d.stallTimeout != null ? d.stallTimeout : 8);
    if (musicMaxRecoverInput) musicMaxRecoverInput.value = String(d.maxRecover != null ? d.maxRecover : 3);
    if (musicResumeTimeoutInput) musicResumeTimeoutInput.value = String(d.resumeTimeout != null ? d.resumeTimeout : 5);
    if (musicName) musicName.textContent = d.loggedIn ? ((d.profile && d.profile.nickname) || '酷狗用户') : '未登录';
    if (musicDesc) {
      musicDesc.textContent = d.loggedIn
        ? (((d.profile && d.profile.vip) ? d.profile.vipLabel : '已登录') + ' · 登录状态已保存在本机')
        : '登录后可使用账号 VIP 权益播放歌曲';
    }
    if (musicAvatar) {
      if (d.loggedIn && d.profile && d.profile.avatar) {
        musicAvatar.innerHTML = '<img src="' + String(d.profile.avatar).replace(/"/g, '%22') + '" alt="">';
      } else {
        musicAvatar.textContent = d.loggedIn ? String((d.profile && d.profile.nickname) || 'K').slice(0, 1) : '♪';
      }
    }
    if (musicAccountBtn) musicAccountBtn.textContent = d.loggedIn ? '账号与登录' : '扫码登录';
    if (musicRefreshBtn) musicRefreshBtn.disabled = !d.loggedIn;
    if (musicHistoryCount) musicHistoryCount.textContent = '共 ' + (d.historyCount || 0) + ' 首';
    if (musicFavCount) musicFavCount.textContent = '共 ' + (d.favCount || 0) + ' 首';
  }
  function armClearButton(btn, label, action, doneMsg) {
    if (!btn) return;
    if (btn.getAttribute('data-armed') === '1') {
      if (btn._armTimer) { clearTimeout(btn._armTimer); btn._armTimer = null; }
      btn.removeAttribute('data-armed');
      btn.classList.remove('danger');
      btn.textContent = label;
      try { action(); } catch (e) {}
      notify(doneMsg);
      return;
    }
    btn.setAttribute('data-armed', '1');
    btn.classList.add('danger');
    btn.textContent = '再点一次确认';
    if (btn._armTimer) clearTimeout(btn._armTimer);
    btn._armTimer = setTimeout(function () {
      btn.removeAttribute('data-armed');
      btn.classList.remove('danger');
      btn.textContent = label;
      btn._armTimer = null;
    }, 3200);
  }

  if (zoomRow) zoomRow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-ui-zoom]') : null;
    if (!btn) return;
    applyUiZoom(btn.getAttribute('data-ui-zoom'), true);
    notify('界面缩放：' + Math.round(uiZoom * 100) + '%');
  });
  if (layoutSideRow) layoutSideRow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-layout-sidebar]') : null;
    if (!btn) return;
    layoutState.sidebar = Number(btn.getAttribute('data-layout-sidebar')) || 64;
    applyLayoutState(true);
    notify('左侧导航宽度已调整');
  });
  if (layoutChatRow) layoutChatRow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-layout-chatlist]') : null;
    if (!btn) return;
    layoutState.chatList = Number(btn.getAttribute('data-layout-chatlist')) || 200;
    applyLayoutState(true);
    notify('聊天列表宽度已调整');
  });
  if (layoutMusicRow) layoutMusicRow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-layout-musicside]') : null;
    if (!btn) return;
    layoutState.musicSide = Number(btn.getAttribute('data-layout-musicside')) || 182;
    applyLayoutState(true);
    notify('音乐侧栏宽度已调整');
  });
  if (layoutColsRow) layoutColsRow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-layout-musiccols]') : null;
    if (!btn) return;
    layoutState.musicCols = Number(btn.getAttribute('data-layout-musiccols')) || 4;
    applyLayoutState(true);
    notify('歌曲卡片每行 ' + layoutState.musicCols + ' 首');
  });
  if (layoutResetBtn) layoutResetBtn.addEventListener('click', function () {
    uiZoom = 1;
    layoutState = { sidebar: 64, chatList: 200, musicSide: 182, musicCols: 4 };
    try { localStorage.setItem(zoomKey, '1'); } catch (e) {}
    applyUiZoom(1, true);
    applyLayoutState(true);
    if (window.__musicResetButtonPos) { try { window.__musicResetButtonPos(); } catch (e) {} }
    notify('已恢复默认布局');
  });
  var musicBtnEdit = $('setMusicBtnEdit');
  if (musicBtnEdit) musicBtnEdit.addEventListener('click', function () {
    closeSettings();
    if (window.__setMainView) window.__setMainView('music');
    setTimeout(function () {
      if (window.__musicEnterButtonEdit) window.__musicEnterButtonEdit();
    }, 140);
  });
  var musicBtnReset = $('setMusicBtnReset');
  if (musicBtnReset) musicBtnReset.addEventListener('click', function () {
    if (window.__musicResetButtonPos) window.__musicResetButtonPos();
    notify('已恢复默认按键位置');
  });
  if (fullscreenBtn) fullscreenBtn.addEventListener('click', toggleFullscreenNow);
  if (fullscreenToggle) fullscreenToggle.addEventListener('change', function () {
    applyFullscreenBtnSetting(true);
    notify(fullscreenToggle.checked ? '已显示全屏按钮' : '已隐藏全屏按钮');
  });
  document.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    if (e.key === 'F11' || e.code === 'F11') {
      e.preventDefault();
      toggleFullscreenNow();
    }
  }, true);
  if (window.electronAPI && window.electronAPI.isFullscreen) {
    try {
      var fsInit = window.electronAPI.isFullscreen();
      if (fsInit && fsInit.then) fsInit.then(function (v) { setFullscreenUI(!!v); }).catch(function () {});
    } catch (e) {}
  }
  if (window.electronAPI && window.electronAPI.onFullscreenChange) {
    try { window.electronAPI.onFullscreenChange(setFullscreenUI); } catch (e) {}
  }
  if (rememberBoundsToggle) rememberBoundsToggle.addEventListener('change', function () {
    var on = !!rememberBoundsToggle.checked;
    saveWindowBehavior({ rememberWindowBounds: on });
    notify(on ? '已开启：下次启动恢复窗口大小和位置' : '已关闭：下次启动使用默认窗口大小');
  });
  if (closeActionSelect) closeActionSelect.addEventListener('change', function () {
    var action = closeActionSelect.value === 'quit' ? 'quit' : 'tray';
    closeActionSelect.value = action;
    saveWindowBehavior({ closeAction: action });
    notify(action === 'quit' ? '关闭窗口时将直接退出应用' : '关闭窗口时将最小化到托盘');
  });
  loadWindowBehavior();

  if (musicQualityRow) musicQualityRow.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-music-quality]') : null;
    if (!btn) return;
    var q = btn.getAttribute('data-music-quality');
    if (window.__musicSetQuality) window.__musicSetQuality(q);
    renderMusicSettings();
    notify('默认音质：' + (musicQualityNames[q] || q));
  });
  if (musicVolume) musicVolume.addEventListener('input', function () {
    var v = Number(musicVolume.value) || 0;
    if (window.__musicSetVolume) window.__musicSetVolume(v);
    if (musicVolumeVal) musicVolumeVal.textContent = Math.round(v) + '%';
  });
  if (musicAutoNext) musicAutoNext.addEventListener('change', function () {
    if (window.__musicSetAutoNext) window.__musicSetAutoNext(musicAutoNext.checked);
    notify(musicAutoNext.checked ? '播完会自动切到下一首' : '已关闭自动切下一首');
  });
  if (musicFallback) musicFallback.addEventListener('change', function () {
    if (window.__musicSetFallback) window.__musicSetFallback(musicFallback.checked);
    notify(musicFallback.checked ? '智能兼容模式已开启' : '智能兼容模式已关闭');
  });
  if (musicLoadQueueSelect) musicLoadQueueSelect.addEventListener('change', function () {
    var mode = musicLoadQueueSelect.value === 'list' ? 'list' : 'current';
    if (window.__musicSetLoadQueue) window.__musicSetLoadQueue(mode);
    musicLoadQueueSelect.value = mode;
    notify(mode === 'list' ? '播放时将载入当前列表' : '播放时仅载入当前歌曲');
  });
  if (musicTaskbarToggle) musicTaskbarToggle.addEventListener('change', function () {
    if (window.__musicSetTaskbarProgress) window.__musicSetTaskbarProgress(musicTaskbarToggle.checked);
    notify(musicTaskbarToggle.checked ? '任务栏播放进度条已开启' : '任务栏播放进度条已关闭');
  });
  if (musicPauseBufferToggle) musicPauseBufferToggle.addEventListener('change', function () {
    if (window.__musicSetPauseOnBuffer) window.__musicSetPauseOnBuffer(musicPauseBufferToggle.checked);
    notify(musicPauseBufferToggle.checked ? '缓存耗尽时会暂停等待' : '已关闭缓存耗尽时暂停');
  });
  function bindMusicNumberSetting(input, setter, label, unit) {
    if (!input) return;
    input.addEventListener('change', function () {
      var fn = window[setter];
      var v = fn ? fn(input.value) : input.value;
      input.value = String(v);
      notify(label + '：' + v + (unit || ''));
    });
  }
  bindMusicNumberSetting(musicStallTimeoutInput, '__musicSetStallTimeout', '播放卡死自动恢复', ' 秒');
  bindMusicNumberSetting(musicMaxRecoverInput, '__musicSetMaxRecover', '最大自动恢复次数', ' 次');
  bindMusicNumberSetting(musicResumeTimeoutInput, '__musicSetResumeTimeout', '播放恢复超时', ' 秒');
  if (musicAccountBtn) musicAccountBtn.addEventListener('click', function () {
    closeSettings();
    if (window.__setMainView) {
      window.__setMainView('music');
    } else {
      var navBtn = document.querySelector('.side-nav-btn[data-view="music"]');
      if (navBtn) navBtn.click();
    }
    setTimeout(function () {
      if (window.__musicOnEnter) window.__musicOnEnter();
      if (window.__musicOpenLogin) window.__musicOpenLogin();
    }, 90);
  });
  if (musicRefreshBtn) musicRefreshBtn.addEventListener('click', function () {
    if (window.__musicRefreshProfile) window.__musicRefreshProfile();
    setTimeout(renderMusicSettings, 1200);
  });
  if (musicClearHistoryBtn) musicClearHistoryBtn.addEventListener('click', function () {
    armClearButton(musicClearHistoryBtn, '清空历史', function () {
      if (window.__musicClearHistory) window.__musicClearHistory();
      renderMusicSettings();
    }, '播放历史已清空');
  });
  if (musicClearFavBtn) musicClearFavBtn.addEventListener('click', function () {
    armClearButton(musicClearFavBtn, '清空我喜欢', function () {
      if (window.__musicClearFavorites) window.__musicClearFavorites();
      renderMusicSettings();
    }, '我喜欢已清空');
  });
  window.__musicSettingsChanged = function () {
    var panel = mask.querySelector('[data-settings-panel="music"]');
    if (panel && panel.classList.contains('active')) renderMusicSettings();
  };
  loadLayoutSettings();

  function notify(msg) {
    try {
      if (window.showToast) window.showToast(msg);
    } catch (e) {}
  }

  function activateTab(name) {
    if (name !== 'theme') cancelThemeHold(true);
    Array.prototype.forEach.call(navItems, function (b) {
      b.classList.toggle('active', b.getAttribute('data-settings-tab') === name);
    });
    Array.prototype.forEach.call(panels, function (p) {
      p.classList.toggle('active', p.getAttribute('data-settings-panel') === name);
    });
    if (name === 'music') {
      renderMusicSettings();
      if (window.__musicSyncState) {
        try {
          window.__musicSyncState().then(function () { renderMusicSettings(); });
        } catch (e) {}
      }
    }
  }
  Array.prototype.forEach.call(navItems, function (b) {
    b.addEventListener('click', function () { activateTab(b.getAttribute('data-settings-tab')); });
  });

  function loadAuth() {
    try {
      var raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      var a = JSON.parse(raw);
      return a && a.user && a.user.id ? a : null;
    } catch (e) { return null; }
  }

  function renderAccount() {
    var auth = loadAuth();
    if (!auth) {
      if (acctAvatar) acctAvatar.textContent = '喵';
      if (acctName) acctName.textContent = '未登录';
      if (acctId) acctId.textContent = '登录后可同步聊天和好友';
      if (acctBtn) { acctBtn.style.display = ''; acctBtn.textContent = '去登录'; acctBtn.className = 'settings-pill-btn primary'; }
      ['settingsLogoutRow', 'settingsDeleteRow', 'settingsOwnerRow'].forEach(function (id) {
        var row = $(id); if (row) row.style.display = 'none';
      });
      return;
    }
    var srcAvatar = $('acctAvatar');
    if (acctAvatar) {
      if (srcAvatar && srcAvatar.innerHTML.trim()) acctAvatar.innerHTML = srcAvatar.innerHTML;
      else acctAvatar.textContent = '喵';
    }
    var srcName = $('acctName');
    var nm = (srcName && srcName.textContent && srcName.textContent !== '点击登录') ? srcName.textContent : (auth.user.nickname || auth.user.id);
    if (acctName) { acctName.textContent = nm; acctName.title = nm; }
    var myVisibleId = String(auth.user.visibleId || '').trim().toUpperCase();
    if (!myVisibleId && auth.user.profiles && auth.user.profiles[auth.user.id]) {
      myVisibleId = String(auth.user.profiles[auth.user.id].visibleId || '').trim().toUpperCase();
    }
    if (acctId) acctId.textContent = '可见 ID：' + (myVisibleId || '同步中…');
    if (acctBtn) { acctBtn.style.display = 'none'; }
    var logoutRow = $('settingsLogoutRow');
    if (logoutRow) logoutRow.style.display = '';
  }

  if (acctBtn) acctBtn.addEventListener('click', function () {
    if (loadAuth()) return;
    closeSettings();
    if (window.__setMainView) window.__setMainView('chat');
    var card = $('acctCard');
    if (card) card.click();
  });

  /* 聊天字体大小（真正作用在消息气泡上） */
  function fontLabelOf(v) {
    if (v <= 12.5) return '小';
    if (v <= 14) return '标准';
    if (v <= 15.5) return '偏大';
    return '大';
  }
  function applyChatFont(v, persist) {
    var n = Number(v);
    if (!isFinite(n)) n = 13.5;
    n = Math.max(12, Math.min(17, n));
    document.documentElement.style.setProperty('--chat-font-size', n + 'px');
    if (fontRange) fontRange.value = String(n);
    if (fontLabel) fontLabel.textContent = fontLabelOf(n);
    if (fontPreview) fontPreview.style.fontSize = n + 'px';
    if (persist) { try { localStorage.setItem(fontSizeKey, String(n)); } catch (e) {} }
  }
  var savedFont = 13.5;
  try {
    var fv = parseFloat(localStorage.getItem(fontSizeKey));
    if (isFinite(fv)) savedFont = Math.max(12, Math.min(17, fv));
  } catch (e) {}
  applyChatFont(savedFont, false);
  if (fontRange) fontRange.addEventListener('input', function () { applyChatFont(fontRange.value, true); });

  /* 新消息提示音 */
  function soundEnabled() {
    try { return localStorage.getItem(soundKey) !== '0'; } catch (e) { return true; }
  }
  if (soundChk) {
    soundChk.checked = soundEnabled();
    soundChk.addEventListener('change', function () {
      try { localStorage.setItem(soundKey, soundChk.checked ? '1' : '0'); } catch (e) {}
      notify(soundChk.checked ? '新消息提示音已开启' : '新消息提示音已关闭');
      if (soundChk.checked) window.__miaoPlayMsgSound && window.__miaoPlayMsgSound();
    });
  }
  var audioCtx = null;
  window.__miaoPlayMsgSound = function () {
    if (!soundEnabled()) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var now = audioCtx.currentTime;
      [880, 1174].forEach(function (freq, i) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        var t0 = now + i * 0.09;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.055, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0); o.stop(t0 + 0.18);
      });
    } catch (e) {}
  };

  function loadMeta() {
    if (!window.electronAPI || !window.electronAPI.getSettings) {
      if (metaEl) metaEl.textContent = 'v1.0.0';
      return;
    }
    window.electronAPI.getSettings().then(function (res) {
      if (!res || !res.ok) return;
      if (metaEl) metaEl.textContent = 'v' + (res.version || '1.0.0') + ' · Electron ' + (res.electron || '');
    }).catch(function () { if (metaEl) metaEl.textContent = 'v1.0.0'; });
  }

  function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return Math.round(n) + ' B';
    var units = ['KB', 'MB', 'GB', 'TB'];
    var v = n / 1024;
    var i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? v.toFixed(0) : (v >= 10 ? v.toFixed(1) : v.toFixed(2))) + ' ' + units[i];
  }

  function updateDirText(dir) {
    if (!downloadDirEl) return;
    downloadDirEl.textContent = dir || '未设置';
    downloadDirEl.title = dir || '';
  }

  function loadStorage() {
    if (!storageText) return;
    if (!window.electronAPI || !window.electronAPI.getStorageInfo) {
      storageText.textContent = '当前环境无法读取存储信息';
      if (storageFolder) storageFolder.textContent = '';
      return;
    }
    storageText.textContent = '正在计算…';
    if (storageFolder) storageFolder.textContent = '当前文件夹占用：计算中…';
    if (refreshStorageBtn) refreshStorageBtn.disabled = true;
    window.electronAPI.getStorageInfo().then(function (res) {
      if (refreshStorageBtn) refreshStorageBtn.disabled = false;
      if (!res || !res.ok) {
        storageText.textContent = (res && res.error) || '读取存储信息失败';
        if (storageFolder) storageFolder.textContent = '';
        return;
      }
      if (res.dir) updateDirText(res.dir);
      var d = res.disk || {};
      var p = Math.max(0, Math.min(100, Number(d.percent) || 0));
      if (storagePercent) storagePercent.textContent = p + '%';
      if (storageBar) storageBar.style.width = p + '%';
      if (d.total) {
        storageText.textContent = '已用 ' + formatBytes(d.used) + ' / 共 ' + formatBytes(d.total) + ' · 可用 ' + formatBytes(d.free);
      } else {
        storageText.textContent = '未能读取磁盘容量';
      }
      if (storageFolder) {
        var sz = formatBytes(res.folderBytes || 0);
        if (res.folderTruncated) sz += '+';
        storageFolder.textContent = '当前文件夹占用：' + sz + (res.folderTruncated ? '（文件较多，统计可能未完成）' : '');
      }
    }).catch(function () {
      if (refreshStorageBtn) refreshStorageBtn.disabled = false;
      storageText.textContent = '读取存储信息失败';
    });
  }

  if (changeDirBtn) changeDirBtn.addEventListener('click', function () {
    if (!window.electronAPI || !window.electronAPI.chooseDownloadDir) return;
    changeDirBtn.disabled = true;
    window.electronAPI.chooseDownloadDir().then(function (res) {
      changeDirBtn.disabled = false;
      if (!res || !res.ok) { notify((res && res.error) || '选择文件夹失败'); return; }
      if (res.canceled) return;
      updateDirText(res.dir);
      notify('存储位置已更改');
      loadStorage();
    }).catch(function () {
      changeDirBtn.disabled = false;
      notify('选择文件夹失败');
    });
  });

  if (openDirBtn) openDirBtn.addEventListener('click', function () {
    if (!window.electronAPI || !window.electronAPI.openDownloadDir) return;
    window.electronAPI.openDownloadDir().then(function (res) {
      if (!res || !res.ok) notify((res && res.error) || '打开文件夹失败');
    }).catch(function () { notify('打开文件夹失败'); });
  });

  if (refreshStorageBtn) refreshStorageBtn.addEventListener('click', function () {
    loadStorage();
  });

  if (clearBtn) clearBtn.addEventListener('click', function () {
    if (!window.electronAPI || !window.electronAPI.clearAppCache) return;
    clearBtn.disabled = true;
    window.electronAPI.clearAppCache().then(function (res) {
      clearBtn.disabled = false;
      notify(res && res.ok ? '缓存已清理' : ((res && res.error) || '清理缓存失败'));
      if (res && res.ok) loadStorage();
    }).catch(function () {
      clearBtn.disabled = false;
      notify('清理缓存失败');
    });
  });

  function openSettings(tab) {
    var view = document.body.getAttribute('data-view');
    var name = tab || (view === 'music' ? 'music' : 'account');
    activateTab(name);
    renderAccount();
    loadMeta();
    loadStorage();
    if (name === 'music') renderMusicSettings();
    mask.classList.add('show');
  }
  function closeSettings() { cancelThemeHold(true); mask.classList.remove('show'); }

  openBtn.addEventListener('click', function () { openSettings(); });
  var musicSettingsBtn = $('mMusicSettingsBtn');
  if (musicSettingsBtn) musicSettingsBtn.addEventListener('click', function () { openSettings('music'); });
  if (closeBtn) closeBtn.addEventListener('click', closeSettings);
  mask.addEventListener('click', function (e) { if (e.target === mask) closeSettings(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (mask.classList.contains('show')) closeSettings();
  });
})();

/* ====================== 全局液态玻璃点击水波纹 ====================== */
(function () {
  'use strict';
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch (e) {}
  var selector = '.side-nav-btn, .sidebar-settings-btn, .settings-nav-item, .settings-pill-btn, .parse-btn, .download-btn, .soft-btn, .chat-send-btn, .chat-login-btn, .history-item, .chat-row, .history-toggle-btn';
  document.addEventListener('pointerdown', function (e) {
    if (e.button != null && e.button !== 0) return;
    var target = e.target && e.target.closest ? e.target.closest(selector) : null;
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
    var rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var size = Math.max(rect.width, rect.height) * 1.45;
    var ripple = document.createElement('span');
    ripple.className = 'miao-ripple';
    ripple.style.width = size + 'px';
    ripple.style.height = size + 'px';
    ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
    ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
    target.appendChild(ripple);
    setTimeout(function () { try { ripple.remove(); } catch (err) {} }, 660);
  }, true);
})();
/* ====================== 用户协议与免责声明（设置 → 关于喵喵酱） ====================== */
(function () {
  'use strict';
  var mask = document.getElementById('agreementMask');
  var openBtn = document.getElementById('settingsAgreementBtn');
  var closeBtn = document.getElementById('agreementClose');
  if (!mask || !openBtn) return;
  function openAgreement() {
    mask.classList.add('show');
    var body = mask.querySelector('.agreement-body');
    if (body) body.scrollTop = 0;
  }
  function closeAgreement() {
    mask.classList.remove('show');
  }
  openBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    openAgreement();
  });
  if (closeBtn) closeBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    closeAgreement();
  });
  mask.addEventListener('click', function (e) {
    if (e.target === mask) closeAgreement();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && mask.classList.contains('show')) {
      e.preventDefault();
      e.stopPropagation();
      closeAgreement();
    }
  }, true);
})();
