# 内容规范

站点是纯静态博客，`content/posts/*.md` 是唯一内容源；`pnpm build` 与 `pnpm check:content` 共用 `lib/posts.ts` 的同一套校验，规则不通过会让构建直接失败。

## 1. 文件名与日期

- 文件名：`YYYY-MM-DD-slug.md`
- 日期：必须是合法日历日期，**只写在文件名里**；frontmatter 不再写 `date`
- slug：只允许小写 ASCII 字母、数字、连字符，会成为 URL `/posts/<slug>/`
- 文件名不合规、日期非法、slug 含大写或中文，都会在校验阶段报错

> 历史教训：`2026-1016-ls-design.md`（日期少一位）曾被当成 slug 的一部分，URL 变成 `/posts/2026-1016-ls-design/`；中文文件名还会让 `next dev` 下文章路由返回 500。现已规范为 `2026-10-16-ls-design.md` → `/posts/ls-design/`，旧地址通过 `content/redirects.json` 重定向。

## 2. Frontmatter 字段

```yaml
---
title: AI 双端点接入与 SSE 流式
category: ai
series: learning-notes
seriesOrder: 1
tags: [ai, rag, sse]
summary: "AI 知识库问答学习笔记：对比 DeepSeek 与 SiliconFlow 双端点分工及平台选型，梳理六步接入流程，拆解向量检索到 SSE 流式生成的全链路。"
# cover: /images/posts/ai-dual-endpoint-sse/cover.webp
# pinned: true
# draft: true
---
```

| 字段 | 规则 |
| --- | --- |
| `title` | 必填，非空，全站唯一 |
| `category` | 必填，必须是 `content/taxonomy.json` 里的分类 `id` |
| `series` / `seriesOrder` | 可选；要么同时写，要么都不写。`series` 为系列 id，`seriesOrder` 为正整数，系列内唯一 |
| `tags` | 必填非空数组，元素为标签 id，必须在词表中登记，不能重复 |
| `summary` | 必填，单行纯文本，按字符数 30–100 字；禁止 URL、Markdown 链接 / 反引号 / 加粗语法、HTML 标签 |
| `cover` | 可选，`/images/...` 绝对路径且文件必须存在（当前仅用于 OG 分享图） |
| `pinned` | 可选布尔，全站最多一篇为 true |
| `draft` | 可选布尔；开发环境可见、生产构建排除；草稿只强制校验文件名与 title，其余规则放宽 |

文章里只写稳定 id；中文显示名、URL、描述全部来自 `content/taxonomy.json`。改显示名不会改 URL，也不会破坏文章引用。

## 3. 词表 `content/taxonomy.json`

```json
{
  "categories": [{ "id": "ai", "name": "AI", "description": "AI 应用开发、RAG 与大模型接入" }],
  "series": [{ "id": "learning-notes", "name": "学习笔记", "description": "…" }],
  "tags": [{ "id": "sse", "name": "SSE" }]
}
```

- 三个命名空间各自独立（分类 `ai` 与标签 `ai` 不冲突）
- `id` 同时是路由 slug：只能小写 ASCII 字母、数字、连字符
- 同一命名空间内 `id` 与 `name` 都不能重复
- 新增 / 改名词条只改这个 JSON 文件，不需要动 TypeScript

## 4. 三个维度的分工

- `category` = 主题（AI、React、Vue、JavaScript、浏览器、算法、工程化、随笔）
- `series` = 有顺序的系列 / 专栏（学习笔记），支撑 `/series/<id>/` 列表与系列内上下篇
- `tags` = 跨主题关键词

“学习笔记”属于系列，不属于分类；文章主题仍在分类里（如本篇 `category: ai`）。

## 5. 正文规则

- 正文从 `##` 开始，**禁止写 H1**；页面标题只取 frontmatter `title`
- 图片用 `![说明](/images/...)` 绝对路径，校验会检查 `/images/` 前缀与文件存在
- 原始 HTML 标签（如 `<img>`、`<a target="_blank">`）可以使用，但路径同样要遵守 `/images/...` 绝对路径；目前不做 HTML 清洗
- 代码块由 highlight.js 在构建期高亮（注册了 js/ts/bash/json/xml/css/scss/less/yaml/sql/ini）；历史笔记里的 `js{2,3}` 这类围栏标记会按 `js` 处理
- 目录只收录 h2 / h3；通过原始 HTML 写死的 `<h3>` 不会进入目录

## 6. 图片

- 新文章：`public/images/posts/<slug>/<文件名>`，正文写 `/images/posts/<slug>/<文件名>`
- 旧笔记迁移来的图片继续留在 `public/images/notes/...`，不强制搬迁
- `public/` 是扁平命名空间，按文章分目录可避免不同文章的通用文件名互相覆盖

## 7. 重定向

`content/redirects.json` 登记已下线的地址：

```json
[
  { "from": "/posts/2026-1016-ls-design/", "to": "/posts/ls-design/" },
  { "from": "/categories/tech/", "to": "/categories/react/" }
]
```

`from` / `to` 都以 `/` 开头、以 `/` 结尾；`from` 不能重复。文章与分类路由会把旧地址加入 `generateStaticParams`，输出带 `<meta http-equiv="refresh">`、canonical 指向新地址与可见链接的静态页。

## 8. 站内搜索

- 构建期生成 `/search-index.json`，包含完整正文（含代码，不再截断 4000 字）以及标题、摘要、分类、系列、标签
- 浏览器端做子串匹配；无精确结果时给出相关文章推荐（按关键词片段命中，否则回退到最新文章）
