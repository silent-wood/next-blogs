import fs from "node:fs";
import path from "node:path";

/**
 * 已下线地址的静态重定向表（content/redirects.json）。
 *
 * 纯静态站没有服务端 301，旧地址由对应路由生成一个带
 * <meta http-equiv="refresh"> 与可见链接的页面，正文页同时输出 canonical 指向新地址。
 */
export type RedirectRule = { from: string; to: string };

const REDIRECTS_FILE = path.join(process.cwd(), "content", "redirects.json");

let cache: RedirectRule[] | null = null;

function normalizePathname(value: string): string {
  const withLeading = value.startsWith("/") ? value : `/${value}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

export function getRedirects(): RedirectRule[] {
  if (cache && process.env.NODE_ENV === "production") return cache;

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(REDIRECTS_FILE, "utf8"));
  } catch (error) {
    throw new Error(
      `[redirects] 无法读取或解析 ${path.relative(process.cwd(), REDIRECTS_FILE)}：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error("[redirects] redirects.json 顶层必须是数组");
  }

  const seen = new Set<string>();
  const rules = parsed.map((raw, index) => {
    if (!raw || typeof raw !== "object") {
      throw new Error(`[redirects] redirects[${index}] 必须是对象`);
    }
    const entry = raw as Record<string, unknown>;
    if (typeof entry.from !== "string" || typeof entry.to !== "string") {
      throw new Error(`[redirects] redirects[${index}] 的 from / to 必须是字符串`);
    }
    if (!entry.from.startsWith("/") || !entry.to.startsWith("/")) {
      throw new Error(`[redirects] redirects[${index}] 的 from / to 必须以 / 开头`);
    }
    if (entry.from.includes("..") || entry.to.includes("..")) {
      throw new Error(`[redirects] redirects[${index}] 不允许包含 ..`);
    }
    const from = normalizePathname(entry.from);
    const to = normalizePathname(entry.to);
    if (from === to) {
      throw new Error(`[redirects] redirects[${index}] 的 from 与 to 相同`);
    }
    if (seen.has(from)) {
      throw new Error(`[redirects] 存在重复的 from：${from}`);
    }
    seen.add(from);
    return { from, to };
  });

  if (process.env.NODE_ENV === "production") cache = rules;
  return rules;
}

/** 查一个路径（有无尾斜杠都行）对应的新地址 */
export function getRedirectTarget(pathname: string): string | null {
  const normalized = normalizePathname(pathname);
  return getRedirects().find((rule) => rule.from === normalized)?.to ?? null;
}

/**
 * 取出某个前缀下的单段旧 slug。
 * 例如 { from: "/posts/old/", to: "/posts/new/" } 对前缀 "/posts/" 返回 ["old"]。
 */
export function getLegacySlugs(prefix: string): string[] {
  const normalizedPrefix = normalizePathname(prefix);
  return getRedirects().flatMap((rule) => {
    if (!rule.from.startsWith(normalizedPrefix)) return [];
    const rest = rule.from.slice(normalizedPrefix.length).replace(/\/$/, "");
    return rest.includes("/") || rest.length === 0 ? [] : [rest];
  });
}
