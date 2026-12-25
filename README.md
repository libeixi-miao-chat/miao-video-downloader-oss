# 视频下载喵喵酱 · 电脑版客户端

基于 Electron 的 Windows 桌面客户端，提供抖音视频下载、刷视频、原生音乐页和邀请制好友聊天。

> 本仓库只包含**电脑版客户端源码**。聊天后端、账号数据、SVIP/好友关系、服务器配置和密钥不在本仓库内，仍由项目所有者独立持有和运营。客户端默认连接公开后端地址 `https://miao-chat-pages.pages.dev`，也可以自行修改 `main.cjs` 中的 `CHAT_API_BASE` 接入其他兼容后端。

## 功能

- **视频下载**：粘贴一条或多条抖音分享链接，自动逐条解析、保存无水印原画，保留解析记录。
- **刷视频**：内置抖音官方网页版，可一键开启精简画面隐藏干扰元素。
- **音乐**：原生音乐页，支持搜索、歌单、播放与酷狗概念版账号登录（需要在本地配置中填入自己的接口参数）。
- **好友聊天**：电脑与手机同账号互通，支持好友单聊、已读回执、表情、朋友圈、戳一戳/暴雨互动、主题外观等。
- **桌面体验**：浅色蓝白双栏界面、系统托盘、单实例运行、开机启动、硬件加速开关、自定义背景等。

## 环境要求

- Windows 10/11 x64
- Node.js 22+（自带 npm）
- 构建安装包需要网络下载 Electron 与 NSIS 工具链

## 本地运行与构建

```powershell
npm install
npm start

# 只生成未打包目录，便于调试
npm run build:dir

# 生成 NSIS 安装包，输出在 release/
npm run build
```

构建产物：`release/视频下载喵喵酱-电脑版安装程序.exe`。

> 首次执行 `npm install` 会下载 Electron 44.4.3，`npm run build` 还会下载 NSIS 打包工具，需要等待几分钟。

## 目录结构

```text
main.cjs                  Electron 主进程：窗口、下载解析、代理、聊天请求
preload.cjs               预加载桥接（安全暴露最小 IPC 能力）
music.cjs                 音乐模块主进程封装
dist/output/              前端页面与静态资源
  index.html              主界面
  chat-feed.js            聊天、朋友圈、主题、戳一戳等前端逻辑
  music.js                音乐页逻辑
  poke-battle.js/.css     戳一戳全屏特效
  feed.html               刷视频页
  lib/                    腾讯云 IM Web SDK
  assets/                 默认头像、背景图等
  stickers-data.js        贴纸数据占位（见下方“资源说明”）
  preset-avatars.js       预设头像占位（见下方“资源说明”）
music-server/             自行编写的酷狗概念版接口适配层源码（不含 node_modules）
  util/                   请求、签名、配置等
  module/                 各接口模块
build/icon.ico            安装包与窗口图标
docs/SIGNPATH.md          申请 SignPath 免费签名的说明与清单
```

## 资源与配置说明

为了让仓库可以公开发布，以下内容**没有**按原样提交：

- **第三方版权表情包 / QQ 黄脸 / 预设头像**：`qqfaces/`、原 `stickers-data.js`、原 `preset-avatars.js` 未包含在仓库中，当前使用空占位文件；界面已实现空数据兜底。如需完整表情，请放入你有权使用的素材。
- **酷狗接口配置**：`music-server/util/config.json` 中的第三方登录密钥已清空为占位值。要使用音乐登录相关功能，请填入你从合法渠道获得的参数。
- **账号、后端、SVIP、好友与聊天数据**：不包含在仓库中，也不随客户端分发。

详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 安全说明

- 仓库内不包含任何服务器密钥、数据库配置、`.env`、签名证书或私钥。
- 客户端不保存用户密码；登录态保存在本机用户目录。
- 发现安全问题请不要公开提交 Issue，详见 [SECURITY.md](SECURITY.md)。

## 许可证

本项目采用 [MIT License](LICENSE)。第三方组件和素材的权利归各自作者所有，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## Code signing policy（代码签名策略）

**Free code signing provided by SignPath.io, certificate by SignPath Foundation.**

开源项目使用 SignPath Foundation 的免费代码签名，用于消除 Windows 智能应用控制 / 未知发布者拦截。团队角色、签名对象和构建来源见 [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md)，隐私说明见 [PRIVACY.md](PRIVACY.md)，申请条件和步骤见 [docs/SIGNPATH.md](docs/SIGNPATH.md)。