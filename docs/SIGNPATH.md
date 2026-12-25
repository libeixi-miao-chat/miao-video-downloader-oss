# 申请 SignPath Foundation 免费代码签名

## 目标

通过开源项目免费代码签名，让 Windows 智能应用控制（Smart App Control）认可安装程序的有效签名，减少“智能应用控制已阻止可能不安全的应用”弹窗。

## 申请条件核对

根据 SignPath Foundation 条款（提交前请以官网最新条款为准）：

- [x] 使用 OSI 认可的开源许可证（本仓库默认 MIT，见 `LICENSE`）。
- [x] 代码公开在公共仓库：<https://gitee.com/li-beixi/miao-video-downloader>（已公开推送）。
- [x] 项目持续维护、已经发布过可安装版本。
- [x] 有公开的下载页或发布说明（可在仓库 Releases / Gitee 发布页放说明和最新安装包）。
- [x] 签名包内不能包含闭源/专有组件：`dist/output/lib/tencent-chat.js` 与 `tim-upload-plugin.js` 已核对为 npm 官方包 `@tencentcloud/chat@3.6.7`、`tim-upload-plugin@1.4.3` 的原文件，采用 ISC 开源许可证，许可证全文已放入 `licenses/ISC-TencentCloud-IM.txt`；`music-server/` 为本项目自行编写的酷狗接口适配代码，无第三方代码和额外许可要求。
- [x] 确认公开仓库不包含第三方版权表情包、QQ 黄脸、预设头像或未授权图片（本仓库已用占位文件排除）。
- [x] 公开仓库内不能包含任何密钥、登录码、服务器配置或个人数据（本仓库已清理）。
- [x] 在项目主页写明代码签名策略（见 `CODE_SIGNING_POLICY.md`）。

## 需要补充的仓库文件（申请前）

1. 公开仓库地址（Gitee 或 GitHub），例如 `https://gitee.com/li-beixi/miao-video-downloader`。
2. 已发布安装包与下载页说明（可以先用当前未签名安装包做“已发布版本”证明）。
3. `CODE_SIGNING_POLICY.md`：说明发布版本由 SignPath Foundation 免费签名、构建来源及问题反馈方式。
4. 处理第三方 SDK 许可：
   - 已完成：腾讯云 Chat Web SDK 与上传插件均为 ISC 开源许可证，来源为 npm 官方包，已补充 `licenses/ISC-TencentCloud-IM.txt` 并在 `THIRD_PARTY_NOTICES.md` 中声明。
5. 已完成：`music-server/` 为本项目自行编写的酷狗接口适配代码，未复制第三方开源项目代码，无额外第三方许可。

## 申请流程

1. 已将本目录初始化为公共仓库并推送：<https://gitee.com/li-beixi/miao-video-downloader>（不提交 `node_modules/`、`release/`、证书或任何密钥）。
2. 在仓库创建 Release，上传当前未签名安装包和安装说明。
3. 到 `https://signpath.org/` 填写申请表，提交：
   - 仓库地址；
   - 下载页地址；
   - 软件简介（Electron 桌面工具：抖音视频下载、刷视频、音乐、朋友聊天）；
   - 许可证（MIT）；
   - 联系邮箱。
4. 通过审核后，按 SignPath 指引接入 GitHub Actions / Azure DevOps 等 CI 签名流程：
   - 构建产物 `release/视频下载喵喵酱-电脑版安装程序.exe`；
   - 同时对主程序 `视频下载喵喵酱.exe` 和安装程序签名；
   - 保留构建日志和产物哈希。

## 签名后的变化

- 安装界面“发布者”显示为 **SignPath Foundation**（不是个人姓名）。
- Windows 智能应用控制会因为存在受信任 CA 颁发的有效签名而放行。
- SmartScreen 信誉仍需随着版本发布逐步积累，首次下载可能仍有普通提示，但不影响智能应用控制的签名校验。