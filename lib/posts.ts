import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import {
  extractH1Headings,
  renderMarkdown,
  toPlainText,
  toSearchText,
  type TocItem,
} from "./markdown";
import {
  getCategoryDef,
  getSeriesDef,
  getTagDef,
  getTaxonomyRegistry,
} from "./taxonomy";

/* ==========================================================================
   内容层：content/posts/*.md 是唯一数据源
   全部函数只在构建期（server）执行，产出静态 HTML。

   规范（构建期强校验，任何一条不满足都会让构建失败）：
   - 文件名：YYYY-MM-DD-slug.md，日期合法且是唯一日期来源，slug 为小写 ASCII
   - 必填：title / category / tags / summary
   - category / tags / series 只能引用 content/taxonomy.json 中登记的 id
   - summary：单行纯文本，30–100 字，禁止 URL、Markdown、HTML
   - 正文不写 H1；图片一律 /images/... 绝对路径且文件必须存在
   ========================================================================== */

const POSTS_DIR = path.join(process.cwd(), "content", "posts");
const PUBLIC_DIR = path.join(process.cwd(), "public");

/** 开发环境下允许预览草稿；生产构建一律排除 */
const INCLUDE_DRAFTS = process.env.NODE_ENV === "development";
/** 仅生产（构建）期缓存；开发期每次读盘，新增/修改 md 后刷新即可生效 */
const CACHE_ENABLED = process.env.NODE_ENV === "production";

