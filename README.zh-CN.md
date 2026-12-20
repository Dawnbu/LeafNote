# LeafNote

[English](README.md) · **简体中文**

**一款本地优先的 Markdown 桌面阅读器和编辑器。**

[![最新版本](https://img.shields.io/github/v/release/Dawnbu/LeafNote?label=Release)](https://github.com/Dawnbu/LeafNote/releases/latest) [![构建检查](https://github.com/Dawnbu/LeafNote/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Dawnbu/LeafNote/actions/workflows/check.yml)

[下载 Windows 版](https://github.com/Dawnbu/LeafNote/releases/latest) · [功能](#功能) · [从源码运行](#从源码运行) · [项目文档](#项目文档) · [反馈问题](https://github.com/Dawnbu/LeafNote/issues/new)

在一个窗口中打开项目文档、笔记目录和独立 Markdown 文件。左侧浏览文件，中间阅读或编辑，右侧通过文档大纲定位章节。LeafNote 直接读取磁盘上的文件，核心功能可离线使用。

![LeafNote 在 Windows 上的实际界面。左侧为工作空间和外部文件，中间显示中文 Markdown、Mermaid 和表格，右侧为文档大纲。](docs/leafnote-screenshot.png)

## 安装

1. 打开 [GitHub Releases](https://github.com/Dawnbu/LeafNote/releases/latest)，在 **Assets** 中下载 `LeafNote_<版本>_x64-setup.exe`。
2. 运行安装程序并打开 LeafNote。可在 **设置 → 语言** 中切换简体中文和英文。重启后会保留选择。
3. 选择 **打开文件夹** 来浏览项目文档，或选择 **打开文件** 直接阅读 `.md` 或 `.markdown` 文件。也可以把文件或目录拖进窗口。

### 支持的平台

Windows x64 是当前正式打包和验收的平台。安装依赖 Microsoft Edge WebView2，缺少运行时时安装程序会尝试联网获取。

macOS 和 Linux 已纳入构建检查配置，当前发布不提供这两个平台的安装包，原生运行仍待实机验证。

### 更新 LeafNote

从 v0.1.1 起，官方 Windows 安装版可在 **设置 → 关于 → 更新** 中查询 GitHub 最新正式版，下载并验证安装包签名，保存会话和草稿后安装并重启。

从 v0.1.0 或未配置更新公钥的源码构建升级时，请到发布页手动下载安装。Tauri 更新签名用于校验下载内容，Windows 安装程序目前没有 Authenticode 代码签名。

## 功能

| 场景 | 能力 |
| --- | --- |
| 浏览文档 | 多工作空间、独立外部文件、标签页、最近打开、收藏和会话恢复。拖动左栏各区块的把手可调整顺序，也可在“当前打开”中一键关闭全部文档 |
| 阅读与渲染 | CommonMark、GFM、Shiki 代码高亮、由 KaTeX 渲染的 LaTeX 数学公式、Mermaid 图表、表格、脚注、引用提示及 Obsidian 风格链接 |
| 定位内容 | 可折叠大纲、阅读位置恢复、文内查找和工作空间搜索。每篇文档可保存一个阅读书签，点击 `[[笔记#标题]]` 可在右栏预览关联笔记 |
| 修改文件 | 默认以只读模式打开。点铅笔从当前阅读位置进入单栏实时预览，点击渲染块可编辑对应 Markdown，也可切到源码或分屏。再次点铅笔返回阅读。保存时保留编码及换行风格 |
| 导出与布局 | Markdown、HTML、Windows PDF 导出与打印预览。通过 **Aa** 调整字号、字体和阅读宽度。主题可选浅色、深色或跟随系统，日间和夜间纸色分别保存 |

自动保存和网络图片默认关闭。文件夹外的本地资源需要通过文件或文件夹选择器授权。应用不依赖云端服务，也不上传文档内容。

喜欢暖色调时，点 **Aa → 浅色 → 暖棕**。换成“暖纸”可保留同样的纸面底色，强调色变为绿色。在设置中也可以调整这些选项。

### 常用快捷键

| 操作 | Windows |
| --- | --- |
| 打开文件 / 打开文件夹 | `Ctrl+O` / `Ctrl+Shift+O` |
| 快速打开 / 命令面板 | `Ctrl+P` / `Ctrl+Shift+P` |
| 文内查找 / 工作空间搜索 | `Ctrl+F` / `Ctrl+Shift+F` |
| 编辑时返回阅读 / 源码 / 分屏 | `Ctrl+1` / `Ctrl+2` / `Ctrl+3` |
| 调整左栏区块位置 | 聚焦拖动把手后按 `Alt+↑` / `Alt+↓` |
| 保存 / 关闭标签 | `Ctrl+S` / `Ctrl+W` |
| 切换工作空间栏 / 文档大纲 | `Ctrl+B` / `Ctrl+Shift+B` |
| 阅读时切换沉浸模式 / 大纲 / 书签 | `F` / `T` / `M` |
| 沉浸模式 / 全屏 | `Ctrl+Shift+L` / `F11` |

## 从源码运行

需要 Node.js 24、pnpm（与 [package.json](package.json) 中的 `packageManager` 一致）、Rust stable 和对应平台的 Tauri 系统依赖。Windows 上需安装 MSVC C++ Build Tools 及 WebView2。见 [Tauri 环境准备](https://v2.tauri.app/start/prerequisites/)。

```bash
git clone https://github.com/Dawnbu/LeafNote.git
cd LeafNote
pnpm install --frozen-lockfile
pnpm tauri dev
```

桌面开发使用 `pnpm tauri dev`，其中包括文件系统和原生对话框。`pnpm dev` 单独启动前端，只适用于浏览器界面调试。

### 测试和打包

```bash
pnpm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm exec playwright install chromium
pnpm test:e2e
pnpm tauri build --ci
```

在 Windows 上构建的 NSIS 安装包位于 `src-tauri/target/release/bundle/nsis/`。

### 项目结构

| 路径 | 内容 |
| --- | --- |
| [`src/`](src/) | React / TypeScript 界面、会话状态、Markdown 渲染、编辑和导航 |
| [`src-tauri/`](src-tauri/) | Tauri 2 / Rust 本地文件访问、监听、搜索、系统集成和打印 |
| [`tests/`](tests/) | 渲染单测、浏览器界面测试和 Windows 桌面回归 |

## 项目文档

[架构](docs/zh-CN/Overview.md) · [调用链](docs/zh-CN/Flow.md) · [开发记录](docs/zh-CN/Dev-Log.md) · [验收记录](docs/zh-CN/QA.md) · [Windows 发布指南](docs/zh-CN/Release.md)

## 反馈与贡献

遇到问题时，请提交 [Issue](https://github.com/Dawnbu/LeafNote/issues/new)，附上 LeafNote 版本、操作系统、复现步骤，以及可分享的最小 Markdown 样例。贡献请从 `main` 派生开发分支，运行相关测试后提交以 `main` 为目标的 Pull Request。

## 许可证

LeafNote 采用 [MIT 许可证](LICENSE)。第三方依赖适用其各自的许可证。
