import { PACK_LIMITS, winterPhotos } from './treasure-pack.js';
import { memories } from './seasons/autumn/data.js';

const seasons = [
  ['spring', '春日宝箱', '空中城堡', '广场回忆相框 · 植物铭牌'],
  ['summer', '夏日宝箱', '湖畔婚礼', '场景右上角「纪念页」'],
  ['autumn', '秋日宝箱', '秋日长椅', '长椅回忆 · 第六张长椅旁的旧纪念页'],
  ['winter', '冬日宝箱', '圣诞暖光小屋', '书架「冬日回忆」'],
];

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

const picture = image => image ? [{ image }] : [];
const photoType = 'PNG、JPEG 或 WebP';

function destinations(season, item = {}) {
  const keepsake = {
    location: season === 'summer' ? '右上角「纪念页」' : '第六张长椅旁「旧纪念页」',
    format: '1 张照片、标题和正文',
    media: picture(item.image),
    fields: ['image'],
    text: [item.title, item.message],
    editor: 'page',
    values: { title: item.title, body: item.message },
  };
  if (season === 'spring') return [
    { location: '广场上的回忆相框', format: '1 张照片', media: picture(item.image), fields: ['image'] },
    { location: '广场上的植物铭牌', format: '标题和正文，正文最多 2000 字', text: [item.title, item.message],
      editor: 'page', values: { title: item.title, body: item.message } },
  ];
  if (season === 'summer') return [keepsake];
  if (season === 'autumn') return [
    keepsake,
    ...memories.flatMap((memory, index) => {
      const chapter = item.memories?.[memory.id];
      const bench = '第' + (index + 1) + '张长椅「' + memory.title + '」';
      if (memory.id === 'firstChat') return [
        { location: bench + ' · 聊天里的贴纸', format: '1 张图片', media: picture(chapter?.sticker),
          fields: ['memories', memory.id, 'sticker'] },
      ];
      if (memory.kind === 'FILM') return [
        { location: bench + ' · 短片结束后的相册', format: '照片与说明，最多 ' + PACK_LIMITS.maxAutumnPhotos + ' 张',
          media: chapter?.photos, fields: ['memories', memory.id, 'photos'], limit: PACK_LIMITS.maxAutumnPhotos },
      ];
      if (memory.kind === 'LETTER') return [
        { location: bench + ' · 来信', ...letter(chapter, ['memories', memory.id]) },
      ];
      return [];
    }),
  ];
  return [
    { location: '书架「冬日回忆」中的相册', format: '照片与说明，最多 ' + PACK_LIMITS.maxWinterPhotos + ' 张',
      media: winterPhotos(item), fields: ['photos'], limit: PACK_LIMITS.maxWinterPhotos },
    { location: '同一相册里的视频', format: 'MP4 或 WebM，最多 ' + PACK_LIMITS.maxWinterVideos + ' 段',
      media: item.videos, fields: ['videos'], limit: PACK_LIMITS.maxWinterVideos, kind: 'video' },
    { location: '书架「冬日回忆」中的来信', ...letter(item.letter, ['letter']) },
    { location: '冬日宝箱名称', format: '标题', text: [item.title], editor: 'title', values: { title: item.title } },
  ];
}

function letter(value, textFields) {
  const paragraphs = value?.paragraphs ?? [];
  return { format: '称呼、正文和落款', editor: 'letter', textFields,
    values: { salutation: value?.salutation, body: paragraphs.join('\n\n'), signature: value?.signature },
    text: [value?.salutation, ...paragraphs, value?.signature] };
}

