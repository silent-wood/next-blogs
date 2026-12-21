import { Marked, Renderer, type Tokens } from "marked";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import scss from "highlight.js/lib/languages/scss";
import less from "highlight.js/lib/languages/less";
import yaml from "highlight.js/lib/languages/yaml";
import sql from "highlight.js/lib/languages/sql";
import ini from "highlight.js/lib/languages/ini";

// 只注册站内实际用到的语言（核心包 + 按需引入，避免把整包打进构建）
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("json", json);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("css", css);
hljs.registerLanguage("scss", scss);
hljs.registerLanguage("less", less);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("ini", ini);

const LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  html: "xml",
  svg: "xml",
  vue: "xml",
  yml: "yaml",
};

export type TocItem = {
  id: string;
  text: string;
  depth: number;
};

export type RenderedMarkdown = {
  html: string;
  toc: TocItem[];
};

/** 生成稳定的标题锚点 id（保留中文，去掉标点与空白，重复时追加序号） */
function slugifyHeading(text: string, used: Map<string, number>): string {
  const base =
    text
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-") || "section";

  const seen = used.get(base) ?? 0;
  used.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen}`;
}

/** 去掉标题里的行内 Markdown 记号，得到纯文本（用于目录） */
function stripInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const marked = new Marked({ gfm: true, breaks: false });

/** 正文中真正的一级标题（走 marked 的块级解析，不会把代码块里的 `# 注释` 当成 H1） */
export function extractH1Headings(markdown: string): string[] {
  return marked
    .lexer(markdown)
    .filter((token): token is Tokens.Heading => token.type === "heading" && token.depth === 1)
    .map((heading) => stripInlineMarkdown(heading.text));
}

/**
 * 把 Markdown 渲染为 HTML，并抽出 h2 / h3 目录。
 *
 * 目录与正文共用同一套标题 id（构建期先扫一遍 token 赋 id，
 * 渲染时按 token 取回），保证两边的锚点永远一致。
 */
export function renderMarkdown(markdown: string): RenderedMarkdown {
  const tokens = marked.lexer(markdown);
  const used = new Map<string, number>();
  const headingIds = new WeakMap<object, string>();
  const toc: TocItem[] = [];

  for (const token of tokens) {
    if (token.type !== "heading") continue;
    const heading = token as Tokens.Heading;
    if (heading.depth < 2 || heading.depth > 3) continue;

    const text = stripInlineMarkdown(heading.text);
    const id = slugifyHeading(text, used);
    headingIds.set(heading, id);
    toc.push({ id, text, depth: heading.depth });
  }

  class EditorialRenderer extends Renderer {
    override heading(token: Tokens.Heading): string {
      const text = this.parser.parseInline(token.tokens);
      const id =
        headingIds.get(token) ??
        slugifyHeading(stripInlineMarkdown(token.text), used);
      const tag = `h${token.depth}`;
      return `<${tag} id="${id}">${text}</${tag}>\n`;
    }

    override code({ text, lang }: Tokens.Code): string {
      // 兼容历史笔记里 `js{2,3,5}` 这类带高亮行号的围栏语言标记
      const rawLanguage = (lang ?? "").trim().split(/\s+/)[0] ?? "";
      const language = rawLanguage.replace(/\{.*$/, "").toLowerCase();
      const hljsLanguage = language
        ? LANGUAGE_ALIASES[language] ?? (hljs.getLanguage(language) ? language : null)
        : null;
      let highlighted: string;
      if (hljsLanguage) {
        try {
          highlighted = hljs.highlight(text, {
            language: hljsLanguage,
            ignoreIllegals: true,
          }).value;
        } catch {
          highlighted = escapeHtml(text);
        }
      } else {
        highlighted = escapeHtml(text);
      }
      const cls = language ? ` class="language-${language}"` : "";
      // 结构在构建期就定下来（语言标签 + 复制按钮），
      // 客户端只为 [data-copy] 挂一次事件委托，不做 DOM 改写。
      return (
        `<div class="code-block">` +
        `<div class="code-block-head">` +
        `<span class="code-lang">${escapeHtml(language || "text")}</span>` +
        `<button type="button" class="code-copy" data-copy>复制</button>` +
        `</div>` +
        `<pre><code${cls}>${highlighted}</code></pre>` +
        `</div>\n`
      );
    }
  }

  const html = marked.parser(tokens, { renderer: new EditorialRenderer() });

  return { html, toc };
}

/** 抽掉 Markdown 记号，得到用于全文搜索索引的纯文本 */
export function toPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_>~|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 用于站内搜索的纯文本：去掉 Markdown 标记与图片地址，但保留正文和代码内容。
 * 与 toPlainText（阅读时长、旧摘要兜底，会整段丢弃代码）分开。
 */
export function toSearchText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*```[^\n]*$/gm, " ")
    .replace(/^\s*~~~[^\n]*$/gm, " ")
    .replace(/[*_>~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