const FILE_NAME_PATTERN = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const SUMMARY_MIN = 30;
const SUMMARY_MAX = 100;
const SUMMARY_URL_PATTERN = /https?:\/\/|www\./i;
const SUMMARY_MARKDOWN_PATTERN = /!?\[[^\]]*\]\([^)]*\)|`|\*\*|__|<[^>]+>/;
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HTML_IMAGE_PATTERN = /<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;

export type PostMeta = {
  slug: string;
  title: string;
  /** YYYY-MM-DD，由文件名提供 */
  date: string;
  year: number;
  monthDay: string;
  /** 分类显示名（由 taxonomy.json 解析） */
  category: string;
  categoryId: string;
  /** 标签显示名 */
  tags: string[];
  tagIds: string[];
  summary: string;
  cover: string | null;
  pinned: boolean;
  readingMinutes: number;
  series: { id: string; name: string; order: number } | null;
};

export type Post = PostMeta & {
  html: string;
  toc: TocItem[];
  body: string;
};

type PostRecord = {
  meta: PostMeta;
  body: string;
  /** 草稿：frontmatter 写 `draft: true`。开发环境可见，生产构建排除。 */
  draft: boolean;
};

/* -------------------------------------------------------------------------- */
/* 校验工具                                                                    */
/* -------------------------------------------------------------------------- */

function isValidDate(date: string): boolean {
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isExistingImage(publicPath: string): boolean {
  if (!publicPath.startsWith("/images/") || publicPath.includes("..")) return false;
  const absolute = path.join(PUBLIC_DIR, publicPath.replace(/^\/+/, ""));
  try {
    return fs.statSync(absolute).isFile();
  } catch {
    return false;
  }
}

/** 中文按 400 字/分钟估算，至少 1 分钟 */
function estimateReadingMinutes(plainText: string): number {
  const chars = plainText.replace(/\s/g, "").length;
  return Math.max(1, Math.round(chars / 400));
}

/* -------------------------------------------------------------------------- */
/* 解析                                                                        */
/* -------------------------------------------------------------------------- */

function parsePost(fileName: string, errors: string[]): PostRecord | null {
  if (!FILE_NAME_PATTERN.test(fileName)) {
    errors.push(
      `${fileName}: 文件名必须为 YYYY-MM-DD-slug.md（date 合法、slug 仅小写 ASCII/数字/连字符）`,
    );
    return null;
  }

  const date = fileName.slice(0, 10);
  if (!isValidDate(date)) {
    errors.push(`${fileName}: 文件名中的日期 ${date} 不是合法日期`);
    return null;
  }

  const slug = fileName.slice(11, -3);
  const raw = fs.readFileSync(path.join(POSTS_DIR, fileName), "utf8");

  let parsed: ReturnType<typeof matter>;
  try {
    parsed = matter(raw);
  } catch (error) {
    errors.push(
      `${fileName}: frontmatter 解析失败：${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
  const { data, content } = parsed;

  if (data.date !== undefined) {
    errors.push(`${fileName}: date 由文件名提供，请删除 frontmatter 里的 date`);
  }

  if (data.draft !== undefined && typeof data.draft !== "boolean") {
    errors.push(`${fileName}: draft 必须是布尔值`);
  }
  const draft = data.draft === true;
  const report = (message: string) => {
    // 草稿只对基本字段报错，其余规则放宽
    if (!draft) errors.push(`${fileName}: ${message}`);
  };

  let title = "";
  if (typeof data.title !== "string" || !data.title.trim()) {
    errors.push(`${fileName}: 缺少 title（必填，非空字符串）`);
    title = "(无标题)";
  } else {
    title = data.title.trim();
  }

  const rawCategory = typeof data.category === "string" ? data.category.trim() : "";
  const categoryDef = rawCategory ? getCategoryDef(rawCategory) : undefined;
  if (!categoryDef) {
    if (rawCategory) {
      report(
        `category「${rawCategory}」未在 content/taxonomy.json 的 categories 中登记（文章只能写 id）`,
      );
    } else if (!draft) {
      errors.push(`${fileName}: 缺少 category（必填，填 taxonomy.json 中的分类 id）`);
    }
  }
  const categoryId = categoryDef?.id ?? rawCategory;
  const categoryName = categoryDef?.name ?? (rawCategory || "未分类");

  let tagIds: string[] = [];
  let tagNames: string[] = [];
  if (!Array.isArray(data.tags) || data.tags.length === 0) {
    report(`tags 必须是非空数组（元素为 taxonomy.json 中登记的标签 id）`);
  } else {
    const seenTags = new Set<string>();
    for (const rawTag of data.tags) {
      if (typeof rawTag !== "string" || !rawTag.trim()) {
        report("tags 的元素必须是非空字符串 id");
        continue;
      }
      const id = rawTag.trim();
      if (seenTags.has(id)) {
        report(`tags 中「${id}」重复`);
        continue;
      }
      seenTags.add(id);
      const def = getTagDef(id);
      if (!def) report(`tag「${id}」未在 content/taxonomy.json 的 tags 中登记`);
      tagIds.push(def?.id ?? id);
      tagNames.push(def?.name ?? id);
    }
    if (tagIds.length === 0 && data.tags.length > 0) {
      tagIds = [];
      tagNames = [];
    }
  }

  let series: PostMeta["series"] = null;
  const hasSeriesField = data.series !== undefined && data.series !== null;
  const hasOrderField = data.seriesOrder !== undefined && data.seriesOrder !== null;
  if (data.series !== undefined && typeof data.series !== "string") {
    report("series 必须是字符串 id");
  }
  if (hasSeriesField || hasOrderField) {
    if (!hasSeriesField || !hasOrderField) {
      report("series 与 seriesOrder 必须同时填写");
    } else {
      const seriesId = typeof data.series === "string" ? data.series.trim() : "";
      const seriesDef = seriesId ? getSeriesDef(seriesId) : undefined;
      if (!seriesDef) {
        report(`series「${seriesId || "(空)"}」未在 content/taxonomy.json 的 series 中登记`);
      }
      if (
        typeof data.seriesOrder !== "number" ||
        !Number.isInteger(data.seriesOrder) ||
        data.seriesOrder < 1
      ) {
        report("seriesOrder 必须是正整数");
      } else if (seriesDef) {
        series = { id: seriesDef.id, name: seriesDef.name, order: data.seriesOrder };
      }
    }
  }

  let cover: string | null = null;
  if (data.cover !== undefined) {
    if (typeof data.cover !== "string" || !data.cover.trim()) {
      report("cover 必须是非空字符串");
    } else {
      const value = data.cover.trim();
      if (!isExistingImage(value)) {
        report(`cover「${value}」必须是 /images/ 下的绝对路径且文件存在`);
      } else {
        cover = value;
      }
    }
  }

  if (data.pinned !== undefined && typeof data.pinned !== "boolean") {
    errors.push(`${fileName}: pinned 必须是布尔值`);
  }
  const pinned = data.pinned === true;

  const plain = toPlainText(content);

  let summary = "";
  if (typeof data.summary !== "string" || !data.summary.trim()) {
    report("缺少 summary（必填摘要，30–100 字纯文本）");
  } else {
    summary = data.summary.trim();
    if (!draft) {
      if (/[\r\n]/.test(summary)) report("summary 必须是单行纯文本");
      const length = Array.from(summary).length;
      if (length < SUMMARY_MIN || length > SUMMARY_MAX) {
        report(`summary 长度 ${length} 字，要求在 ${SUMMARY_MIN}–${SUMMARY_MAX} 字之间`);
      }
      if (SUMMARY_URL_PATTERN.test(summary)) report("summary 不允许包含 URL");
      if (SUMMARY_MARKDOWN_PATTERN.test(summary)) {
        report("summary 不允许包含 Markdown 语法（链接、反引号、加粗）或 HTML 标签");
      }
    }
  }
  if (!summary) summary = plain.slice(0, 80);

  if (!content.trim()) {
    report("正文不能为空");
  }

  if (!draft) {
    const h1s = extractH1Headings(content);
    if (h1s.length > 0) {
      report(`正文不要再写 H1（页面标题取自 frontmatter title）：${h1s.join(" / ")}`);
    }

    const checkImage = (src: string, kind: string) => {
      if (!src.startsWith("/images/")) {
        report(`${kind}必须使用 /images/... 绝对路径：${src}`);
      } else if (!isExistingImage(src)) {
        report(`${kind}文件不存在：${src}`);
      }
    };
    for (const match of content.matchAll(MARKDOWN_IMAGE_PATTERN)) {
      checkImage(match[1], "正文图片");
    }
    for (const match of content.matchAll(HTML_IMAGE_PATTERN)) {
      checkImage(match[1], "正文 <img> 图片");
    }
  }

  return {
    meta: {
      slug,
      title,
      date,
      year: Number(date.slice(0, 4)),
      monthDay: date.slice(5).replace("-", "."),
      category: categoryName,
      categoryId,
      tags: tagNames,
      tagIds,
      summary,
      cover,
      pinned,
      readingMinutes: estimateReadingMinutes(plain),
      series,
    },
    body: content,
    draft,
  };
}

