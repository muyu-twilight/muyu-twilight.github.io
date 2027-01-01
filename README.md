# 暮余的个人博客

零第三方依赖的静态个人博客：在本地写作台写 Markdown，自动生成 `docs/`，再提交并推送到 GitHub Pages。

## 快速开始

需要 Node.js 18+ 和 Git，不需要执行 `npm install`。

Windows 下可以直接双击项目根目录的 `启动写作台.cmd`：它会启动本地写作台并自动打开浏览器。使用期间保持弹出的窗口不要关闭，关闭窗口即停止服务。

也可以在终端执行：

```powershell
npm run admin
```

启动后在浏览器访问 http://127.0.0.1:4400 ；`npm run admin:open` 会自动打开浏览器。

- 写文章 → 预览 → 保存草稿或“发布并推送”
- “发布并推送”会把文章写入 `content/posts/`，重建 `docs/`，并自动执行 `git add`、`git commit`、`git push`
- 草稿只保存在本机；预览不会写入站点或提交；草稿在发布前不会推送
- 支持上传图片、编辑和删除文章、编辑关于页、管理友链和图库
- 仅生成站点不推送：`npm run build`
- 换端口启动：`$env:PORT=4500; npm run admin`

写作台只监听本机，没有登录功能，请不要暴露到公网。

## GitHub Pages

首次上线时，在 GitHub 仓库设置一次：

**Settings → Pages → Deploy from a branch → `main` → `/docs` → Save**

然后把本地提交推送到远端：

```powershell
git push -u origin main
```

如果本地尚未提交过，先执行 `git add -A` 和 `git commit -m "init blog"`。

站点地址：https://muyu-twilight.github.io/ 。推送后 GitHub Pages 需要几分钟完成部署。

## 目录

```text
content/site.json   站点标题、作者、简介、网址
content/about.md    关于页
content/friends.json 友链列表与 GitHub 申请仓库
content/gallery.json 图库分类和图片
content/posts/      已发布文章
content/drafts/     草稿（仅本机，不进入 Git）
content/uploads/    写作台暂存/草稿图片（未发布，不进入 Git；发布后移到 docs/uploads）
assets/             首页头像、站点样式与脚本
tools/              生成器与本地写作台
docs/               构建生成的静态站点（GitHub Pages 发布目录，请勿手改；已发布图片在 docs/uploads/）
```

## 手动编辑

文章也可以直接创建 `content/posts/<slug>.md`，`slug` 使用小写英文、数字和连字符：

```markdown
---
title: "文章标题"
date: "2027-01-01"
category: "随笔"
tags: ["标签一", "标签二"]
summary: "摘要，留空会自动截取正文开头"
cover: ""
pinned: false
---

正文内容（Markdown）。
```

站点信息修改 `content/site.json`（包括标题、作者、简介、`avatar` 首页头像和 GitHub 地址），关于页修改 `content/about.md`。正文支持常用 Markdown 语法，原始 HTML 会作为普通文字转义显示。

## 友链

`/friends/` 页面展示友链列表、本站信息和友链申请表单。友链收录在 `content/friends.json`：

本地写作台的“友链管理”页也可以直接添加、编辑和删除友链，保存时会自动重新生成页面并提交推送。

```json
{
  "repository": "muyu-twilight/muyu-twilight.github.io",
  "friends": [
    {
      "name": "朋友站点",
      "url": "https://example.com/",
      "avatar": "https://example.com/avatar.png",
      "description": "一句话介绍"
    }
  ]
}
```

访客可以复制本站信息，填写自己的站点资料后一键打开预填好的 GitHub Issue 提交申请。`repository` 对应的仓库需要开启 Issues；留空时隐藏 GitHub 提交按钮，但“仅复制申请文本”仍可使用。

提交友链申请不需要先添加本站友链；头像可以留空，留空时友链卡片会显示站点名称首字的圆角文字头像。

## 图库

`/gallery/` 页面按分类展示图片，支持按分类筛选，也可以在当前分类内继续按标签筛选。图库数据保存在 `content/gallery.json`：

