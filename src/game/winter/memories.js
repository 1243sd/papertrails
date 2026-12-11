import { winterPhotos } from '../treasure-pack.js';

export function createCabinMemories(panel, { progress, audio, videoPlaying }) {
  panel.innerHTML = `
    <div class="cabin-panel-heading">
      <h2>冬日回忆</h2>
      <button type="button" data-close-panel>返回小屋</button>
    </div>
    <nav class="cabin-memory-tabs" aria-label="冬日回忆">
      <button type="button" data-photo-tab>相册</button>
      <button type="button" data-letter-tab>来信</button>
    </nav>
    <div data-album>
      <div data-media></div>
      <p aria-live="polite" data-caption></p>
      <div class="cabin-memory-tabs">
        <button type="button" data-prev>上一项</button>
        <button type="button" data-next>下一项</button>
      </div>
    </div>
    <div data-letter hidden tabindex="0" aria-label="信件正文"></div>`;
  const $ = (selector) => panel.querySelector(selector);
  const album = $('[data-album]');
  const paper = $('[data-letter]');
  const media = $('[data-media]');
  const caption = $('[data-caption]');
  const previous = $('[data-prev]');
  const next = $('[data-next]');
  const photoTab = $('[data-photo-tab]');
  const letterTab = $('[data-letter-tab]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pack;
  let status = 'empty';
  let index = 0;
  let url = '';
  let video;
  let letterOpened = false;
  let pane = 'album';

  function release() {
    panel.classList.remove('cabin-photo-expanded');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video = undefined;
      videoPlaying(false);
    }
    if (url) URL.revokeObjectURL(url);
    url = '';
    media.replaceChildren();
  }

  function renderAlbum() {
    release();
    const winter = pack?.manifest?.treasures?.winter;
    const items = status === 'ready' ? [...winterPhotos(winter), ...(winter?.videos ?? [])] : [];
    const item = items[index];
    previous.hidden = next.hidden = items.length < 2;
    previous.disabled = index <= 0;
    next.disabled = index >= items.length - 1;
    if (!item) {
      caption.textContent = status === 'loading' ? '回忆正在加载…' : status === 'error' ? '无法读取本地宝藏包。'
        : '相册还空着。回到地图后按 I 导入宝藏包。';
      return;
    }
    const prefix = items.length > 1 ? (index + 1) + ' / ' + items.length + '　' : '';
    caption.textContent = prefix + (item.video ? '视频 · ' : '') + (item.caption || '冬日纪念照');
    const blob = item.video ? pack.videos?.[item.video] : pack.images?.[item.image];
    if (!(blob instanceof Blob)) {
      caption.textContent = '这项回忆无法加载。';
      return;
    }
    if (item.video) {
      const play = document.createElement('button');
      play.type = 'button';
      play.dataset.playVideo = '';
      play.textContent = '播放视频';
      play.addEventListener('click', () => openVideo(blob));
      media.append(play);
      return;
    }
    url = URL.createObjectURL(blob);
    const image = document.createElement('img');
    image.alt = item.caption || '冬日纪念照';
    image.src = url;
    image.addEventListener('error', () => {
      if (image.isConnected) caption.textContent = '这项回忆无法加载。';
    });
    const zoom = document.createElement('button');
    zoom.type = 'button';
    zoom.className = 'cabin-photo-zoom';
    zoom.setAttribute('aria-label', '放大照片');
    zoom.setAttribute('aria-pressed', 'false');
    zoom.addEventListener('click', () => {
      const expanded = panel.classList.toggle('cabin-photo-expanded');
      zoom.setAttribute('aria-label', expanded ? '收起照片' : '放大照片');
      zoom.setAttribute('aria-pressed', String(expanded));
    });
    zoom.append(image);
    media.append(zoom);
  }

  function openVideo(blob) {
    release();
    url = URL.createObjectURL(blob);
    const player = document.createElement('video');
    player.controls = true;
    player.playsInline = true;
    player.muted = !!audio?.muted;
    player.addEventListener('play', () => { if (video === player) videoPlaying(true); });
    for (const event of ['pause', 'ended', 'error']) {
      player.addEventListener(event, () => { if (video === player) videoPlaying(false); });
    }
    player.addEventListener('error', () => {
      if (video === player) caption.textContent = '无法播放这段视频，请检查浏览器支持的编码。';
    });
    video = player;
    player.src = url;
    const stop = document.createElement('button');
    stop.type = 'button';
    stop.textContent = '关闭视频';
    stop.addEventListener('click', escape);
    media.append(stop, player);
    stop.focus();
    void player.play().catch(() => {});
  }

  function escape() {
    if (video) {
      renderAlbum();
      media.querySelector('[data-play-video]')?.focus();
      return true;
    }
    if (!panel.classList.contains('cabin-photo-expanded')) return false;
    media.querySelector('.cabin-photo-zoom')?.click();
    return true;
  }

  function renderLetter() {
    const letter = pack?.manifest?.treasures?.winter?.letter;
    const lines = letter && Array.isArray(letter.paragraphs) && letter.paragraphs.length
      ? [letter.salutation, ...letter.paragraphs, letter.signature] : [];
    paper.replaceChildren();
    paper.dataset.animateLetter = 'false';
    paper.scrollTop = 0;
    if (status !== 'ready' || !lines.length || lines.some((line) => typeof line !== 'string' || !line.trim())) {
      paper.textContent = status === 'loading' ? '正在取出信件…' : status === 'error' ? '无法读取本地宝藏包。'
        : '这封信还未放进相册。';
      return;
    }
    const article = document.createElement('article');
    article.className = 'winter-letter';
    lines.forEach((text, i) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = text;
      if (i === lines.length - 1) paragraph.className = 'winter-signature';
      article.append(paragraph);
    });
    paper.append(article);
    const firstRead = !letterOpened && progress?.revealWinterLetter();
    letterOpened = true;
    if (!firstRead || reduced.matches) return;
    paper.dataset.animateLetter = 'true';
    const envelope = document.createElement('div');
    envelope.className = 'winter-envelope';
    envelope.setAttribute('aria-hidden', 'true');
    envelope.append(document.createElement('i'), document.createElement('b'));
    paper.prepend(envelope);
    const animations = [];
    let delay = 650;
    for (const p of article.children) {
      const count = Math.max(1, Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)));
      const animation = p.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], {
        delay, duration: 180 * count, easing: 'steps(' + count + ', end)', fill: 'backwards',
      });
      animations.push(animation);
      delay += 180 * count + 90;
    }
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.textContent = '显示全文';
    const reveal = () => { for (const animation of animations) animation.finish(); skip.remove(); envelope.remove(); };
    skip.addEventListener('click', reveal, { once: true });
    paper.prepend(skip);
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => { skip.remove(); envelope.remove(); });
  }

  function show(value) {
    pane = value;
    const isLetter = pane === 'letter';
    album.hidden = isLetter;
    paper.hidden = !isLetter;
    photoTab.setAttribute('aria-pressed', String(!isLetter));
    letterTab.setAttribute('aria-pressed', String(isLetter));
    if (isLetter) {
      release();
      renderLetter();
      paper.focus({ preventScroll: true });
    } else renderAlbum();
  }

  photoTab.addEventListener('click', () => show('album'));
  letterTab.addEventListener('click', () => show('letter'));
  previous.addEventListener('click', () => { index--; renderAlbum(); });
  next.addEventListener('click', () => { index++; renderAlbum(); });

  return {
    escape,
    open() { letterOpened = false; show('album'); },
    close() { release(); paper.replaceChildren(); },
    setPack(value, state) {
      pack = value;
      status = state;
      index = 0;
      letterOpened = false;
      if (!panel.hidden) show(pane);
    },
    setMuted(muted) { if (video) video.muted = muted; },
  };
}