/* -------------------------------------------------------------------------- */
/* 读取                                                                        */
/* -------------------------------------------------------------------------- */

let cache: PostRecord[] | null = null;

function loadAll(): PostRecord[] {
  if (CACHE_ENABLED && cache) return cache;

  if (!fs.existsSync(POSTS_DIR)) {
    console.warn(`[content] 未找到目录 ${POSTS_DIR}，站点将按空内容构建`);
    if (CACHE_ENABLED) cache = [];
    return [];
  }

  // 触发一次词表校验：taxonomy.json 不合法时尽早报错
  getTaxonomyRegistry();

  const files = fs
    .readdirSync(POSTS_DIR)
    .filter((file) => /\.mdx?$/.test(file))
    .sort();

  const errors: string[] = [];
  const records: PostRecord[] = [];
  for (const fileName of files) {
    const record = parsePost(fileName, errors);
    if (record) records.push(record);
  }

  // 跨文件校验：标题、置顶、系列序号
  const titles = new Map<string, string>();
  for (const { meta } of records) {
    const previous = titles.get(meta.title);
    if (previous) {
      errors.push(`${meta.slug}: title「${meta.title}」与 ${previous} 重复（全站唯一）`);
    } else {
      titles.set(meta.title, meta.slug);
    }
  }

  const pinnedRecords = records.filter((record) => !record.draft && record.meta.pinned);
  if (pinnedRecords.length > 1) {
    errors.push(
      `pinned 全站最多只能有一篇，当前有：${pinnedRecords
        .map((record) => record.meta.slug)
        .join(", ")}`,
    );
  }

  const seriesOrders = new Map<string, string>();
  for (const { meta } of records) {
    if (!meta.series) continue;
    const key = `${meta.series.id}#${meta.series.order}`;
    const previous = seriesOrders.get(key);
    if (previous) {
      errors.push(
        `${meta.slug}: 系列「${meta.series.name}」的 seriesOrder=${meta.series.order} 与 ${previous} 重复`,
      );
    } else {
      seriesOrders.set(key, meta.slug);
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `[content] 内容校验失败（${errors.length} 项）：\n${errors
        .map((message) => `  - ${message}`)
        .join("\n")}`,
    );
  }

  const visible = INCLUDE_DRAFTS ? records : records.filter((record) => !record.draft);
  visible.sort(
    (a, b) =>
      b.meta.date.localeCompare(a.meta.date) || a.meta.slug.localeCompare(b.meta.slug),
  );

  if (CACHE_ENABLED) cache = visible;
  return visible;
}

/* -------------------------------------------------------------------------- */
/* 对外接口                                                                    */
/* -------------------------------------------------------------------------- */

export function getAllPosts(): PostMeta[] {
  return loadAll().map((record) => record.meta);
}

export function getFeaturedPost(): PostMeta | null {
  const metas = getAllPosts();
  return metas.find((meta) => meta.pinned) ?? metas[0] ?? null;
}

export function getPostBySlug(slug: string): Post | null {
  const record = loadAll().find((item) => item.meta.slug === slug);
  if (!record) return null;
  const { html, toc } = renderMarkdown(record.body);
  return { ...record.meta, html, toc, body: record.body };
}

export function getPostSlugs(): string[] {
  return getAllPosts().map((meta) => meta.slug);
}

export type ArchiveGroup = {
  year: number;
  count: number;
  posts: PostMeta[];
};

export function getArchiveGroups(): ArchiveGroup[] {
  const groups = new Map<number, PostMeta[]>();
  for (const post of getAllPosts()) {
    const list = groups.get(post.year) ?? [];
    list.push(post);
    groups.set(post.year, list);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, posts]) => ({ year, count: posts.length, posts }));
}

