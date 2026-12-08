# LeafNote 验收记录

可复跑命令及环境见 [README](../README.md)。

| 检查 | 测试入口 |
|---|---|
| Markdown 扩展、脚本过滤、中文锚点、源位置、混合换行 | pnpm test |
| 访问授权、UTF-16 BOM、编码保留、写入版本冲突 | cargo test --manifest-path src-tauri/Cargo.toml |
| 设置、语言、侧栏、命令面板 | pnpm test:e2e |
| 工作空间与外部文件、真实 Markdown 渲染、文件搜索、图片、跨目录链接、冲突、保存、会话恢复 | node tests/desktop.mjs |
| Windows 安装包 | pnpm tauri build --ci |

## v0.1.1 Windows 验收

- 左栏区块可拖动，顺序在重启后恢复。“当前打开”与文档标签联动。
- 只读模式从铅笔进入单栏实时预览，表格、KaTeX、图片和 Mermaid 可行内显示。点击表格可回到对应源码。退出编辑时可以取消、放弃或保存，保存保留 CRLF 换行。
- 两份临时签名的 Windows x64 NSIS 安装包通过本地更新验收。覆盖已是最新版本、签名不匹配、会话写入失败、更新安装、自动重启及未保存草稿恢复。正式 GitHub 发布地址在发布签名包后接通。

## v0.1.0 Windows 验收结果

- 4 项 Vitest、2 项 Rust 测试、1 项 Playwright 界面测试通过。
- 真实 WebView2 回归通过，包括两个工作空间与独立外部文件、Markdown 扩展渲染、相对图片、带空格和井号的中文链接、搜索定位、磁盘修改冲突、CRLF 保存及重启恢复。
- Windows x64 NSIS 安装包约 7.43 MiB。已实际安装、从安装目录打开文档、重启检查主题与标签恢复并卸载。
- 通过系统保存对话框直接导出 4 页 A4 PDF。逐页检查了中文、公式、代码、表格、图表和图片。文本提取共 2,901 个字符。
- Intel Core i7-13650HX 上运行 `LEAFNOTE_QA_LARGE=1` 场景。工作空间包含 10,000 个普通 Markdown 文件，以及约 1 MiB 和 5 MiB 的文档。从输入文件搜索词到正文标题可见分别约 1.36 秒和 4.27 秒。全文搜索取消后界面约 75 毫秒退出运行状态。这些是本机观测值。

## 平台限制

- Windows 是正式打包及桌面回归平台。macOS/Linux 使用平台 WebView，需分别验证原生打开、回收站、快捷键和文件监听。
- Windows 的直接 PDF 导出采用 WebView2。macOS/Linux 可使用打印对话框中的保存 PDF 能力。
- PDF 页面默认 A4。宽表格和代码按纸张宽度换行。网络图片受设置控制，未授权或不存在的本地资源显示占位信息。
- 移动使用文件系统重命名，跨磁盘卷时会返回系统错误。安全删除使用平台回收站。
