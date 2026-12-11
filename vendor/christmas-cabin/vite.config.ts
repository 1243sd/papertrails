import { defineConfig, type Plugin } from 'vite';

/**
 * Wallpaper Engine 以 file:// 打开 index.html。Chromium 在 file:// 下会因 CORS
 * 拒绝 <script type="module"> 与带 crossorigin 的资源，所以构建产物必须是：
 *   - 单个 IIFE 经典脚本（不是 ES Module），放在 body 末尾按顺序执行
 *   - 去掉所有 crossorigin 属性
 *   - 不做 modulepreload、不把资源 base64 内联进 HTML/JS
 * 开发模式（vite dev，http://）不受影响，仍走原生 ESM。
 */
function fileProtocolSafeHtml(): Plugin {
  return {
    name: 'we-file-protocol-safe-html',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // 执行顺序保持原生语义：普通脚本（personal.js）按书写顺序先执行，ES Module 本来就是延迟执行，转成经典脚本后排在它们后面
        const classic: string[] = [];
        const modules: string[] = [];
        let out = html.replace(/<script\b([^>]*)\bsrc="([^"]+)"[^>]*><\/script>\s*/g, (m, _attrs: string, src: string) => {
          (/\btype\s*=\s*["']module["']/.test(m) ? modules : classic).push(src);
          return '';
        });
        out = out.replace(/\s+crossorigin(="[^"]*")?/g, '');
        const tags = [...classic, ...modules].map((src) => `<script src="${src}"></script>`).join('\n');
        return out.replace('</body>', `${tags}\n</body>`);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [fileProtocolSafeHtml()],
  // 显式绑定 127.0.0.1：Node 17+ 下 localhost 可能只解析到 IPv6 ::1，部分浏览器 / 代理连 IPv4 时会被拒绝
  // open：启动后自动用系统默认浏览器打开，不用手动输网址
  server: { host: '127.0.0.1', port: 5173, strictPort: true, open: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: true },
  build: {
    target: 'chrome110',
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: false,
    cssCodeSplit: false,
    sourcemap: false,
    // 主程序里打包了 Poly Haven 模型的几何数据（约 1.2 MB，见 scripts/import-polyhaven.mjs），体积是预期内的
    chunkSizeWarningLimit: 3000,
    rolldownOptions: {
      output: {
        format: 'iife',
        codeSplitting: false,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
