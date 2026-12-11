# 圣诞暖光小屋来源

本目录来自本地快照 `E:/christmas-cabin-wallpaper-main`。`upstream-manifest.json` 记录导入前的路径、文件大小和 SHA-256。源码、运行素材、源模型、构建工具和文档均随快照归档。

独立版运行 `npm ci` 和 `npm run release`，礼物版继续使用 `private/personal.js` 和 `npm run gift`。默认游戏版从 Papertrails 根运行 `npm run dev` 或 `npm run build`，通过 `papertrails` 构建模式启用游戏桥接。

游戏桥接维护区域包括 `src/embedded.ts`、`src/main.ts`、应用生命周期、键盘与音频适配，以及独立的「冬日回忆」物件。材质、模型、音乐、节日逻辑和 Wallpaper Engine 主机接口来自原项目。源码许可与素材署名见 [LICENSE](LICENSE) 和 [README](README.md#credits--素材与许可)。
