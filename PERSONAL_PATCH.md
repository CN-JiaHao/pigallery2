# 个人改动（相对于 3.8.0 官方源码）

这个分支在原版 PiGallery 2 3.8.0 上加了一个功能：**在画廊里直接删除文件夹和照片（多选）**。
官方 4.0 的 `UIActionTarget` 目前只有 `'media'`（注释写着 "Later releases add more"），
扩展接口没有任何目录级能力，所以这只能改源码。

升级上游时，按下面的清单 merge 即可，除此之外没有改动原生行为。

## 改动文件

| 文件 | 改动 |
|---|---|
| `src/backend/middlewares/GalleryMWs.ts` | 新增 `bulkDelete` / `bulkMove` 中间件 + 3 个私有辅助方法（路径规范化、同名避让、跨挂载点移动） |
| `src/backend/routes/GalleryRouter.ts` | 新增 `POST <apiPath>/gallery/bulk-delete` 和 `/gallery/bulk-move`，仅 Admin，挂 `express.json()` |
| `src/frontend/app/ui/gallery/selection.service.ts` | **新文件**，全局选择态 + 调删除/移动接口 |
| `src/frontend/app/ui/gallery/move-to/move-to.gallery.component.{ts,html,css}` | **新文件**，移动目标目录选择弹窗（面包屑 + 子目录列表） |
| `src/frontend/app/ui/gallery/directories/directory/directory.gallery.component.{ts,html,css}` | 目录瓦片：右键/长按唤出、勾选态、选择模式下不跳转 |
| `src/frontend/app/ui/gallery/grid/photo/photo.grid.gallery.component.{ts,html,css}` | 照片瓦片：同上，选择模式下不打开灯箱 |
| `src/frontend/app/ui/gallery/gallery.component.{ts,html,css}` | 底部操作条（已选 n 项 / 移动到… / 删除 / 取消）+ 删除确认与刷新 |
| `src/frontend/app/model/scroll-restoration.service.ts` | 修上游 3.8.0 的后退滚动恢复：目标位置在 `NavigationStart` 就设定（缓存页面在 `NavigationEnd` 前就渲染完），并按路径兜底记位置 |
| `src/frontend/app/ui/gallery/grid/grid.gallery.component.ts` | 同上，恢复时若页面还不够高（行还没渲染量好），接下来的几帧继续滚到目标位置 |
| `Dockerfile.personal` | **新文件**，从源码构建镜像（node 26 + 系统 libvips，保留 HEIC 支持） |
| `.github/workflows/personal-image.yml` | **新文件**，推 `personal` 分支即构建并推 ghcr.io。除浮动的 `3.8.0-personal` / `personal` 外，每次构建另推一个不可变标签 `3.8.0-personal-<yyyymmdd>-r<运行号>`，任何一版都能事后精确拉回 |

## 行为

- **电脑**：在文件夹或照片上点右键 → 该项被选中，底部出现操作条；再点其他瓦片可继续勾选。
- **手机**：长按 480ms，同上。选择模式下单击瓦片 = 勾选/取消。
- **删除**：整目录一起移走（一次 rename，几 GB 也是瞬间），照片保持相对路径。
- **移动**：选择模式下点「移动到…」→ 弹窗里逐层进入目标文件夹 → 「移到这里」。
  是剪切不是复制：整个文件夹一次 rename 搬过去，源位置不再保留；同名自动加 ` (1)`。
  不能移进自己或自己的子目录；已经在目标文件夹里的条目会跳过并提示；
  同时选中父目录和它里面的东西时，只搬父目录（否则会搬两次）。
- 目标目录：`<Media.tempFolder 的兄弟目录>/trash/<yyyy-mm-dd>/<相对路径>`
  （容器内即 `/app/data/trash`，Docker 里映射到 NAS 的 `W Work/picture/.pg2-trash`）。
  它在图片目录**之内**，所以 `Indexing.excludeFolderList` 里加了 `.pg2-trash`，
  索引器会跳过它 —— 画廊、搜索、去重、人脸都看不到回收站。
- 同一天重复删同名 → 自动加 ` (1)`、` (2)`。
- 路径穿越（`..`）、空路径、不存在的路径 → 逐条拒绝并在响应里返回原因。
- 只有 Admin 角色能看到和触发。

## 注意

- 删除后调用 `ObjectManagers.onDataChange(null)`，前端 `reloadCurrentContent()`。
- `Dockerfile.personal` 保留 `SHARP_FORCE_GLOBAL_LIBVIPS=1` + 系统 `libvips42`，
  否则 iPhone 的 HEIC 照片会打不开。
- 回收站的浏览/还原/清空仍由扩展 `delete-media` 提供（`/pgapi/extension/delete-media/trash`），
  它读的正是同一个 `trash` 目录。
