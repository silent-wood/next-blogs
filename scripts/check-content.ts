import {
  getAllPosts,
  getCategories,
  getSearchIndex,
  getSeries,
  getTags,
} from "../lib/posts";

/**
 * 内容校验入口：只加载并校验全部 Markdown，不执行完整 Next 构建。
 * 校验规则与 next build 共用 lib/posts.ts，任何错误都会以非 0 退出。
 */
try {
  const posts = getAllPosts();
  const categories = getCategories();
  const series = getSeries();
  const tags = getTags();
  getSearchIndex();

  console.log(
    `[content] 校验通过：${posts.length} 篇文章 / ${categories.length} 个分类 / ${series.length} 个系列 / ${tags.length} 个标签`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
