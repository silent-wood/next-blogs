import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getAdjacentPosts,
  getPostBySlug,
  getPostSlugs,
  getSeriesAdjacentPosts,
} from "@/lib/posts";
import { getLegacySlugs, getRedirectTarget } from "@/lib/redirects";
import { siteConfig } from "@/lib/site.config";
import { alternatesFor } from "@/lib/seo";
import { GiscusComments } from "@/components/giscus-comments";
import { RedirectNotice } from "@/components/redirect-notice";
import { TableOfContents } from "@/components/table-of-contents";

/** 静态导出：所有路径在构建期枚举，访问不存在的 slug 直接 404 */
export const dynamicParams = false;

export function generateStaticParams() {
  const slugs = new Set([...getPostSlugs(), ...getLegacySlugs("/posts/")]);
  return [...slugs].map((slug) => ({ slug }));
}

export async function generateMetadata(
  props: PageProps<"/posts/[slug]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  const post = getPostBySlug(slug);
  if (!post) {
    const target = getRedirectTarget(`/posts/${slug}`);
    if (!target) return {};
    return {
      title: "文章地址已更新",
      robots: { index: false, follow: true },
      alternates: alternatesFor(target),
    };
  }

  return {
    title: post.title,
    description: post.summary,
    alternates: alternatesFor(`/posts/${post.slug}`),
    openGraph: {
      type: "article",
      title: post.title,
      description: post.summary,
      url: `/posts/${post.slug}`,
      publishedTime: post.date,
      authors: [siteConfig.author.name],
      tags: post.tags,
      images: post.cover ? [{ url: post.cover }] : undefined,
    },
  };
}

export default async function PostPage(props: PageProps<"/posts/[slug]">) {
  const { slug } = await props.params;
  const post = getPostBySlug(slug);
  if (!post) {
    const target = getRedirectTarget(`/posts/${slug}`);
    if (target) {
      return <RedirectNotice to={target} title="文章地址已更新" />;
    }
    notFound();
  }

  const { prev, next } = getAdjacentPosts(slug);
  const seriesAdjacent = getSeriesAdjacentPosts(slug);

  return (
    <div className="mx-auto max-w-[680px] px-5 pb-24 pt-10 lg:pt-14">
      {/* 文章头部 */}
      <header>
        <div className="flex items-center gap-3.5">
          <Link
            href={`/categories/${post.categoryId}`}
            className="rounded-sm bg-accent px-2.5 py-[5px] text-[10px] font-medium text-accent-contrast"
          >
            {post.category}
          </Link>
          {post.series && (
            <Link
              href={`/series/${post.series.id}`}
              className="rounded-sm border border-line px-2.5 py-[5px] text-[10px] font-medium text-ink-muted transition-colors hover:text-ink"
            >
              {post.series.name} · {String(post.series.order).padStart(2, "0")}
            </Link>
          )}
          <span className="font-mono text-[11px] text-ink-faint">
            {post.readingMinutes} 分钟阅读
          </span>
        </div>

        <h1 className="mt-5 font-serif text-[30px] font-bold leading-[1.35] text-ink lg:text-[38px]">
          {post.title}
        </h1>

        <p className="mt-4 text-[15px] leading-[1.8] text-ink-muted">{post.summary}</p>

        <div className="mt-6 flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent font-serif text-[13px] font-semibold text-accent-contrast">
            {siteConfig.author.initials}
          </span>
          <span className="text-[12px] font-medium text-ink-body">
            {siteConfig.author.name}
          </span>
          <span className="font-mono text-[11px] text-ink-faint">
            {post.date.replaceAll("-", " · ")}
          </span>
        </div>

        <hr className="mt-8 border-line" />
      </header>

      {/* 所属系列与系列内导航 */}
      {post.series && (
        <section className="mt-8 rounded-xs bg-card p-[18px]" aria-label="所属系列">
          <div className="flex items-baseline justify-between gap-4">
            <Link
              href={`/series/${post.series.id}`}
              className="font-serif text-[16px] font-semibold text-ink transition-opacity hover:opacity-75"
            >
              系列 · {post.series.name}
            </Link>
            <span className="font-mono text-[11px] text-ink-faint">
              第 {String(post.series.order).padStart(2, "0")} 篇
            </span>
          </div>
          {(seriesAdjacent.prev || seriesAdjacent.next) && (
            <nav className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-[12px] text-ink-muted">
              {seriesAdjacent.prev && (
                <Link
                  href={`/posts/${seriesAdjacent.prev.slug}`}
                  className="transition-colors hover:text-ink"
                >
                  系列上一篇：{seriesAdjacent.prev.title}
                </Link>
              )}
              {seriesAdjacent.next && (
                <Link
                  href={`/posts/${seriesAdjacent.next.slug}`}
                  className="transition-colors hover:text-ink"
                >
                  系列下一篇：{seriesAdjacent.next.title}
                </Link>
              )}
            </nav>
          )}
        </section>
      )}

      {/* 目录 */}
      {post.toc.length > 0 && (
        <div className="mt-8 rounded-xs bg-card p-[18px]">
          <TableOfContents items={post.toc} />
        </div>
      )}

      {/* 正文 */}
      <article
        className="prose-editorial mt-10"
        dangerouslySetInnerHTML={{ __html: post.html }}
      />

      {/* 标签 */}
      {post.tags.length > 0 && (
        <section className="mt-14 border-t border-line pt-8" aria-label="文章标签">
          <p className="eyebrow">标签 · TAGS</p>
          <ul className="mt-4 flex flex-wrap gap-2">
          {post.tags.map((tag, index) => (
            <li key={post.tagIds[index] ?? tag}>
              <Link
                href={`/tags/${post.tagIds[index] ?? tag}`}
                className="inline-block rounded-xs bg-chip px-2.5 py-1.5 text-[11px] text-ink-muted transition-colors hover:text-ink"
              >
                {tag}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 上下篇 */}
      <nav
        className="mt-10 grid gap-3 border-t border-line pt-2 sm:grid-cols-2"
        aria-label="上下篇"
      >
        {prev ? (
          <Link
            href={`/posts/${prev.slug}`}
            className="group rounded-xs bg-card p-4 transition-colors hover:bg-chip"
          >
            <p className="eyebrow">上一篇</p>
            <p className="mt-2 font-serif text-[14px] font-semibold leading-[1.5] text-ink">
              {prev.title}
            </p>
          </Link>
        ) : (
          <span />
        )}

        {next && (
          <Link
            href={`/posts/${next.slug}`}
            className="group rounded-xs bg-card p-4 text-right transition-colors hover:bg-chip"
          >
            <p className="eyebrow">下一篇</p>
            <p className="mt-2 font-serif text-[14px] font-semibold leading-[1.5] text-ink">
              {next.title}
            </p>
          </Link>
        )}
      </nav>

      {/* 评论 */}
      <div className="mt-12 border-t border-line pt-8">
        <GiscusComments />
      </div>
    </div>
  );
}
