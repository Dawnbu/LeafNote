# Windows 发布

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

1. 确认 `package.json`、`src-tauri/Cargo.toml` 和 `src-tauri/tauri.conf.json` 的正式版版本一致，并把改动合并到 `main`。
2. 从包含该版本的 `main` 提交创建并推送版本标签，例如 `v0.1.1`。
3. 等待 **Draft a Windows release** 工作流创建草稿，确认 Assets 中有 Windows x64 的 `_x64-setup.exe`、对应 `.sig` 与 `latest.json`，并确认清单中的 `windows-x86_64` 安装包链接指向这个版本。
4. 填写发行说明并发布为最新正式版本。已安装的官方 v0.1.1 或更高版本会从最新正式版本的清单检查更新。
