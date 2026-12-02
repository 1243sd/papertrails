// Render the exported castle details with the project's Three.js in headless Chromium.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { promises as fs } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const review = path.resolve(process.argv[2]);
const colonnade = process.argv.includes('--colonnade');
const slugs = colonnade ? ['wedding-colonnade'] : [
  '01-crystal-spire', '02-gothic-entrance', '03-wedding-columns',
  '04-crystal-finial', '05-wedding-balustrade', '06-crystal-lantern',
];
const labels = colonnade ? ['WEDDING COLONNADE'] : ['CRYSTAL SPIRE', 'GOTHIC ENTRANCE', 'WEDDING COLUMNS',
  'CRYSTAL FINIAL', 'WEDDING BALUSTRADE', 'CRYSTAL LANTERN'];
const require = createRequire(import.meta.url);
const three = path.dirname(path.dirname(require.resolve('three')));
const temp = await fs.realpath(os.tmpdir());
let executable;
for (const candidate of [
  process.env.PAPERTRAILS_CHROME,
  path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
  path.join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/chromium', '/usr/bin/google-chrome',
]) {
  if (!candidate) continue;
  try { await fs.access(candidate); executable = candidate; break; } catch { /* Try the next path. */ }
}
assert(executable, 'Set PAPERTRAILS_CHROME to a Chromium executable.');

