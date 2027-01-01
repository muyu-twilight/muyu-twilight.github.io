import { buildSite } from "./lib/site.mjs";

try {
  const result = await buildSite();
  console.log(
    `站点生成完成：${result.posts} 篇文章，${result.categories} 个分类，${result.tags} 个标签，${result.gallery} 张图库图片。`
  );
  console.log("输出目录：docs/");
  for (const warning of result.warnings) console.warn(`提示：${warning}`);
} catch (error) {
  console.error("站点生成失败：", error);
  process.exitCode = 1;
}
