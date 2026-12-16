import { createTreasureStorage } from '../treasure-storage.js';
import { parseCabinPersonal } from './cabin-personal.js';

const key = 'papertrails.cabin.properties';
const english = /^en/i.test(navigator.language);
const supportedImage = /\.(jpe?g|png|webp|gif|bmp)$/i;

export function createCabinSettings(panel, { url, quality, onChange }) {
  let values = {};
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && typeof saved === 'object') values = saved;
  } catch {}
  const storage = createTreasureStorage('papertrails-cabin-photos');
  const personalStorage = createTreasureStorage('papertrails-cabin-personal');
  let personal;
  let loaded;
  let photos = [];
  let schema;
  let disposed = false;
  let editing = false;

  function set(name, value) {
    if (values[name] === value) return;
    values[name] = value;
    try { localStorage.setItem(key, JSON.stringify(values)); } catch {}
    onChange(name === 'language');
  }

  function load() {
    return loaded ??= Promise.allSettled([storage.load(), personalStorage.load()]).then(([files, content]) => {
      if (disposed) return;
      if (files.status === 'fulfilled' && Array.isArray(files.value)) photos = files.value;
      if (content.status === 'fulfilled' && content.value?.files instanceof Map) personal = content.value;
    });
  }

  function properties() {
    const result = {};
    for (const [name, value] of Object.entries(values)) {
      if (name !== 'language' && name !== 'photodir') result[name] = { value };
    }
    result.quality ??= { value: quality() };
    return result;
  }

  function inputFor(name, option, labels, message, fromImport = false) {
    const value = values[name] ?? (name === 'quality' ? quality() : option.value);
    if (option.type === 'directory') {
      const group = document.createElement('div');
      for (const directory of [false, true]) {
        const picker = document.createElement('label');
        picker.className = 'cabin-photo-picker';
        picker.textContent = directory ? '选照片文件夹' : '选照片';
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = '.jpg,.jpeg,.png,.webp,.gif,.bmp';
        if (directory) input.setAttribute('webkitdirectory', '');
        input.addEventListener('change', () => {
          if (!input.files?.length) return;
          const files = Array.from(input.files).filter((file) => supportedImage.test(file.name))
            .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })).slice(0, 8);
          if (files.length) void savePhotos(files, message, fromImport);
          else message.textContent = '选中的文件夹没有可用的照片。';
          input.value = '';
        });
        picker.append(input);
        group.append(picker);
      }
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.textContent = '恢复原版照片';
      clear.addEventListener('click', () => void savePhotos([], message));
      group.append(clear);
      return group;
    }
    const input = document.createElement(option.type === 'combo' ? 'select' : 'input');
    if (option.type === 'combo') {
      for (const item of option.options) input.add(new Option(labels[item.label] ?? item.label, item.value));
    } else if (option.type === 'slider') {
      input.type = 'range';
      input.min = option.min;
      input.max = option.max;
      input.setAttribute('aria-valuetext', String(value));
    } else {
      input.type = option.type === 'bool' ? 'checkbox' : option.type === 'color' ? 'color' : 'text';
    }
    if (name === 'schemecolor') {
      const channels = String(value).split(' ').map(Number);
      input.value = channels.length === 3 ? '#' + channels.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('') : value;
    } else if (input.type === 'checkbox') input.checked = Boolean(value);
    else input.value = value;
    input.name = name;
    input.addEventListener('change', () => {
      if (input.type === 'range') input.setAttribute('aria-valuetext', input.value);
      const value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
      set(name, value);
      if (name === 'custom') for (const row of panel.querySelectorAll('[data-custom]')) row.hidden = !value;
    });
    return input;
  }

  async function savePhotos(files, message, enableCustom = false) {
    try {
      await storage.replace(files);
      if (disposed) return;
      photos = files;
      if (enableCustom && files.length) set('custom', true);
      onChange(false);
      message.textContent = files.length ? '已载入 ' + files.length + ' 张照片。' : '已恢复原版照片。';
    } catch {
      message.textContent = '无法保存所选照片，请检查浏览器存储空间。';
    }
  }

  function personalPicker(message, fromImport = false) {
    const row = document.createElement('div');
    row.dataset.custom = '';
    row.hidden = !fromImport && !values.custom;
    const label = document.createElement('span');
    label.textContent = '私人内容';
    const actions = document.createElement('div');
    const picker = document.createElement('label');
    picker.className = 'cabin-photo-picker';
    picker.textContent = '选择含 personal.json 的文件夹';
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('webkitdirectory', '');
    picker.append(input);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = '恢复原版内容';
    async function save(content) {
      await personalStorage.replace(content);
      if (disposed) return;
      personal = content;
      if (fromImport && content) set('custom', true);
      message.textContent = content ? '已保存小屋私人内容。' : '已恢复小屋原版内容。';
      onChange(true);
    }
    input.addEventListener('change', async () => {
      try {
        if (input.files.length) await save(await parseCabinPersonal(input.files));
      } catch (error) {
        message.textContent = error instanceof SyntaxError ? 'personal.json 格式有误。' : error.message;
      } finally {
        input.value = '';
      }
    });
    clear.addEventListener('click', () => void save(null).catch(() => { message.textContent = '无法恢复原版内容。'; }));
    actions.append(picker, clear);
    row.append(label, actions);
    return row;
  }

  function mediaControls() {
    const element = document.createElement('section');
    element.className = 'treasure-import-destination';
    const title = document.createElement('h3');
    title.textContent = '小屋里的相框、绘本和唱片';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    const description = document.createElement('p');
    description.textContent = '相框最多使用 8 张照片。绘本、唱片和其他私人内容可选择含 personal.json 的文件夹。';
    const options = document.createElement('fieldset');
    options.disabled = true;
    options.append(inputFor('photodir', { type: 'directory' }, {}, message, true), personalPicker(message, true));
    element.append(title, description, options, message);
    load().then(() => {
      if (disposed) return;
      options.disabled = false;
      message.textContent = '相框照片 ' + photos.length + ' 张。' + (personal ? '已配置私人内容。' : '小屋使用原版内容。');
    });
    return element;
  }

  async function exportMedia() {
    await load();
    return { photos, personal };
  }

  async function useMedia(snapshot, persist) {
    await load();
    if (persist) {
      await storage.replace(snapshot.photos);
      await personalStorage.replace(snapshot.personal);
    }
    if (disposed) return;
    photos = snapshot.photos;
    personal = snapshot.personal;
    if (photos.length || personal) {
      if (persist) set('custom', true);
      else values.custom = true;
    }
    onChange(true);
  }

  async function show() {
    editing = true;
    const localTitle = english ? 'Cabin settings' : '木屋设置';
    panel.replaceChildren();
    const header = document.createElement('div');
    header.className = 'cabin-panel-heading';
    const title = document.createElement('h2');
    title.textContent = localTitle;
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = english ? 'Back to cabin' : '返回小屋';
    done.dataset.closePanel = '';
    header.append(title, done);
    panel.append(header);
    done.focus();
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    message.textContent = english ? 'Loading settings…' : '正在读取设置…';
    panel.append(message);
    try {
      await load();
      schema ??= await fetch(new URL('project.json', url)).then((response) => {
        if (!response.ok) throw new Error('No cabin project settings');
        return response.json();
      });
      if (!editing || !message.isConnected) return;
      const labels = schema.general.localization[english ? 'en-us' : 'zh-chs'];
      const form = document.createElement('div');
      form.className = 'cabin-settings-form';
      const options = Object.entries(schema.general.properties).sort(([, a], [, b]) => a.order - b.order);
      message.textContent = '';
      for (const [name, option] of options) {
        const control = inputFor(name, option, labels, message);
        const row = document.createElement(option.type === 'directory' ? 'div' : 'label');
        const label = document.createElement('span');
        label.textContent = labels[option.text] ?? (name === 'schemecolor' ? (english ? 'Accent color' : '设置面板主题色') : name);
        row.append(label, control);
        if (option.condition) {
          row.dataset.custom = '';
          row.hidden = !values.custom;
        }
        form.append(row);
      }
      form.append(personalPicker(message));
      panel.insertBefore(form, message);
    } catch {
      message.textContent = english ? 'Cabin settings could not be loaded.' : '无法读取木屋设置。';
    }
  }

  return {
    get(name) { return values[name]; },
    get language() { return values.language === 'auto' || !values.language ? personal?.config.language : values.language; },
    get personal() { return personal; },
    get accent() { return typeof values.schemecolor === 'string' && /^#[\da-f]{6}$/i.test(values.schemecolor) ? values.schemecolor : '#b37a40'; },
    get selectedPhotos() { return photos; },
    set, properties, load, show, mediaControls, exportMedia, useMedia,
    hide() { editing = false; },
    dispose() { disposed = true; storage.dispose(); personalStorage.dispose(); },
  };
}