export function createTreasureImportGuide({ saveMedia, saveText, getCabinMedia }) {
  const element = node('section', 'treasure-import-guide');
  element.setAttribute('aria-label', '宝箱内容和摆放位置');
  const tabList = node('div', 'treasure-import-tabs');
  tabList.setAttribute('role', 'tablist');
  tabList.setAttribute('aria-label', '选择季节');
  element.append(tabList);
  let selected = 'spring';
  const cards = new Map(seasons.map(([id, title, scene, trail]) => {
    const card = node('section', 'treasure-import-card');
    card.dataset.chest = id;
    card.id = 'treasure-panel-' + id;
    card.setAttribute('role', 'tabpanel');
    const tab = node('button', 'treasure-import-tab', title);
    tab.id = 'treasure-tab-' + id;
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', card.id);
    tab.addEventListener('click', () => select(id));
    tabList.append(tab);
    card.setAttribute('aria-labelledby', tab.id);
    const summary = node('div', 'treasure-import-summary');
    const heading = node('span', 'treasure-import-heading');
    heading.append(node('strong', '', title), node('span', 'treasure-import-trail', scene + ' · ' + trail));
    const state = node('span', 'treasure-import-state');
    const body = node('div', 'treasure-import-destinations');
    summary.append(heading, state);
    card.append(summary, body);
    element.append(card);
    return [id, { state, body, card, tab }];
  }));
  function select(id, focus = false) {
    selected = id;
    for (const [key, { card, tab }] of cards) {
      const active = key === id;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      card.hidden = !active;
      if (active && focus) tab.focus();
    }
  }
  tabList.addEventListener('keydown', event => {
    const keys = [...cards.keys()];
    const index = keys.indexOf(selected);
    const move = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: keys.length - 1 };
    if (!Object.hasOwn(move, event.key)) return;
    event.preventDefault();
    select(keys[(move[event.key] + keys.length) % keys.length], true);
  });
  select(selected);
  const urls = new Set();
  const notices = new Map();
  let busy = false;

  function setBusy(value) {
    busy = value;
    for (const input of element.querySelectorAll('input[type=file], button[type=submit], [data-remove-media]')) input.disabled = busy;
  }

  function picker(slot, action) {
    const control = node('label', 'treasure-slot-upload', action);
    const input = node('input', '');
    input.type = 'file';
    input.disabled = busy;
    input.accept = slot.kind === 'video' ? '.mp4,.webm' : '.png,.jpg,.jpeg,.webp';
    input.setAttribute('aria-label', slot.location + ' · ' + action);
    input.addEventListener('change', () => {
      const file = input.files[0];
      input.value = '';
      if (file) saveMedia(slot, { file });
    });
    control.append(input);
    return control;
  }

  function editForm(label, inputs, submit) {
    const editing = node('details', 'treasure-slot-editor');
    editing.append(node('summary', '', label));
    const form = node('form', 'treasure-slot-form');
    for (const { name, title, value = '', max, multiline } of inputs) {
      const field = node('label', '', title);
      const input = node(multiline ? 'textarea' : 'input', '');
      input.name = name;
      input.value = value;
      input.maxLength = max;
      if (multiline) input.rows = 4;
      field.append(input);
      form.append(field);
    }
    const button = node('button', 'treasure-slot-button', '保存');
    button.type = 'submit';
    button.disabled = busy;
    form.append(button);
    form.addEventListener('submit', event => {
      event.preventDefault();
      submit(Object.fromEntries(new FormData(form)));
    });
    editing.append(form);
    return editing;
  }

  function clear() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
    notices.clear();
    for (const { body } of cards.values()) body.replaceChildren();
  }

  function render(pack, loading) {
    clear();
    for (const [id, { state, body }] of cards) {
      const item = pack?.manifest.treasures[id];
      state.textContent = loading ? '读取中' : item ? '已导入' : '未导入';
      state.dataset.filled = String(!!item);
      const seasonTitle = seasons.find(([season]) => season === id)[1];
      for (const { location, format, media = [], text = [], fields, limit, kind = 'image',
        editor, values, textFields = ['title'] } of destinations(id, item)) {
        const row = node('section', 'treasure-import-destination');
        const slot = { season: id, destination: seasonTitle, location, fields, kind };
        const ready = !!(media.length || text.some(Boolean));
        const header = node('div', 'treasure-import-location');
        header.append(node('h3', '', location), node('span', 'treasure-import-slot', loading ? '读取中' : ready ? '有内容' : '空位'));
        if (fields && media.length < (limit ?? 1)) {
          header.append(picker({ ...slot, index: limit ? media.length : undefined },
            kind === 'video' ? '上传视频' : '上传图片'));
        }
        row.append(header, node('p', 'treasure-import-format', format));
        if (fields || editor) {
          const notice = node('p', 'treasure-slot-status');
          notice.setAttribute('role', 'status');
          if (fields) notices.set(id + '.' + fields.join('.'), notice);
          if (editor) notices.set(id + '.' + textFields.join('.'), notice);
          row.append(notice);
        }
        const excerpt = text.filter(Boolean).join(' · ');
        if (excerpt) row.append(node('p', 'treasure-import-preview', excerpt.length > 150 ? excerpt.slice(0, 150) + '…' : excerpt));
        if (editor) {
          const inputs = editor === 'letter' ? [
            { name: 'salutation', title: '称呼', max: 140 },
            { name: 'body', title: '正文，每段另起一行', max: 72060, multiline: true },
            { name: 'signature', title: '落款', max: 140 },
          ] : [{ name: 'title', title: '标题', max: 140 }];
          if (editor === 'page') inputs.push({ name: 'body', title: '正文', max: 2000, multiline: true });
          for (const input of inputs) input.value = values[input.name];
          row.append(editForm(editor === 'letter' ? '编辑来信' : '编辑文字', inputs,
            changes => saveText({ ...slot, fields: textFields, editor }, changes)));
        }
        if (media.length) {
          const gallery = node('ul', 'treasure-import-media');
          for (const [index, { image, video, caption }] of media.entries()) {
            const tile = node('li', '');
            const label = caption || (video ? '视频 ' : '照片 ') + (index + 1);
            const blob = image ? pack.images[image] : pack.videos?.[video];
            if (blob) {
              const thumb = node(video ? 'video' : 'img', '');
              if (video) {
                thumb.controls = true;
                thumb.preload = 'none';
                thumb.playsInline = true;
                thumb.setAttribute('aria-label', label);
              } else {
                thumb.alt = '';
                thumb.loading = 'lazy';
              }
              thumb.src = URL.createObjectURL(blob);
              urls.add(thumb.src);
              tile.append(thumb);
            }
            tile.append(node('span', '', label));
            tile.append(node('small', 'treasure-import-filename', (image || video).split('/').at(-1)));
            if (fields) {
              const mediaSlot = { ...slot, index: limit ? index : undefined };
              tile.append(picker(mediaSlot, video ? '替换视频' : '替换图片'));
              const remove = node('button', 'treasure-slot-button', '移除');
              remove.type = 'button';
              remove.dataset.removeMedia = '';
              remove.disabled = busy;
              remove.setAttribute('aria-label', '移除 ' + label);
              remove.addEventListener('click', () => {
                if (window.confirm('移除「' + location + '」里的' + (video ? '这段视频' : '这张图片') + '？')) {
                  saveMedia(mediaSlot, { remove: true });
                }
              });
              tile.append(remove);
              if (limit) tile.append(editForm('编辑说明', [{ name: 'caption', title: '说明', value: caption, max: 320 }],
                changes => saveMedia(mediaSlot, changes)));
            }
            gallery.append(tile);
          }
          row.append(gallery);
        }
        body.append(row);
      }
      if (id === 'winter') {
        const cabinMedia = getCabinMedia?.();
        if (cabinMedia) body.append(cabinMedia);
      }
    }
  }

  const note = node('p', 'treasure-import-note', '图片支持 ' + photoType + '。');
  element.append(note);
  function feedback(slot, message, error = false) {
    if (!slot) return;
    const notice = notices.get(slot.season + '.' + slot.fields.join('.'));
    if (notice) {
      notice.textContent = error ? message : slot.removed ? '已移除' : '已保存到这里';
      notice.dataset.error = String(error);
    }
  }
  return { element, render, clear, setBusy, feedback };
}
