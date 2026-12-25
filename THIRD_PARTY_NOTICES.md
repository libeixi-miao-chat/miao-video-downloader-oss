# 第三方组件与素材说明

本项目代码采用 MIT License，但仓库中包含或依赖的以下第三方内容不属于 MIT 授权范围，其权利归原权利人所有：

- **Electron**：MIT License，版权归 Electron 及其贡献者。
- **Tencent Cloud Chat Web SDK**（`dist/output/lib/tencent-chat.js`、`dist/output/lib/tim-upload-plugin.js`）：来自 npm 官方包 `@tencentcloud/chat@3.6.7` 与 `tim-upload-plugin@1.4.3`，采用 **ISC License**（OSI 认可的开源许可证，发布者为 Tencent Cloud Terminal R&D Center），许可证全文见 `licenses/ISC-TencentCloud-IM.txt`。仓库中两个文件与官方 npm 包 `index.js` 的 SHA-256 完全一致（`5F79C963...4BFE87` 与 `FCBB109A...C5C89A1`）。
- **axios、crypto-js、node-forge、big-integer、pako、qrcode、form-data 等 npm 依赖**：分别遵循其各自的开源许可证，安装依赖后其许可证文件位于 `node_modules` 对应目录。
- **`music-server/` 中的酷狗概念版接口适配代码**：由项目维护者整理；如其中包含来自第三方开源项目的代码，请在公开发布前补充其原始许可证和署名，或替换为自行实现的代码。
- **默认头像、背景图、应用图标**（`dist/output/assets/avatars/`、`dist/output/assets/backgrounds/`、`dist/output/miao-logo.*`、`dist/output/moments_cover.jpg`、`build/icon.ico`）：项目内使用的视觉素材；如涉及第三方素材，请确认授权后再公开。
- **第三方表情包、QQ 黄脸、预设头像**：未包含在公开仓库中；`stickers-data.js` 与 `preset-avatars.js` 为空占位文件。请勿将未获授权的第三方图片素材提交到公开仓库。

发布仓库前，请根据实际使用的第三方 SDK 和素材补充对应许可证文本或替换为可公开的内容。

目前已核对：腾讯云 Chat Web SDK 与上传插件为 ISC 开源许可证，许可证全文已补充到 `licenses/ISC-TencentCloud-IM.txt`。