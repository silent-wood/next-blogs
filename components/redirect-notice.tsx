import Link from "next/link";

/**
 * 已下线地址的静态重定向页。
 * 纯静态站没有服务端 301，这里用 meta refresh + 可见链接完成跳转，并配合页面 metadata 的 canonical。
 */
export function RedirectNotice({ to, title }: { to: string; title: string }) {
  return (
    <div className="mx-auto max-w-[680px] px-5 py-24 text-center">
      <meta httpEquiv="refresh" content={`0;url=${to}`} />
      <h1 className="font-serif text-[28px] font-bold text-ink">{title}</h1>
      <p className="mt-4 text-[14px] leading-[1.8] text-ink-muted">
        你要找的内容已经移动到新地址，如果浏览器没有自动跳转，请点击下面的链接。
      </p>
      <Link
        href={to}
        className="mt-6 inline-block rounded-xs bg-accent px-5 py-2.5 text-[13px] font-medium text-accent-contrast"
      >
        前往新地址
      </Link>
    </div>
  );
}
