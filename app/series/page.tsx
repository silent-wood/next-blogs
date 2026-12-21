import type { Metadata } from "next";
import Link from "next/link";
import { getPostsBySeries, getSeries } from "@/lib/posts";
import { alternatesFor } from "@/lib/seo";

export const metadata: Metadata = {
  title: "系列",
  description: "按系列连续阅读的文章集合。",
  alternates: alternatesFor("/series"),
};

export default function SeriesListPage() {
  const seriesList = getSeries();

  return (
    <div className="mx-auto max-w-[960px] px-5 pb-24 pt-12 lg:pt-16">
      <header>
        <p className="flex items-center gap-2.5">
          <span className="h-[5px] w-[5px] rounded-full bg-accent" aria-hidden="true" />
          <span className="eyebrow">SERIES · 系列</span>
        </p>
        <h1 className="mt-5 font-serif text-[36px] font-bold text-ink lg:text-[44px]">
          按系列阅读
        </h1>
        <hr className="mt-8 border-line" />
      </header>

      {seriesList.length === 0 ? (
        <p className="mt-8 text-[14px] text-ink-muted">暂无系列文章。</p>
      ) : (
        <ul className="mt-2">
          {seriesList.map((series) => {
            const posts = getPostsBySeries(series.id);
            return (
              <li key={series.id} className="border-b border-line py-6">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-serif text-[22px] font-semibold text-ink">
                    <Link
                      href={`/series/${series.slug}`}
                      className="transition-opacity hover:opacity-75"
                    >
                      {series.name}
                    </Link>
                  </h2>
                  <span className="font-mono text-[11px] text-ink-ghost">
                    {series.count} 篇
                  </span>
                </div>
                {series.description && (
                  <p className="mt-2 text-[13px] leading-[1.7] text-ink-muted">
                    {series.description}
                  </p>
                )}
                <p className="mt-2 line-clamp-1 font-mono text-[11px] text-ink-faint">
                  {posts.map((post) => post.title).join(" / ")}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
