# 不系舟 · 个人博客

李顺的个人博客。文章以 Markdown 存于本仓库，`git push` 即发布，全站静态，无后台、无登录、无数据库。

## 快速开始

```bash
pnpm install        # 安装依赖（Node 20+，本仓库用 pnpm 11）
pnpm dev            # 本地开发，http://localhost:3000，草稿可见，改 md 无需重启
pnpm check:content  # 只校验文章内容与 frontmatter（不跑完整构建）
pnpm build          # 生产构建，静态产物输出到 out/
pnpm lint           # 代码检查
```

预览构建产物：

```bash
pnpm build && python3 -m http.server 4173 --directory out
# 打开 http://127.0.0.1:4173
```

（产物开了 `trailingSlash`，每个路由都是 `dir/index.html`，所以 `/about/`、`/tags/algorithm/`
这类地址用静态服务器也能直接访问；`next dev` 下则需要带尾斜杠或由 Next 自行重定向。）

## 写一篇文章

1. 在 `content/posts/` 新建 `YYYY-MM-DD-slug.md`（slug 会成为 URL：`/posts/slug/`）
   - 日期必须是合法日期，是文章日期的唯一来源（frontmatter 不再写 `date`）
   - slug 只能是小写 ASCII 字母、数字、连字符
2. 写 frontmatter + 正文（字段规则见下）
3. 提交并推送到 `main`：`git add . && git commit -m "新文章：标题" && git push`

一两分钟后 GitHub Actions 完成内容校验、lint、构建并部署，线上自动更新。

```md
---
title: 文章标题
category: ai                    # 必填：分类 id，见 content/taxonomy.json
series: learning-notes          # 可选：系列 id，与 seriesOrder 必须同时出现
seriesOrder: 1                  # 可选：系列内正整数序号，系列内唯一
tags: [ai, rag, sse]            # 必填：标签 id 数组，元素必须在 taxonomy.json 中登记
summary: "30–100 字的单行纯文本摘要，作为列表导语、搜索索引、RSS 与分享卡描述。"
# cover: /images/posts/ai-dual-endpoint-sse/cover.webp   可选，OG 分享图
# pinned: true                                         可选，全站最多一篇
# draft: true                                          可选，草稿（生产构建自动排除，校验放宽）
---

正文 Markdown，从 `##` 开始（页面标题取自 frontmatter 的 `title`，正文不要再写 H1）。
```

**内容规则（构建期强校验，失败会直接中断构建并列出所有问题）：**

- 文件名、slug、日期格式严格校验；`title` 全站唯一；`pinned` 全站最多一篇
- 分类 / 系列 / 标签受控于 `content/taxonomy.json`，文章只写稳定 `id`，显示名与 URL 由词表决定
- `summary` 必填，按字符数 30–100 字，单行，禁止 URL、Markdown 语法与 HTML 标签；不再自动截取正文兜底
- `series` 与 `seriesOrder` 要么都写要么都不写；同一系列内序号不能重复
- 正文禁止一级标题 H1
- 图片放 `public/images/posts/<slug>/`，正文用 `/images/...` 绝对路径；校验时检查文件是否存在
- 详细说明见 [docs/content-guide.md](docs/content-guide.md)

## 内容模型

三个维度各管一件事：

| 维度 | 含义 | 例子 |
| --- | --- | --- |
| `category` | 文章**主题**，单值、受控小集合 | `ai`、`react`、`engineering` |
| `series` + `seriesOrder` | 有顺序的**系列 / 专栏** | `learning-notes` 第 1 篇 |
| `tags` | 跨主题的**关键词**，多值、受控词表 | `sse`、`pgvector`、`deepseek` |

“学习笔记”是系列，不是分类；AI 主题文章仍是 `category: ai`。

## 目录结构

```
├─ app/                     路由与页面（App Router）
│  ├─ page.tsx              首页
│  ├─ posts/[slug]/         文章详情（构建期枚举全部路径）
│  ├─ archive/              归档（按年分组）
│  ├─ categories/[category] 分类（参数为 taxonomy.json 中的分类 id）
│  ├─ series/[series]       系列（按 seriesOrder 排序）
│  ├─ tags/[tag]            标签（参数为 taxonomy.json 中的标签 id）
│  ├─ search/               搜索（构建期完整索引 + 客户端匹配）
│  ├─ rss.xml/route.ts      RSS（构建期生成）
│  ├─ search-index.json/    搜索索引（构建期生成，正文不截断）
│  ├─ sitemap.ts / robots.ts
│  └─ globals.css           设计令牌 + 代码高亮配色
├─ components/              页头、页脚、主题切换、目录、评论等
├─ content/
│  ├─ posts/                ★ 文章（唯一内容源，平铺存放）
│  ├─ taxonomy.json         ★ 分类 / 系列 / 标签注册表
│  └─ redirects.json        已下线地址的静态重定向表
├─ lib/                     内容解析、校验、Markdown 渲染、站点配置
├─ scripts/check-content.ts 内容校验脚本（pnpm check:content）
├─ docs/                    PRD 补充说明、内容规范与 CI 参考
├─ public/images/           图片（原样拷贝进构建产物）
└─ out/                     构建产物（已 gitignore）
```

## 约定与注意事项

- md 文件放 `content/posts/`，**永远不要放 `public/`**（放进去会被原样下载）
- 新文章图片放 `public/images/posts/<slug>/`，提交前压好（宽 ≤ 1600px，WebP/JPEG/SVG，单张 ≤ 300 KB）；旧笔记的 `/images/notes/...` 保持原样
- 正文引用图片必须写 `/images/...` 绝对路径，不要用相对路径；校验会检查文件存在
- 新增分类 / 系列 / 标签：编辑 `content/taxonomy.json` 即可，不需要改代码；id 只用小写 ASCII/数字/连字符
- 旧地址下线：编辑 `content/redirects.json` 登记 `{ from, to }`，对应路由会生成带 meta refresh 的重定向页
  （例如 `/posts/2026-1016-ls-design/` → `/posts/ls-design/`、`/categories/tech/` → `/categories/react/`）
- 内容里的原始 HTML 不做 XSS 清洗（站点为单作者自写内容，目前依赖作者可信）；若未来接受外部投稿，需要增加 sanitize
- 顶部的 `.docs/` 是早期本地需求草稿目录（已 gitignore），正式规范以 README 与 `docs/` 为准

## 技术栈

Next.js 16（App Router · Turbopack · 静态导出）· React 19 · Tailwind CSS v4 · TypeScript · gray-matter + marked + highlight.js · tsx（内容校验脚本）