const page = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Crystal castle GLB review</title>
<style>
body{margin:0;background:#141a2a;color:#d9c6a5;font:13px system-ui;overflow:hidden}
canvas{display:block}.labels{display:grid;position:absolute;inset:0;grid-template:${colonnade ? '1fr/1fr' : 'repeat(2,1fr)/repeat(3,1fr)'};pointer-events:none}
span{align-self:end;justify-self:start;margin:0 0 21px 25px;letter-spacing:.13em}
</style>
<div class="labels">${labels.map(label => '<span>' + label + '</span>').join('')}</div>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

window.review = (async () => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(1380, 930);
  document.body.prepend(renderer.domElement);
  const lighting = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(lighting, .095).texture;
  lighting.dispose();
  pmrem.dispose();
  const loader = new GLTFLoader();
  const slugs = ${JSON.stringify(slugs)};
  const colonnade = ${colonnade};
  const out = [];
  for (let i = 0; i < slugs.length; i++) {
    const slug = slugs[i];
    const { scene: asset, scenes } = await loader.loadAsync('/models/' + slug + '.glb');
    const scene = new THREE.Scene();
    scene.environment = environment;
    scene.background = new THREE.Color(i % 2 ? 0x242f47 : 0x29344c);
    const sunlight = new THREE.DirectionalLight(0xffd3a7, 2.15);
    sunlight.position.set(-2, 5, 4);
    scene.add(sunlight, asset);
    const bbox = new THREE.Box3().setFromObject(asset);
    const dimensions = bbox.getSize(new THREE.Vector3());
    if (scenes.length !== 1 || !dimensions.toArray().every(d => d > 0 && Number.isFinite(d)) || dimensions.length() > 40)
      throw new Error(slug + ': unexpected bounds or unrelated objects in GLB');
    const center = bbox.getCenter(new THREE.Vector3());
    let meshes = 0, transmissiveMeshes = 0, sheerMeshes = 0;
    const chandelierIds = new Set();
    asset.traverse(obj => {
      if (!obj.isMesh) return;
      if (!obj.geometry.getAttribute('normal')) throw new Error(slug + ': missing normals');
      meshes++;
      if (obj.material.transmission > 0) transmissiveMeshes++;
      if (obj.material.transparent && obj.material.opacity > 0 && obj.material.opacity < .8) sheerMeshes++;
      const chandelier = /chandelier[ _]*([0-9]+)/i.exec(obj.name);
      if (chandelier) chandelierIds.add(chandelier[1]);
    });
    const width = colonnade ? 1370 : 450;
    const height = colonnade ? 920 : 455;
    const aspect = width / height;
    const extent = Math.max(dimensions.x, dimensions.y * aspect, dimensions.z) * (colonnade ? .54 : .68);
    const camera = new THREE.OrthographicCamera(-extent, extent, extent / aspect, -extent / aspect, .02, 120);
    const direction = colonnade ? new THREE.Vector3(1, .31, .54)
      : new THREE.Vector3([.20, .27, .37, .45, .34, .38][i], i === 4 ? .28 : .15, 1);
    camera.position.copy(center).add(direction.normalize().multiplyScalar(48));
    camera.lookAt(center);
    const x = 5 + (i % 3) * 460;
    const y = colonnade ? 5 : 5 + (1 - Math.floor(i / 3)) * 465;
    renderer.setScissorTest(true);
    renderer.setScissor(x, y, width, height);
    renderer.setViewport(x, y, width, height);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    if (gl.getError() !== gl.NO_ERROR) throw new Error(slug + ': WebGL draw failed');
    if (meshes < 6 || !transmissiveMeshes || !renderer.info.render.calls || !renderer.info.render.triangles)
      throw new Error(slug + ': incomplete WebGL render');
    if ((colonnade || i === 2 || i === 4) && !sheerMeshes) throw new Error(slug + ': sheer fabric lost its opacity value');
    if (colonnade && chandelierIds.size !== 3) throw new Error(slug + ': expected three chandeliers');
    out.push({ slug, meshes, transmissiveMeshes, sheerMeshes, chandeliers: chandelierIds.size, calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, dimensions: dimensions.toArray() });
  }
  return out;
})();
</script>`;

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page);
    return;
  }
  const model = slugs.find(slug => pathname === '/models/' + slug + '.glb');
  const module = pathname.startsWith('/three/') && !pathname.includes('..') && pathname.endsWith('.js');
  if (!model && !module) { res.writeHead(404).end(); return; }
  const file = model ? path.join(review, 'glb', model + '.glb') : path.join(three, pathname.slice(7));
  try {
    const contents = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': model ? 'model/gltf-binary' : 'text/javascript' });
    res.end(contents);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = await fs.mkdtemp(path.join(temp, 'papertrails-detail-review-'));
const browser = spawn(executable, [
  '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run',
  '--disable-dev-shm-usage', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
let socket;
try {
  let port;
  for (let i = 0; i < 120; i++) {
    try {
      [port] = (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
      break;
    } catch { await wait(100); }
  }
  assert(port, 'Chromium did not start.');
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  assert(tabs[0], 'Chromium page unavailable.');
  socket = new WebSocket(tabs[0].webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    pending.get(message.id)?.(message);
  };

  function cdp(method, params = {}) {
    const idForCall = ++id;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chromium timed out: ' + method)), 90000);
      pending.set(idForCall, message => {
        pending.delete(idForCall);
        clearTimeout(timeout);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id: idForCall, method, params }));
    });
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1380, height: 930, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port });
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    const status = await cdp('Runtime.evaluate', { expression: 'typeof window.review !== "undefined"', returnByValue: true });
    ready = status.result.value;
    if (!ready) await wait(100);
  }
  assert(ready, 'Three.js review failed to initialize.');
  const frame = await cdp('Runtime.evaluate', { expression: 'window.review', awaitPromise: true, returnByValue: true });
  assert(!frame.exceptionDetails, frame.result.description ?? 'Three.js review failed.');
  assert.equal(frame.result.value.length, slugs.length);
  await cdp('Runtime.evaluate', { expression: 'new Promise(requestAnimationFrame)', awaitPromise: true });
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const name = colonnade ? 'threejs-colonnade' : 'threejs-detail';
  await fs.writeFile(path.join(review, name + '-preview.png'), Buffer.from(screenshot.data, 'base64'));
  await fs.writeFile(path.join(review, colonnade ? 'threejs-colonnade-qa.json' : 'threejs-qa.json'), JSON.stringify(frame.result.value, null, 2));
  console.log(JSON.stringify(frame.result.value, null, 2));
} finally {
  socket?.close();
  server.close();
  if (browser.exitCode === null) {
    browser.kill();
    await once(browser, 'exit').catch(() => {});
  }
  const disposable = await fs.realpath(profile);
  assert.equal(path.dirname(disposable), temp);
  assert(path.basename(disposable).startsWith('papertrails-detail-review-'));
  await fs.rm(disposable, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}
