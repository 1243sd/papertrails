import { createCabinFrame } from './cabin-frame.js';
import { createCabinMemories } from './memories.js';
import { createCabinSettings } from './cabin-settings.js';
import { prepareCabinPersonal } from './cabin-personal.js';
import './cabin.css';

export function createWinter({ renderer, controls, quality, progress, music, audio }) {
  const url = new URL(import.meta.env.BASE_URL + 'winter-cabin/index.html', document.baseURI);
  const dialog = document.createElement('dialog');
  dialog.className = 'winter-cabin';
  dialog.setAttribute('aria-label', '冬日宝箱');
  dialog.innerHTML = `
    <div class="cabin-load">
      <p role="status"></p>
      <button data-retry hidden type="button">重试</button>
      <button data-exit type="button">返回地图</button>
    </div>
    <nav class="cabin-navigation" aria-label="小屋操作" hidden>
      <button data-memories type="button">冬日回忆</button>
      <button data-settings type="button" title="F2">设置</button>
      <button data-objects type="button" title="F3">场景道具</button>
      <button data-exit type="button" title="Esc">返回地图</button>
    </nav>
    <section class="cabin-panel" data-memory-panel hidden></section>
    <section class="cabin-panel" data-settings-panel hidden></section>`;
  document.body.append(dialog);
  const $ = (selector) => dialog.querySelector(selector);
  const load = $('.cabin-load');
  const loadText = $('.cabin-load p');
  const nav = $('.cabin-navigation');
  const retry = $('[data-retry]');
  const memoryPanel = $('[data-memory-panel]');
  const settingsPanel = $('[data-settings-panel]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const requestedQuality = new URLSearchParams(location.search).get('quality');
  let cabinQuality = ['low', 'med', 'high'].includes(requestedQuality) ? quality : 'auto';
  const memories = createCabinMemories(memoryPanel, { progress, audio, videoPlaying: (value) => bridge?.send('video', { value }) });
  const settings = createCabinSettings(settingsPanel, {
    url,
    quality: () => ({ low: 'low', med: 'medium', high: 'high' })[cabinQuality] ?? 'auto',
    onChange: (reload) => {
      dialog.style.setProperty('--cabin-accent', settings.accent);
      if (reload && dialog.open) {
        closePanel();
        mount();
      } else syncSettings();
    },
  });

  let bridge;
  let ready;
  let returnFocus;
  let resumePiano;
  let muted;
  let packTitle;
  let heading;
  let selectedPhotos;
  let photoUrls = [];
  let photosReady = null;
  let panel = null;
  let cancelStartup;
  let personalUrls = [];

  function releasePhotos() {
    for (const { src } of photoUrls) URL.revokeObjectURL(src);
    selectedPhotos = null;
    photoUrls = [];
  }

  function releasePersonal() {
    for (const src of personalUrls) URL.revokeObjectURL(src);
    personalUrls = [];
  }

  function settingsData() {
    if (selectedPhotos !== settings.selectedPhotos) {
      releasePhotos();
      selectedPhotos = settings.selectedPhotos;
      photoUrls = selectedPhotos.map((file) => ({ name: file.name, src: URL.createObjectURL(file) }));
    }
    return { properties: settings.properties(), photos: photoUrls };
  }

  function syncSettings() {
    if (bridge) bridge.send('settings', settingsData());
  }

  function showPanel(next) {
    if (!nav.hidden && bridge) {
      closePanel(false);
      panel = next;
      bridge.frame.inert = true;
      nav.hidden = true;
      if (next === 'memories') {
        memoryPanel.hidden = false;
        memories.open();
        memoryPanel.querySelector('button').focus();
      } else {
        settingsPanel.hidden = false;
        void settings.show();
      }
    }
  }

  function closePanel(focus = true) {
    if (!panel) return false;
    memories.close();
    settings.hide();
    memoryPanel.hidden = settingsPanel.hidden = true;
    panel = null;
    if (bridge) {
      nav.hidden = false;
      bridge.frame.inert = false;
      if (focus) bridge.frame.focus();
    }
    return true;
  }

  function relatedTitle() {
    dialog.setAttribute('aria-label', packTitle || heading || '冬日宝箱');
  }

  function mount() {
    cancelStartup?.();
    bridge?.close();
    bridge = null;
    releasePersonal();
    load.hidden = false;
    retry.hidden = true;
    nav.hidden = true;
    loadText.textContent = '正在打开圣诞暖光小屋…';
    let resolve;
    ready = new Promise((finish) => { resolve = finish; });
    const abort = () => resolve(false);
    cancelStartup = abort;
    photosReady = settings.load().then(() => {
      if (cancelStartup !== abort || !dialog.open) return;
      startFrame(resolve);
    });
  }

  function startFrame(resolve) {
    const entry = new URL(url);
    if (settings.language === 'zh' || settings.language === 'en') entry.searchParams.set('lang', settings.language);
    // Only forward the game's existing browser test mode and its deterministic date override.
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('cabinDebug')) {
      entry.searchParams.set('probe', '');
      const date = new URLSearchParams(location.search).get('cabinDate');
      if (date) entry.searchParams.set('date', date);
    }
    muted = !!audio?.muted;
    bridge = createCabinFrame({
      container: dialog, url: entry,
      initialize: () => ({ ...settingsData(), muted, paused: document.hidden, reducedMotion: reduced.matches, version: 1,
        personal: prepareCabinPersonal(settings.personal, (file) => {
          const src = URL.createObjectURL(file);
          personalUrls.push(src);
          return src;
        }),
      }),
      onReady(frame) {
        load.hidden = true;
        nav.hidden = false;
        frame.focus();
      },
      onError(message) {
        closePanel(false);
        load.hidden = false;
        loadText.textContent = message;
        retry.hidden = false;
        nav.hidden = true;
        retry.focus();
      },
      onMessage(message) {
        if (message.type === 'exit') close();
        if (message.type === 'openMemories') showPanel('memories');
        if (message.type === 'openSettings') showPanel('settings');
        if (message.type === 'settingsChanged' && ['treemode', 'firelevel'].includes(message.key)) {
          settings.set(message.key, message.value);
        }
      },
    });
    void bridge.ready.then(resolve);
  }

  function open({ title = '冬日宝箱' } = {}) {
    if (dialog.open) return;
    heading = title;
    returnFocus = document.activeElement;
    controls?.clearInput();
    relatedTitle();
    dialog.style.setProperty('--cabin-accent', settings.accent);
    resumePiano = music?.suspendMap?.();
    dialog.showModal();
    mount();
  }

  function close() {
    if (!dialog.open) return;
    closePanel(false);
    cancelStartup?.();
    cancelStartup = null;
    bridge?.close();
    bridge = null;
    releasePhotos();
    releasePersonal();
    ready = null;
    photosReady = null;
    dialog.close();
    resumePiano?.();
    resumePiano = null;
    controls?.clearInput();
    const target = returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : renderer.domElement;
    target?.focus({ preventScroll: true });
    returnFocus = null;
  }

  function escape() {
    if (panel === 'memories' && memories.escape()) return;
    if (closePanel()) return;
    if (load.hidden) bridge?.send('escape');
    else close();
  }

  function visibility() {
    bridge?.send('pause', { value: document.hidden });
  }

  document.addEventListener('visibilitychange', visibility);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); escape(); });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-exit]')) close();
    if (event.target.closest('[data-close-panel]')) closePanel();
    if (event.target.closest('[data-memories]')) showPanel('memories');
    if (event.target.closest('[data-settings]')) showPanel('settings');
    if (event.target.closest('[data-objects]')) bridge?.send('objects');
    if (event.target.closest('[data-retry]')) mount();
  });

  return {
    get active() { return dialog.open; },
    get ready() { return ready; },
    get photosReady() { return photosReady; },
    open, close, escape,
    setPack(pack, status = pack ? 'ready' : 'empty') {
      packTitle = pack?.manifest?.treasures?.winter?.title;
      relatedTitle();
      memories.setPack(pack, status);
    },
    setQuality(value) { cabinQuality = value; syncSettings(); },
    update() {
      const next = !!audio?.muted;
      if (muted === next) return;
      muted = next;
      memories.setMuted(muted);
      bridge?.send('mute', { value: muted });
    },
    render() { return dialog.open; },
    dispose() {
      close();
      settings.dispose();
      document.removeEventListener('visibilitychange', visibility);
      dialog.remove();
    },
  };
}
