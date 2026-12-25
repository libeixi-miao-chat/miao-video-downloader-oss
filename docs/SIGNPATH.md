# 申请 SignPath Foundation 免费代码签名

## 目标

通过开源项目免费代码签名，让 Windows 智能应用控制（Smart App Control）认可安装程序的有效签名，减少“智能应用控制已阻止可能不安全的应用”弹窗。

## 申请条件核对

根据 SignPath Foundation 条款（提交前请以官网最新条款为准）：

- [x] 使用 OSI 认可的开源许可证（本仓库默认 MIT，见 `LICENSE`）。
- [x] 代码公开在公共仓库（待上传到 Gitee / GitHub）。
- [x] 项目持续维护、已经发布过可安装版本。
- [x] 有公开的下载页或发布说明（可在仓库 Releases / Gitee 发布页放说明和最新安装包）。
- [ ] 签名包内不能包含闭源/专有组件（需处理 `dist/output/lib/tencent-chat.js`、`tim-upload-plugin.js` 的 SDK 许可问题，以及确认 `music-server/` 代码来源与许可证）。
- [ ] 确认公开仓库不包含第三方版权表情包、QQ 黄脸、预设头像或未授权图片（本仓库已用占位文件排除）。
- [ ] 公开仓库内不能包含任何密钥、登录码、服务器配置或个人数据（本仓库已清理）。
- [ ] 在项目主页写明代码签名策略（可参考 SignPath 文档的 Code Signing Policy 模板）。

## 需要补充的仓库文件（申请前）

1. 公开仓库地址（Gitee 或 GitHub），例如 `https://gitee.com/li-beixi/miao-video-downloader`。
2. 已发布安装包与下载页说明（可以先用当前未签名安装包做“已发布版本”证明）。
3. `CODE_SIGNING_POLICY.md`：说明发布版本由 SignPath Foundation 免费签名、构建来源及问题反馈方式。
4. 处理第三方 SDK 许可：
   - 方案 A：确认腾讯云 IM Web SDK 的许可满足 SignPath 要求，并在 `THIRD_PARTY_NOTICES.md` 中保留完整声明；
   - 方案 B：将 `tencent-chat.js`、`tim-upload-plugin.js` 改为构建时从官方渠道获取，或改为不随源码分发的依赖。
5. 如 `music-server/` 含第三方代码，补充原始项目地址与许可证，或替换为自行编写的实现。

## 申请流程

1. 将本目录初始化为公共仓库并推送（不要提交 `node_modules/`、`release/`、证书或任何密钥）。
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