import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPostsBySeries, getSeries, getSeriesBySlug } from "@/lib/posts";
import { alternatesFor } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getSeries().map(({ slug }) => ({ series: slug }));
}

export async function generateMetadata(
  props: PageProps<"/series/[series]">,
): Promise<Metadata> {
  const { series: slug } = await props.params;
  const taxon = getSeriesBySlug(slug);
  if (!taxon) return { title: "系列未找到" };
  const posts = getPostsBySeries(taxon.id);
  return {
    title: `系列：${taxon.name}`,
    description: taxon.description ?? `「${taxon.name}」系列下的 ${posts.length} 篇文章。`,
    alternates: alternatesFor(`/series/${slug}`),
  };
}

export default async function SeriesDetailPage(
  props: PageProps<"/series/[series]">,
) {
  const { series: slug } = await props.params;
  const taxon = getSeriesBySlug(slug);
  if (!taxon) notFound();
  const posts = getPostsBySeries(taxon.id);
  if (posts.length === 0) notFound();

  return (
    <div className="mx-auto max-w-[960px] px-5 pb-24 pt-12 lg:pt-16">
      <header>
        <p className="flex items-center gap-2.5">
          <span className="h-[5px] w-[5px] rounded-full bg-accent" aria-hidden="true" />
          <span className="eyebrow">SERIES · 系列</span>
        </p>
        <h1 className="mt-5 font-serif text-[36px] font-bold text-ink lg:text-[44px]">
          {taxon.name}
        </h1>
        <p className="mt-3 text-[14px] text-ink-muted">
          {posts.length} 篇文章{taxon.description ? ` · ${taxon.description}` : ""}
        </p>
        <hr className="mt-8 border-line" />
      </header>

      <ul className="mt-2 border-t border-line">
        {posts.map((post) => (
          <li key={post.slug} className="border-b border-line">
            <Link
              href={`/posts/${post.slug}`}
              className="group grid grid-cols-[48px_minmax(0,1fr)_auto] items-baseline gap-5 py-4"
            >
              <span className="font-mono text-[12px] text-ink-ghost">
                {String(post.series?.order ?? 0).padStart(2, "0")}
              </span>
              <span className="font-serif text-[16px] font-semibold leading-[1.5] text-ink transition-opacity group-hover:opacity-75">
                {post.title}
              </span>
              <span className="hidden font-mono text-[11px] text-ink-ghost sm:inline">
                {post.readingMinutes} 分钟
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <p className="mt-8">
        <Link
          href="/series"
          className="font-mono text-[11px] text-ink-faint transition-colors hover:text-ink"
        >
          ← 全部系列
        </Link>
      </p>
    </div>
  );
}
