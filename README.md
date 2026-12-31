# 暮余的个人博客

一个零第三方依赖的静态个人博客：Markdown 写作、本地网页后台、静态页面生成、Git 提交和 GitHub Pages 推送都在本机完成。

## 功能

- 文章：标题、发布日期、链接别名（slug）、摘要、分类、标签、封面图、置顶
- 页面：首页文章列表、文章详情、分类、标签、年份归档、全文搜索、关于页、404 页
- 本地写作台：新建文章、编辑文章、删除文章、草稿箱、编辑关于页、上传图片、发布前本地预览
- 发布流程：草稿只存本机；预览不会写入公开站点；点“发布并推送”后自动生成 `docs/` 并执行 git add / commit / push
- 文章链接：`/posts/<slug>/`
- 图片：支持本地上传（PNG / JPG / GIF / WebP，单张不超过 10 MB）和 `http(s)` 外链

> 首版不包含 RSS、评论和拼音/模糊搜索。站内搜索采用静态索引加关键词匹配，可搜索标题、摘要、分类、标签和正文。

## 环境要求

- Node.js 18 或更高版本（当前项目在 Node.js 24 下开发和测试）
- Git，并且当前仓库已经配置好可推送的 `origin` 和账号凭据
- 不需要执行 `npm install`，项目没有第三方依赖

## 快速开始

### 1. 启动本地写作台

在项目根目录执行：

```powershell
npm run admin
```

看到下面的提示后，在浏览器打开该地址：

```text
暮余的个人博客 · 本地写作台已启动：http://127.0.0.1:4400
```

写作台只监听 `127.0.0.1`，同一局域网或公网的其他设备无法访问。它没有登录功能，请不要把它暴露到公网，也不要修改成监听 `0.0.0.0`。

如果 4400 端口被占用，可以临时换一个端口：

```powershell
$env:PORT=4500; npm run admin
```

### 2. 写文章并发布

1. 打开“写文章”，填写标题、日期、分类、标签等，写下 Markdown 正文。
2. 需要图片时点“上传并插入图片”，或点“上传封面”；也可以直接填写 `https://` 外链图片地址。
3. 点“预览”打开本地预览（仅在当前电脑可见，不会写入 `docs/`，也不会提交）。
4. 点“保存草稿”会把文章保存到 `content/drafts/`，只存在本机，不生成公开页面，不提交、不推送。
5. 点“发布并推送”会：
   - 将文章写入 `content/posts/<slug>.md`（如果是草稿，则移出草稿箱）；
   - 重新生成整个 `docs/`；
   - 执行 `git add`、`git commit`、`git push origin HEAD`。

“文章管理”里可以编辑、删除已发布文章，或继续编辑草稿；“关于页”里可以预览、保存并推送关于页内容。

### 3. 只生成站点，不推送

```powershell
npm run build
```

输出位于 `docs/`。`docs/` 是生成结果，请不要手动修改，重新构建会整体覆盖它。

## GitHub Pages 首次设置

本项目已经配置为：源码与生成结果都在 `main` 分支，静态成品位于 `docs/`，并带有 `.nojekyll` 文件。

首次上线需要在 GitHub 仓库网页上设置一次：

1. 将本地仓库推送到 `origin`（见下方“首次推送”）。
2. 打开仓库 **Settings → Pages**。
3. **Build and deployment → Source** 选择 **Deploy from a branch**。
4. **Branch** 选择 `main`，目录选择 **`/docs`**，点击 **Save**。
5. 等待 Pages 部署完成后，访问 https://muyu-twilight.github.io/ 。

之后的每次“发布并推送”都会自动更新线上站点，GitHub Pages 通常需要几分钟完成部署。

### 首次推送

如果项目文件已经在本地初始化并提交（例如当前开发完成后），只需要推送：

```powershell
git push -u origin main
```

如果项目文件还没有提交过：

```powershell
git add -A
git commit -m "init blog"
git push -u origin main
```

`.gitignore` 已经排除了草稿和上传的原始图片目录，请保持这些规则。

## Git 凭据与推送失败

