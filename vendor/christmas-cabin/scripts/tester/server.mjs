#!/usr/bin/env node
/**
 * 测试台的本地服务器（零依赖，只用 Node 自带模块）。双击项目根目录的「测试.bat」会自动启动它。
 *   http://127.0.0.1:4180/          测试台（scripts/tester/index.html）
 *   http://127.0.0.1:4180/gift/     礼物版（dist-gift/）
 *   http://127.0.0.1:4180/public/   公开版（dist/）
 * 同一个地址下，测试台才能直接操作壁纸（切日子、模拟属性栏、模拟放歌、暂停……）。
 * 只监听本机 127.0.0.1，局域网里别的电脑访问不到。关掉这个黑窗口 = 停止测试台。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const MOUNTS = {
  '/gift/': path.join(root, 'dist-gift'),
  '/public/': path.join(root, 'dist'),
  '/': here,
};
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
};

const server = http.createServer((req, res) => {
  let url;
  try {
    url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  // 浏览器自己会要网页小图标；壁纸和测试台都没有，回一个「空」，免得控制台报 404
  if (url.endsWith('/favicon.ico')) {
    res.writeHead(204).end();
    return;
  }
  const mount = Object.keys(MOUNTS).find((m) => url.startsWith(m));
  const base = MOUNTS[mount];
  let file = path.normalize(path.join(base, url.slice(mount.length)));
  // 不允许跳出挂载目录
  if (!file.startsWith(base)) {
    res.writeHead(403).end();
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`没有这个文件：${url}`);
    return;
  }
  const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  const size = fs.statSync(file).size;
  // 音频要支持分段读取（拖进度 / 循环播放时浏览器会发 Range 请求）
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' });
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

const listen = (port) => {
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && port < 4190) listen(port + 1);
    else {
      console.error('测试台启动失败：', e.message);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const addr = `http://127.0.0.1:${port}/`;
    console.log('');
    console.log('  测试台已经打开：' + addr);
    console.log('  （没自动弹出浏览器的话，把上面的地址复制到浏览器里）');
    console.log('');
    console.log('  测完关掉这个窗口就行。');
    if (!process.argv.includes('--no-open')) exec(`cmd /c start "" "${addr}"`);
  });
};
listen(4180);
