# LeafNote 架构

[English](../Overview.md) · **简体中文** · [返回首页](../../README.zh-CN.md)

LeafNote 基于 Tauri 2 构建。React 在 WebView 中管理界面，Rust 管理用户授权、本地目录与文档、文件监听、搜索、打印和配置文件。

界面采用经确认的[设计基准](../leafnote-design.png)。

| 区域 | 职责 |
|---|---|
| App / Sidebar / DocumentView | 工作空间、标签页、阅读模式、布局、大纲和上下文操作 |
| Zustand 会话 | 独立维护工作空间、文档、标签、主题、日夜纸色、收藏、书签及阅读位置 |
| Markdown Worker | unified 解析与清理，统一生成正文、源位置与标题锚点，提供缓存和延迟高亮 |
| Reader | 按文档路径加载已授权图片和嵌入、处理链接、按可见区域渲染 Mermaid |
| Editor | CodeMirror 6，搜索替换、实时预览、源码编辑、分屏预览和换行保留 |
| Rust 文件服务 | 文件路径规范化、权限检查、受版本保护的保存、异步搜索和 notify 事件合并 |
| 导出 | 复用正文转换结果，独立处理打印布局及本地资源。Windows 通过 WebView2 输出 PDF |

## 添加界面语言

1. 将[英文语言包](../../src/i18n/en.ts)复制到 `src/i18n/` 下的新文件，只翻译文案，保留键名和 `{title}` 等占位符。缺少的文案会回退到英文。编辑器可选的 `phrases` 词表见[中文语言包](../../src/i18n/zh.ts)。
2. 在[语言注册表](../../src/i18n/index.ts)中导入语言包，添加一项，如 `fr: locale('Français', 'fr', fr)`。会话会保存该键名，设置页会自动列出已注册的语言。
3. 运行 `pnpm test` 和 `pnpm test:e2e`，再检查设置页和编辑器查找面板中的新语言。

## 本地数据

应用数据目录有两份版本独立的本地文件。

- `session.json` 记录设置、打开的标签、展开的目录、阅读位置和草稿。
- `grants.json` 记录通过原生文件选择器、拖放或启动参数授权的路径。前端请求读写文件时，Rust 会先检查已有授权。

打开、阅读和保存文档的步骤见[调用链](Flow.md)。