- 写作台调用本机 `git`，使用你电脑已有的 SSH key、SSH agent 或 Windows 凭据管理器；网页中不会保存 GitHub token。
- 如果推送失败，文章内容、`docs/` 生成结果和本地提交会保留。检查网络、仓库写入权限或 Git 凭据后，点击写作台右上角的“推送到远端”重试。
- 如果本机还没有让 Git 记住凭据，可以先在终端手动执行一次 `git push origin HEAD`，按提示完成登录。
- 如果 Git 提交失败，通常是本机没有配置提交者信息，检查：

```powershell
git config user.name
git config user.email
```

## 目录结构

```text
content/
  site.json                 站点标题、作者、简介、网址、GitHub 地址
  about.md                  关于页 Markdown
  posts/*.md                已发布文章（会随提交推送）
  drafts/                   草稿（仅本机，已被 .gitignore 忽略）
  uploads/                  上传的原始图片（默认忽略，发布时被引用才加入提交）
assets/
  site.css                  博客样式
  site.js                   站内搜索脚本
tools/
  admin.mjs                 本地写作台服务
  build.mjs                 命令行构建入口
  admin/                    本地写作台页面
  lib/                      生成器、Markdown、Git、发布逻辑
docs/                       构建生成的静态站点（GitHub Pages 发布目录）
```

## 站点配置

编辑 `content/site.json`：

```json
{
  "title": "暮余的个人博客",
  "author": "暮余",
  "subtitle": "记录代码与生活",
  "description": "暮余的个人博客，记录代码、学习与生活。",
  "url": "https://muyu-twilight.github.io",
  "github": "https://github.com/muyu-twilight"
}
```

修改后执行 `npm run build` 或通过写作台发布任意内容，即可重新生成站点。请保持 `url` 末尾不带斜杠。

关于页在写作台的“关于页”或直接编辑 `content/about.md`。

## 手动新增文章

也可以直接创建 `content/posts/<slug>.md`（`<slug>` 只能是小写英文字母、数字和连字符）：

```markdown
---
title: "文章标题"
date: "2027-01-01"
category: "随笔"
tags: ["标签一", "标签二"]
summary: "摘要，不填时会自动截取正文开头。"
cover: ""
pinned: false
---

这里是 Markdown 正文。
```

正文支持常用 Markdown：标题、段落、加粗、斜体、删除线、链接、图片、引用、有序/无序列表（可嵌套）、代码块、行内代码、表格、分割线。出于安全考虑，正文里的原始 HTML 会作为普通文字转义显示。

## 草稿、图片与“不推送”的边界

- 草稿保存在 `content/drafts/`，该目录被 `.gitignore` 忽略；写作台不会提交它。
- 上传的图片先放到 `content/uploads/YYYY/MM/`。该目录默认被忽略，只有被已发布文章或关于页引用时，写作台才会在执行“发布并推送”时把对应图片加入本次提交。
- 因此，草稿里的图片在被文章正式引用发布前不会被推送。
- 只点“预览”不会写入 `docs/`，不会产生 Git 提交，也不会推送。
- 删除已发布文章后会重新生成站点并提交、推送；删除草稿只影响本机。

## 写作台接口概览（供排查问题）

写作台只在本机 `http://127.0.0.1:4400` 提供页面与接口：

- `GET /api/state`：读取文章、草稿、关于页和 Git 状态
- `POST /api/preview`：生成本地预览 HTML
- `POST /api/upload`：上传图片到本机
- `POST /api/draft`：保存草稿
- `POST /api/publish`：生成站点、提交并推送
- `POST /api/delete`：删除文章/草稿
- `POST /api/about`：更新关于页并推送
- `POST /api/push`：重试推送当前分支的本地提交

这些接口只允许来自本机写作页面的请求，不依赖也不保存 GitHub token。

## 常见问题

### 发布时提示“站点生成失败”，详细信息包含 `EPERM ... rename ... docs`

这表示 Windows 当时不允许直接重命名 `docs` 目录，通常是有程序正占用该目录（例如终端当前目录停在 `docs`、编辑器或本地预览服务正在读取其中的文件，也可能是杀毒软件短暂扫描）。

- 写作台会先重试；仍失败时会自动改为原地同步更新 `docs`，一般不需要手动处理。
- 如果两种方式都失败，请关闭占用 `docs` 的程序后重新点击发布。文章源文件会自动回滚，文章内容不会丢失。
- 已经生成的本地提交和推送失败提示，可以在写作台右上角查看并重试推送。
