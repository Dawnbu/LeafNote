<p align="center">
  <img src="docs/leafnote-banner.svg" width="100%" alt="LeafNote">
</p>

<p align="center">
  <strong>本地 Markdown 阅读器，记得你上次读到哪。</strong><br>
  打开文件夹就能读，想改几行时再点铅笔。
</p>

<p align="center">
  <a href="https://github.com/Dawnbu/LeafNote/releases/latest"><img src="https://img.shields.io/github/v/release/Dawnbu/LeafNote?style=flat-square&amp;color=26644e&amp;label=release" alt="最新版本"></a>
  <a href="https://github.com/Dawnbu/LeafNote/actions/workflows/check.yml"><img src="https://img.shields.io/github/actions/workflow/status/Dawnbu/LeafNote/check.yml?branch=main&amp;style=flat-square&amp;label=checks&amp;color=26644e" alt="构建和测试状态"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-b4713e?style=flat-square" alt="MIT 许可证"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/Dawnbu/LeafNote/releases/latest">下载 Windows x64 版 ↓</a></strong> &nbsp;·&nbsp; <a href="#项目文档">项目文档</a> &nbsp;·&nbsp; <a href="README.md" lang="en">English</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/leafnote-screenshot-dark.png">
  <img src="docs/leafnote-screenshot.png" width="100%" alt="LeafNote 中打开的《消息队列与异步处理》，左侧是文件树和当前打开的文档，右侧是可跳转的章节大纲。">
</picture>

## 快速开始

1. 打开[最新发布页](https://github.com/Dawnbu/LeafNote/releases/latest)，在 **Assets** 下下载并运行以 `_x64-setup.exe` 结尾的安装包。
2. 把一篇 Markdown 文档或整个文件夹拖进窗口。按 <kbd>F</kbd> 收起两侧面板，再按一次就能恢复。
3. 如需切换中英文，打开 **设置 → 外观与阅读 → 语言**。下次启动时会沿用你的选择。

LeafNote 直接读写原目录中的 `.md` 和 `.markdown` 文件。无需注册或导入，离线也能阅读、搜索和编辑。

## 用 LeafNote 读长文

**不用离开当前页就能查阅另一篇笔记。** 读到 `[[事务消息与发件箱#失败重试]]` 这样的链接，点一下就能在右栏预览对应章节。想深入了解可以点“打开全文”，看完关掉预览，大纲就回来了。

**把书签留给值得回看的段落。** LeafNote 会自动恢复上次的阅读位置。比如读到第三章时，按 <kbd>M</kbd> 标记一张表格。读到第七章再关掉软件，下次打开仍会回到第七章，点大纲里的“我的书签”就能跳回那张表。每篇文档可以保留一个书签。

**白天和夜晚可以用不同的纸色。** 点 **Aa** 调整字体、字号和正文宽度。浅色下，“暖棕”和“暖纸”用的是同一种纸面底色，前者用棕色标出当前章节，后者用绿色。切到深色后可以另选夜间纸色，两套偏好分别保存。

**读到哪，改到哪。** 文档默认以阅读模式打开。点一下需要修改的段落，再点铅笔，就能从附近开始编辑。可以直接在实时预览里改，也可以切到源码或分屏。按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存，再点铅笔回到阅读模式。

<details>
<summary><strong>文件管理、Markdown 支持与导出</strong></summary>

- **工作空间**　同时打开多个文件夹和独立文件，拖动标签页和左栏区块调整顺序。可从收藏或最近打开找回文档，也能在“当前打开”里一键关闭全部标签。
- **排版与渲染**　支持 CommonMark、GitHub 风格 Markdown、表格、脚注和提示块。代码用 Shiki 高亮，流程图用 Mermaid 绘制，LaTeX 公式由 KaTeX 渲染。
- **本地文件**　保存时保留原文件的编码和换行风格。自动保存和网络图片默认关闭。要读取已打开目录以外的资源，可通过文件或文件夹选择器授权。
- **导出**　可另存为 Markdown 或 HTML，在 Windows 上还可以预览打印效果或导出 PDF。

</details>

<details>
<summary><strong>Windows 快捷键</strong></summary>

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

</details>

<details>
<summary><strong>Windows 更新与平台支持</strong></summary>

目前提供 Windows x64 安装包。如果电脑缺少 Microsoft Edge WebView2，安装程序会尝试联网下载。macOS 和 Linux 已纳入持续集成检查，仍待桌面实机验证，暂未提供安装包。

官方 v0.1.1 及以上版本可在 **设置 → 关于 → 更新** 中升级。LeafNote 会查询 GitHub 最新正式版，验证 Tauri 更新签名，保存会话和草稿，安装完成后重启。

从 v0.1.0 或未配置更新公钥的本地构建升级时，请手动下载 [Windows 安装包](https://github.com/Dawnbu/LeafNote/releases/latest)。安装程序目前没有 Windows Authenticode 代码签名。

</details>

## 从源码运行

需要 Node.js 24、pnpm（与 [package.json](package.json) 中的 `packageManager` 一致）、Rust stable 和对应平台的 Tauri 系统依赖。Windows 上需安装 MSVC C++ Build Tools 及 WebView2。见 [Tauri 环境准备](https://v2.tauri.app/start/prerequisites/)。

```bash
git clone https://github.com/Dawnbu/LeafNote.git
cd LeafNote
pnpm install --frozen-lockfile
pnpm tauri dev
```

桌面开发使用 `pnpm tauri dev`，其中包括文件系统和原生对话框。`pnpm dev` 单独启动前端，只适用于浏览器界面调试。

<details>
<summary><strong>测试、打包和项目结构</strong></summary>

```bash
pnpm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm exec playwright install chromium
pnpm test:e2e
pnpm tauri build --ci
```

在 Windows 上构建的 NSIS 安装包位于 `src-tauri/target/release/bundle/nsis/`。

**项目结构**

| 路径 | 内容 |
| --- | --- |
| [`src/`](src/) | React / TypeScript 界面、会话状态、Markdown 渲染、编辑和导航 |
| [`src-tauri/`](src-tauri/) | Tauri 2 / Rust 本地文件访问、监听、搜索、系统集成和打印 |
| [`tests/`](tests/) | 渲染单测、浏览器界面测试和 Windows 桌面回归 |

</details>

## 项目文档

[架构](docs/zh-CN/Overview.md) · [调用链](docs/zh-CN/Flow.md) · [开发记录](docs/zh-CN/Dev-Log.md) · [验收记录](docs/zh-CN/QA.md) · [Windows 发布指南](docs/zh-CN/Release.md)

### 反馈与贡献

遇到问题时，请提交 [Issue](https://github.com/Dawnbu/LeafNote/issues/new)，附上 LeafNote 版本、操作系统、复现步骤，以及可分享的最小 Markdown 样例。贡献请从 `main` 派生开发分支，运行相关测试后提交以 `main` 为目标的 Pull Request。

### 许可证

LeafNote 采用 [MIT 许可证](LICENSE)。第三方依赖适用其各自的许可证。
