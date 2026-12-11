const channel = 'papertrails-cabin';

export function createCabinFrame({ container, url, initialize, onReady, onError, onMessage }) {
  const frame = document.createElement('iframe');
  const sessionId = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  url.searchParams.set('session', sessionId);
  frame.src = url.href;
  frame.title = '圣诞暖光小屋';
  frame.allow = 'autoplay';
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  let closing = false;
  let initialized = false;
  let presented = false;
  let timeout;
  const send = (type, fields = {}) => frame.contentWindow?.postMessage(
    { channel, sessionId, type, ...fields }, url.origin,
  );

  function remove() {
    clearTimeout(timeout);
    window.removeEventListener('message', receive);
    frame.remove();
  }

  function close() {
    if (closing) return;
    closing = true;
    document.removeEventListener('visibilitychange', watchStartup);
    clearTimeout(timeout);
    resolveReady(false);
    frame.hidden = true;
    if (!initialized) {
      remove();
      return;
    }
    send('shutdown');
    timeout = window.setTimeout(remove, 350);
  }

  function watchStartup() {
    clearTimeout(timeout);
    if (document.hidden || closing || presented) return;
    timeout = window.setTimeout(() => {
      if (!document.hidden) fail('小屋加载超时。');
    }, 45_000);
  }

  function fail(message) {
    if (closing) return;
    close();
    onError(message);
  }

  function receive(event) {
    const data = event.data;
    if (event.origin !== url.origin || event.source !== frame.contentWindow || data?.channel !== channel || data.sessionId !== sessionId) return;
    if (closing) {
      if (data.type === 'closed') remove();
      return;
    }
    if (data.type === 'hello' && !initialized) {
      initialized = true;
      send('init', initialize());
    } else if (data.type === 'ready' && !presented) {
      presented = true;
      document.removeEventListener('visibilitychange', watchStartup);
      clearTimeout(timeout);
      resolveReady(true);
      onReady(frame);
    } else if (data.type === 'error') {
      fail('小屋无法启动。');
      console.warn('Christmas cabin:', data.message);
    } else {
      onMessage(data);
    }
  }

  window.addEventListener('message', receive);
  document.addEventListener('visibilitychange', watchStartup);
  watchStartup();
  frame.addEventListener('error', () => fail('小屋资源无法加载。'));
  container.append(frame);
  return { frame, ready, send, close };
}
