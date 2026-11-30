import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const output = resolve(process.argv[2] ?? join(tmpdir(), 'papertrails-summer-blockout'));
const candidates = [process.env.PAPERTRAILS_CHROME,
  join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
  join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'];
let browser;
for (const file of candidates.filter(Boolean)) {
  try { await access(file); browser = file; break; } catch { /* try next browser */ }
}
if (!browser) throw new Error('Set PAPERTRAILS_CHROME to a Chromium executable.');

await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'papertrails-summer-authoring-'));
let finish, fail;
const finished = new Promise((resolveDone, rejectDone) => { finish = resolveDone; fail = rejectDone; });
const server = await createServer({
  server: { host: '127.0.0.1', port: 5298, hmr: false },
  plugins: [{
    name: 'summer-blockout-capture',
    configureServer({ middlewares }) {
      middlewares.use('/__summer_capture', async (req, res) => {
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end('<!doctype html><script type="module" src="/art-source/summer/snapshot.mjs"></script>');
          return;
        }
        try {
          const name = req.url.slice(1).split('?')[0];
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const contents = Buffer.concat(chunks);
          if (name === 'error') throw new Error(contents.toString());
          if (name === 'done') finish();
          else {
            if (!/^summer-[a-z-]+\.glb$/.test(name)) throw new Error(`Unexpected model name ${name}`);
            await writeFile(join(output, name), contents);
            console.log(name, contents.byteLength);
          }
          res.end('OK');
        } catch (error) { res.statusCode = 500; res.end(error.message); fail(error); }
      });
    },
  }],
});

let chrome;
const timeout = setTimeout(() => fail(new Error('Summer blockout capture timed out.')), 60000);
try {
  await server.listen();
  chrome = spawn(browser, ['--headless=new', '--no-first-run', '--user-data-dir=' + profile,
    new URL('__summer_capture', server.resolvedUrls.local[0]).href], { windowsHide: true, stdio: 'ignore' });
  chrome.once('error', fail);
  chrome.once('exit', (code) => fail(new Error(`Chromium exited with code ${code}`)));
  await finished;
} finally {
  clearTimeout(timeout);
  if (chrome && chrome.exitCode === null) {
    const stopped = new Promise((resolveStop) => chrome.once('exit', resolveStop));
    chrome.kill();
    await stopped;
  }
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 6 });
}
