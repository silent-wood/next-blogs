import fs from "node:fs";
import path from "node:path";

/**
 * 受控词表：分类 / 系列 / 标签
 *
 * 词表是内容数据，放在 content/taxonomy.json，不再写死在代码里。
 * 文章只引用稳定的 id；显示名、描述、URL 都以词表为准。
 * 新增一个中文分类/系列/标签 = 改 JSON，不需要改 TypeScript。
 */

export type CategoryDef = { id: string; name: string; description?: string };
export type SeriesDef = { id: string; name: string; description?: string };
export type TagDef = { id: string; name: string };
export type TaxonomyRegistry = {
  categories: CategoryDef[];
  series: SeriesDef[];
  tags: TagDef[];
};

/** 词条 id 同时是路由 slug，只用小写 ASCII、数字与连字符 */
export const TAXON_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const TAXONOMY_FILE = path.join(process.cwd(), "content", "taxonomy.json");

function parseDefList<T extends { id: string; name: string; description?: string }>(
  value: unknown,
  label: string,
  withDescription: boolean,
): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`[taxonomy] taxonomy.json 的 ${label} 必须是数组`);
  }

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  return value.map((raw, index) => {
    if (!raw || typeof raw !== "object") {
      throw new Error(`[taxonomy] ${label}[${index}] 必须是对象`);
    }
    const entry = raw as Record<string, unknown>;
    const id = typeof entry.id === "string" ? entry.id.trim() : "";
    const name = typeof entry.name === "string" ? entry.name.trim() : "";

    if (!TAXON_ID_PATTERN.test(id)) {
      throw new Error(
        `[taxonomy] ${label}[${index}] 的 id「${id}」不合法：只能用小写 ASCII 字母、数字与连字符`,
      );
    }
    if (!name) {
      throw new Error(`[taxonomy] ${label}[${index}] 缺少 name`);
    }
    if (seenIds.has(id)) {
      throw new Error(`[taxonomy] ${label} 中 id「${id}」重复`);
    }
    if (seenNames.has(name)) {
      throw new Error(`[taxonomy] ${label} 中名称「${name}」重复`);
    }
    seenIds.add(id);
    seenNames.add(name);

    const def: T = { id, name } as T;
    if (withDescription && entry.description !== undefined) {
      if (typeof entry.description !== "string") {
        throw new Error(`[taxonomy] ${label}「${name}」的 description 必须是字符串`);
      }
      const description = entry.description.trim();
      if (description) def.description = description;
    }
    return def;
  });
}

let cache: TaxonomyRegistry | null = null;

export function getTaxonomyRegistry(): TaxonomyRegistry {
  // 生产（构建）期缓存；开发期每次重新读取，改词表后刷新页面即可生效
  if (cache && process.env.NODE_ENV === "production") return cache;

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(TAXONOMY_FILE, "utf8"));
  } catch (error) {
    throw new Error(
      `[taxonomy] 无法读取或解析 ${path.relative(process.cwd(), TAXONOMY_FILE)}：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("[taxonomy] taxonomy.json 顶层必须是对象");
  }
  const root = parsed as Record<string, unknown>;
  const registry: TaxonomyRegistry = {
    categories: parseDefList<CategoryDef>(root.categories, "categories", true),
    series: parseDefList<SeriesDef>(root.series, "series", true),
    tags: parseDefList<TagDef>(root.tags, "tags", false),
  };

  if (process.env.NODE_ENV === "production") cache = registry;
  return registry;
}

export function getCategoryDef(id: string): CategoryDef | undefined {
  return getTaxonomyRegistry().categories.find((item) => item.id === id);
}

export function getSeriesDef(id: string): SeriesDef | undefined {
  return getTaxonomyRegistry().series.find((item) => item.id === id);
}

export function getTagDef(id: string): TagDef | undefined {
  return getTaxonomyRegistry().tags.find((item) => item.id === id);
}
