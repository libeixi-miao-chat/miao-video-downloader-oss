# Code Signing Policy（代码签名策略）

**Free code signing provided by SignPath.io, certificate by SignPath Foundation.**

本项目（视频下载喵喵酱 · 电脑版客户端）的正式发布版本由 SignPath Foundation 提供的免费开源代码签名证书签名。

## 团队与角色

- **项目所有者 / 维护者**：li-beixi（<https://gitee.com/li-beixi>）
- **Committers and reviewers（提交者与审核者）**：li-beixi
- **Approvers（发布审批者）**：li-beixi

所有代码变更通过公开仓库提交记录进行审核，发布版本由项目所有者批准并构建。

## 签名对象

- 仅对本仓库公开源码构建出的客户端主程序（`视频下载喵喵酱.exe`）和 Windows 安装程序（`视频下载喵喵酱-电脑版安装程序.exe`）签名。
- 签名产物不包含服务器密钥、账号数据、SVIP/登录码、个人隐私配置或第三方版权表情素材。

## 构建来源

- 发布产物必须由公开仓库源码构建，不加入未公开的修改。
- 发布前保留构建日志和产物 SHA-256 校验值。

## 发布渠道

- Gitee 仓库 Releases：<https://gitee.com/li-beixi/miao-video-downloader/releases>
- 项目主页：<https://gitee.com/li-beixi/miao-video-downloader>

## 隐私政策

见 [PRIVACY.md](PRIVACY.md)。本程序不会向其他网络系统传输信息，除非由用户或安装、运行本程序的人员明确请求。

## 问题反馈

如发现签名版本被误报、文件损坏或安全问题，请通过仓库维护者提供的私下渠道反馈，不要公开提交安全 Issue（见 [SECURITY.md](SECURITY.md)）。