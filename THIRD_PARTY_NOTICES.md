# 第三方组件与素材说明

本项目代码采用 MIT License，但仓库中包含或依赖的以下第三方内容不属于 MIT 授权范围，其权利归原权利人所有：

- **Electron**：MIT License，版权归 Electron 及其贡献者。
- **Tencent Cloud IM Web SDK**（`dist/output/lib/tencent-chat.js`、`dist/output/lib/tim-upload-plugin.js`）：版权归腾讯云及其关联公司所有，按其 SDK 许可使用。若需将该仓库提交给要求“全部组件均为 OSI 开源许可证”的签名项目，应确认 SDK 许可是否满足要求，或改为从官方渠道单独获取。
- **axios、crypto-js、node-forge、big-integer、pako、qrcode、form-data 等 npm 依赖**：分别遵循其各自的开源许可证，安装依赖后其许可证文件位于 `node_modules` 对应目录。
- **`music-server/` 中的酷狗概念版接口适配代码**：由项目维护者整理；如其中包含来自第三方开源项目的代码，请在公开发布前补充其原始许可证和署名，或替换为自行实现的代码。
- **默认头像、背景图、应用图标**（`dist/output/assets/avatars/`、`dist/output/assets/backgrounds/`、`dist/output/miao-logo.*`、`dist/output/moments_cover.jpg`、`build/icon.ico`）：项目内使用的视觉素材；如涉及第三方素材，请确认授权后再公开。
- **第三方表情包、QQ 黄脸、预设头像**：未包含在公开仓库中；`stickers-data.js` 与 `preset-avatars.js` 为空占位文件。请勿将未获授权的第三方图片素材提交到公开仓库。

发布仓库前，请根据实际使用的第三方 SDK 和素材补充对应许可证文本或替换为可公开的内容。