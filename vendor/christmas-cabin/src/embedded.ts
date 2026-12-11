import type { App } from './app/App';
import { resetDaylight } from './app/daylight';
import { applyUserProperties } from './app/wallpaperBridge';
import { settings } from './app/settings';
import { audio } from './audio/AudioEngine';
import { AURORA_PALETTES } from './config/aurora';
import { setEmbeddedPersonal } from './config/personal';

const channel = 'papertrails-cabin';

function applyAuroraPalette(value: unknown): void {
  if (typeof value === 'number' && AURORA_PALETTES[value]) settings.set('auroraPalette', value);
}

export function startEmbedded(createApp: (openMemories: () => void) => App): void {
  const sessionId = new URLSearchParams(location.search).get('session');
  if (!sessionId || window.parent === window) return;

  let app: App | undefined;
  let closed = false;
  let started = false;
  let objects: HTMLDialogElement | undefined;
  let refreshObjects: (() => void) | undefined;
  let hostPaused = false;
  let hostMuted = false;
  let applyingHostSettings = false;
  const send = (type: string, fields = {}) => parent.postMessage({ channel, sessionId, type, ...fields }, location.origin);
  const receive = async (event: MessageEvent) => {
    const data = event.data;
    if (event.origin !== location.origin || event.source !== parent || data?.channel !== channel || data.sessionId !== sessionId || closed) return;
    switch (data.type) {
      case 'init':
        if (started) return;
        started = true;
        hostPaused = !!data.paused;
        hostMuted = !!data.muted;
        if (data.version !== 1) { send('error', { message: 'Incompatible cabin bridge version' }); return; }
        applyUserProperties(data.properties);
        applyAuroraPalette(data.properties?.aurorapalette?.value);
        resetDaylight();
        setEmbeddedPersonal(data.personal);
        if (Array.isArray(data.photos)) settings.set('photoFiles', data.photos);
        try {
          app = createApp(() => send('openMemories'));
          app.setHostPaused(hostPaused);
          audio.setHostMuted(hostMuted);
          settings.watch('treeMode', (value) => {
            if (!applyingHostSettings) send('settingsChanged', { key: 'treemode', value });
          });
          settings.watch('auroraPalette', (value) => {
            if (!applyingHostSettings) send('settingsChanged', { key: 'aurorapalette', value });
          });
          settings.watch('fireLevel', (value) => {
            if (!applyingHostSettings) send('settingsChanged', { key: 'firelevel', value: Math.round(value * 100) });
          });
          await app.start(() => send('ready'));
        } catch (error) {
          send('error', { message: error instanceof Error ? error.message : String(error) });
        }
        break;
      case 'settings':
        applyingHostSettings = true;
        try {
          applyUserProperties(data.properties);
          applyAuroraPalette(data.properties?.aurorapalette?.value);
          if (Array.isArray(data.photos)) settings.set('photoFiles', data.photos);
        } finally {
          applyingHostSettings = false;
        }
        break;
      case 'pause':
        hostPaused = !!data.value;
        app?.setHostPaused(hostPaused);
        break;
      case 'mute':
        hostMuted = !!data.value;
        if (app) audio.setHostMuted(hostMuted);
        break;
      case 'video':
        if (app) audio.setVideoPlaying(!!data.value);
        break;
      case 'objects':
        showObjects();
        break;
      case 'escape':
        back();
        break;
      case 'shutdown':
        closed = true;
        window.removeEventListener('message', receive);
        app?.close();
        send('closed');
        break;
    }
  };
  function showObjects() {
    if (!app || closed) return;
    if (!objects) {
      objects = document.createElement('dialog');
      objects.className = 'cabin-object-menu';
      refreshObjects = app.attachObjectMenu(objects);
      document.body.append(objects);
    }
    if (!objects.open) {
      refreshObjects?.();
      objects.showModal();
    }
  }

  function back() {
    if (objects?.open) objects.close();
    else if (!app?.back()) send('exit');
  }
  window.addEventListener('message', receive);
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      back();
    }
    if (event.key === 'F3') {
      event.preventDefault();
      showObjects();
    }
    if (event.key === 'F2') {
      event.preventDefault();
      send('openSettings');
    }
  });
  const canvas = document.querySelector('canvas');
  canvas?.addEventListener('webglcontextlost', () => {
    if (!closed) send('error', { message: 'WebGL context lost' });
  });
  send('hello');
}