```json
{
  "categories": ["日常", "风景"],
  "photos": [
    {
      "url": "/uploads/2027/01/example.png",
      "thumb": "/uploads/2027/01/example.thumb.webp",
      "description": "描述",
      "tags": ["日常", "记录"],
      "category": "日常",
      "date": "2027-01-01"
    }
  ]
}
```

图片地址支持 `/uploads/` 本地上传路径或 http(s) 外链；描述、标签和日期可以留空。单张图库图片最大 20 MB，支持 PNG / JPG / GIF / WebP。通过写作台上传图片时会自动生成缩略图，保存本地图片时也会为缺少缩略图的图片补生成；公开图库默认只加载缩略图，点击图片后才加载原图。http(s) 外链没有缩略图，会直接显示原图。选择照片时，如果图片包含 EXIF 拍摄日期，写作台会自动填入日期；日期右侧的「设为今日」可以随时改成当天日期。

图库按图片日期从新到旧排列；同一天的图片保持添加/保存时的先后顺序，没有填写日期的图片排在最后。公开图库和写作台图库列表使用同一排序规则。

公开图库的图片卡片只显示完整图片，不显示下方说明；图片保持原始比例并按行等高排版，满行至少展示 3 张，竖图会控制在与同一行图片相同的高度。点击图片会打开全屏查看器：底部居中区域左侧显示标签、描述、分类和日期，右侧显示缩放大小与「原图」链接；支持上一张/下一张、以画面中心为基准的滚轮连续缩放、放大后按住左键拖动图片，以及查看原始尺寸信息。

写作台图库管理提供“暂存区”：新图片上传后先保存在本机 `content/uploads/`，填写信息加入暂存区，可连续添加、编辑或移除，确认无误后点击“发布暂存图片并推送”，多张图片会在一次 Git 提交中一起写入图库、移到 `docs/uploads/`、重新生成页面并推送。暂存条目保存在本机 `content/gallery-staging.json`，不会进入 Git；移除或清空暂存图片时会清理不再被引用的临时文件。

在文章编辑页设置封面时，除直接上传或填写地址外，还可以点击“从图库选择”直接从已发布图库中挑选图片作为文章封面，并支持按标签、分类、描述筛选；正文工具栏的“从图库选择插入”会在光标处插入图库图片的 Markdown 引用。封面和正文插图都只保存图片 URL 引用，不会复制图片文件，删除图库图片前请注意已被文章引用的情况。

空分类不会出现在公开图库页，但会保留在本机写作台里。写作台“图库管理”可以添加、重命名、删除分类，也可以上传、编辑和删除图片；保存后会自动重建站点并提交推送。删除分类前需要先移走该分类下的图片；删除图片会重新生成站点，不再被引用的发布图片会从 `docs/uploads/` 中移除。已发布图片统一保存在 `docs/uploads/`，写作台直接从 `docs/uploads/` 读取展示。

## 归档

`/archive/` 按年份和月份折叠展示文章。默认展开当前年份和当前月份；如果当前年月没有文章，会回退到最近有文章的年月。页面左侧的“拾光导航”默认收起，展开后只列出有文章更新的年份和月份，点击后会自动收起其他年份和月份，只展开所选年月。

## 分类与标签

`/categories/` 和 `/tags/` 展示分类/标签总览列表，点击某一项进入对应详情页。详情页中的文章按年份和月份两级折叠，默认展开最近有文章的月份；展开折叠后显示完整文章卡片。页面左侧提供“拾光导航”（默认收起），可快速跳转到指定年份和月份。

## 注意事项

- 推送使用本机已有的 Git 凭据，网页不会保存 GitHub token。推送失败时本地提交会保留，可在写作台右上角点击“推送到远端”重试。
- 如果发布时出现 `EPERM ... rename ... docs`，说明 Windows 拒绝重命名被占用的 `docs` 目录。写作台会自动重试并改为原地同步；若仍失败，关闭占用 `docs` 的终端、编辑器或本地预览程序后重试。文章源文件会自动回滚，不会丢失。
- 当前版本不包含 RSS 和评论；站内搜索是简单的关键词匹配。