/**
 * 分类 / 标签 / 系列。
 * id 即路由 slug（稳定 ASCII），name 是显示名（可能是中文）。
 */
export type Taxon = {
  id: string;
  slug: string;
  name: string;
  count: number;
  description?: string;
};

function sortTaxa(a: Taxon, b: Taxon): number {
  return b.count - a.count || a.name.localeCompare(b.name, "zh-CN");
}

export function getCategories(): Taxon[] {
  const counts = new Map<string, number>();
  for (const meta of getAllPosts()) {
    if (!meta.categoryId) continue;
    counts.set(meta.categoryId, (counts.get(meta.categoryId) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => {
      const def = getCategoryDef(id);
      return {
        id,
        slug: id,
        name: def?.name ?? id,
        description: def?.description,
        count,
      };
    })
    .sort(sortTaxa);
}

export function getTags(): Taxon[] {
  const counts = new Map<string, number>();
  for (const meta of getAllPosts()) {
    for (const tagId of meta.tagIds) {
      counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([id, count]) => {
      const def = getTagDef(id);
      return { id, slug: id, name: def?.name ?? id, count };
    })
    .sort(sortTaxa);
}

export function getSeries(): Taxon[] {
  const counts = new Map<string, number>();
  for (const meta of getAllPosts()) {
    if (!meta.series) continue;
    counts.set(meta.series.id, (counts.get(meta.series.id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => {
      const def = getSeriesDef(id);
      return {
        id,
        slug: id,
        name: def?.name ?? id,
        description: def?.description,
        count,
      };
    })
    .sort(sortTaxa);
}

/** 按路由 slug（即 id）反查标签，找不到返回 null */
export function getTagBySlug(slug: string): Taxon | null {
  return getTags().find((tag) => tag.slug === slug) ?? null;
}

/** 按路由 slug（即 id）反查分类，找不到返回 null */
export function getCategoryBySlug(slug: string): Taxon | null {
  return getCategories().find((category) => category.slug === slug) ?? null;
}

export function getSeriesBySlug(slug: string): Taxon | null {
  return getSeries().find((series) => series.slug === slug) ?? null;
}

export function getPostsByCategory(categoryId: string): PostMeta[] {
  return getAllPosts().filter((meta) => meta.categoryId === categoryId);
}

export function getPostsByTag(tagId: string): PostMeta[] {
  return getAllPosts().filter((meta) => meta.tagIds.includes(tagId));
}

/** 系列内文章按 seriesOrder 升序 */
export function getPostsBySeries(seriesId: string): PostMeta[] {
  return getAllPosts()
    .filter((meta) => meta.series?.id === seriesId)
    .sort(
      (a, b) =>
        (a.series?.order ?? 0) - (b.series?.order ?? 0) ||
        a.date.localeCompare(b.date) ||
        a.slug.localeCompare(b.slug),
    );
}

/** 全站上下篇：按时间顺序相邻，与归档顺序一致 */
export function getAdjacentPosts(slug: string): {
  prev: PostMeta | null;
  next: PostMeta | null;
} {
  const metas = getAllPosts();
  const index = metas.findIndex((meta) => meta.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: metas[index + 1] ?? null,
    next: metas[index - 1] ?? null,
  };
}

/** 系列内上下篇：按 seriesOrder；非系列文章返回两个 null */
export function getSeriesAdjacentPosts(slug: string): {
  prev: PostMeta | null;
  next: PostMeta | null;
} {
  const current = getAllPosts().find((meta) => meta.slug === slug);
  if (!current?.series) return { prev: null, next: null };
  const list = getPostsBySeries(current.series.id);
  const index = list.findIndex((meta) => meta.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: list[index - 1] ?? null,
    next: list[index + 1] ?? null,
  };
}

export type SearchDoc = {
  slug: string;
  title: string;
  date: string;
  category: string;
  tags: string[];
  series: string | null;
  summary: string;
  text: string;
};

/** 构建期生成的搜索索引，输出到 /search-index.json（完整正文，不截断） */
export function getSearchIndex(): SearchDoc[] {
  return loadAll().map(({ meta, body }) => ({
    slug: meta.slug,
    title: meta.title,
    date: meta.date,
    category: meta.category,
    tags: meta.tags,
    series: meta.series?.name ?? null,
    summary: meta.summary,
    text: toSearchText(body),
  }));
}

export function getSiteStats(): { posts: number; tags: number; years: number } {
  const metas = getAllPosts();
  const years = new Set(metas.map((meta) => meta.year));
  return {
    posts: metas.length,
    tags: getTags().length,
    years: years.size,
  };
}
