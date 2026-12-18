# Windows 发布

[English](../Release.md) · **简体中文** · [返回首页](../../README.zh-CN.md)

## 首次配置更新签名

在本地运行 `pnpm tauri signer generate -w <仓库外的密钥路径>`，为私钥设置密码并妥善备份。后续正式版本需要继续使用同一把私钥，已安装的版本会使用内置公钥校验更新。[Tauri 签名指南](https://v2.tauri.app/plugin/updater/#signing-updates)

在 GitHub 仓库的 **Settings → Environments** 新建 `release`，添加以下配置。

| 类型 | 名称 | 值 |
| --- | --- | --- |
| Variable | `TAURI_SIGNING_PUBLIC_KEY` | 生成的 `.pub` 文件内容 |
| Secret | `TAURI_SIGNING_PRIVATE_KEY` | 生成的私钥文件内容 |
| Secret | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | 私钥密码 |

若需要限制谁能触发正式版构建，请在仓库的 tag ruleset 中限制 `v*` 标签的创建。GitHub Actions 使用 `release` 环境的凭证，日常开发和 PR 构建无需配置密钥。

## 构建并发布

1. 确认 `package.json`、`src-tauri/Cargo.toml` 和 `src-tauri/tauri.conf.json` 的版本号一致。同步更新 `src-tauri/Cargo.lock` 中的 LeafNote 版本，通过[验收检查](QA.md)后合并到 `main`。
2. 从包含该版本的 `main` 提交创建并推送 `vX.Y.Z` 格式的标签。标签应为应用版本号加前缀 `v`。
3. 等待 [Draft a Windows release](../../.github/workflows/release.yml) 工作流创建草稿，确认附件中有 Windows x64 安装包、对应的 `.exe.sig` 和 `latest.json`。核对清单版本、`windows-x86_64` 下载地址和签名与上传的安装包一致。
4. 确认版本标签，填写发行说明并发布为最新正式版本。官方 Windows v0.1.1 及以上版本会通过[最新更新清单](https://github.com/Dawnbu/LeafNote/releases/latest/download/latest.json)检查更新。
