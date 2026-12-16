import { readTreasurePack } from './treasure-pack.js';
import { createTreasureStorage } from './treasure-storage.js';
import { createTreasureCompanions } from './treasure-companions.js';
import { createTreasureStage } from './treasure-stage.js';
import { createTreasureImportGuide } from './treasure-import-guide.js';
import { updateTreasureSlot, updateTreasureText } from './treasure-slot.js';
import { contentFilename, exportTreasureContent, readTreasureContent } from './treasure-content.js';

export function createTreasureUI(root, onClose, { onPack, getCabinMedia, exportCabinMedia, useCabinMedia,
  loadProjectContent, storage = createTreasureStorage() } = {}) {
  const prompt = document.createElement('div');
  prompt.className = 'treasure-prompt';
  prompt.setAttribute('role', 'status');
  prompt.hidden = true;
  const dialog = document.createElement('dialog');
  dialog.className = 'treasure-dialog';
  dialog.setAttribute('aria-labelledby', 'treasure-title');
  const title = document.createElement('h2');
  title.id = 'treasure-title';
  const caption = document.createElement('div');
  caption.className = 'treasure-caption';
  const content = document.createElement('div');
  content.className = 'treasure-content';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '关闭';
  button.className = 'treasure-close';
  const companions = createTreasureCompanions();
  const stage = createTreasureStage();
  const header = document.createElement('header');
  header.className = 'treasure-header';
  const heading = document.createElement('div');
  heading.append(caption, title);
  header.append(heading);
  const footer = document.createElement('footer');
  footer.className = 'treasure-footer';
  footer.append(companions.element, button);
  const paper = document.createElement('div');
  paper.className = 'treasure-paper';
  paper.append(stage.element, header, content, footer);
  const scroll = document.createElement('div');
  scroll.className = 'treasure-scroll';
  scroll.append(paper);
  dialog.append(scroll);
  root.append(prompt, dialog);
  const upload = document.createElement('input');
  upload.type = 'file';
  upload.accept = '.zip,.json,application/zip,application/json';
  upload.setAttribute('aria-label', '导入宝箱文件');
  const uploadLabel = document.createElement('label');
  uploadLabel.className = 'treasure-upload';
  uploadLabel.append('导入 JSON 或 ZIP', upload);
  const exportButton = document.createElement('button');
  exportButton.className = 'treasure-close';
  exportButton.type = 'button';
  exportButton.textContent = '导出 JSON';
  const guide = createTreasureImportGuide({
    getCabinMedia,
    saveMedia: (slot, changes) => saveImport(() => updateTreasureSlot(pack, slot, changes),
      () => (changes.remove ? '已移除 ' : '已保存至 ') + slot.destination + ' · ' + slot.location,
      { ...slot, removed: changes.remove }),
    saveText: (slot, values) => saveImport(() => updateTreasureText(pack, slot, values),
      () => '已保存至 ' + slot.destination + ' · ' + slot.location, slot),
  });
  const status = document.createElement('p');
  status.className = 'treasure-import-status';
  status.setAttribute('role', 'status');
  let pack = null;
  let storageError = '';
  let loading = true;
  let importing = false;
  let disposed = false;
  let shown = null;
  let imageUrl = '';

  function clearImage() {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = '';
  }

  function currentStatus() {
    if (loading) return '正在读取本机的宝藏包…';
    return storageError || (pack ? '当前宝藏包：' + pack.manifest.title : '尚未导入宝藏包。');
  }

  function refreshGuide() {
    if (guide.element.isConnected) guide.render(pack, loading);
  }

  function renderTreasure(id, theme) {
    clearImage();
    const item = pack?.manifest.treasures[id];
    title.textContent = item?.title || theme.title;
    content.replaceChildren();
    if (!item) {
      content.textContent = loading ? '正在取出礼物…' : '这份礼物还没放进去。';
      return;
    }
    const blob = pack.images[item.image];
    if (blob) {
      const image = document.createElement('img');
      image.alt = theme.title + '的照片';
      imageUrl = URL.createObjectURL(blob);
      image.src = imageUrl;
      const photo = document.createElement('figure');
      photo.className = 'treasure-photo';
      photo.append(image);
      content.append(photo);
    }
    if (item.message) {
      const text = document.createElement('p');
      text.className = 'treasure-message';
      text.textContent = item.message;
      content.append(text);
    }
  }

  const hydrated = storage.load().then(async (saved) => {
    if (!saved && loadProjectContent) {
      const imported = await loadProjectContent();
      if (disposed) return;
      if (imported?.cabin) await useCabinMedia?.(imported.cabin, false);
      saved = imported?.pack ?? null;
    }
    if (disposed) return;
    loading = false;
    pack = saved;
    onPack?.(pack, pack ? 'ready' : 'empty');
    refreshGuide();
    if (shown) renderTreasure(shown.id, shown.theme);
    else if (!importing) status.textContent = currentStatus();
  }).catch((error) => {
    if (disposed) return;
    loading = false;
    storageError = error.message;
    onPack?.(null, 'error');
    refreshGuide();
    if (shown) renderTreasure(shown.id, shown.theme);
    else if (!importing) status.textContent = currentStatus();
  });

  async function saveImport(load, success, slot) {
    if (importing) return;
    importing = true;
    upload.disabled = true;
    exportButton.disabled = true;
    guide.setBusy(true);
    status.dataset.error = 'false';
    status.textContent = slot ? '正在保存…' : '正在检查宝藏包…';
    try {
      await hydrated;
      if (disposed) return;
      const loaded = await load();
      if (disposed) return;
      await storage.replace(loaded);
      if (disposed) return;
      pack = loaded;
      storageError = '';
      onPack?.(pack, 'ready');
      refreshGuide();
      status.textContent = success();
      guide.feedback(slot, status.textContent);
      if (shown) renderTreasure(shown.id, shown.theme);
    } catch (error) {
      status.dataset.error = 'true';
      status.textContent = error.message || '导入失败，请检查宝藏包。';
      guide.feedback(slot, status.textContent, true);
    } finally {
      importing = false;
      upload.disabled = false;
      exportButton.disabled = false;
      upload.value = '';
      guide.setBusy(false);
    }
  }
  const onImport = () => {
    const file = upload.files[0];
    if (!file) return;
    saveImport(async () => {
      if (!/\.json$/i.test(file.name)) return readTreasurePack(file);
      const imported = await readTreasureContent(file);
      if (!disposed && imported.cabin) await useCabinMedia?.(imported.cabin, true);
      return imported.pack;
    }, () => '已导入：' + pack.manifest.title);
  };
  upload.addEventListener('change', onImport);
  const onExport = async () => {
    if (importing) return;
    status.dataset.error = 'false';
    importing = true;
    exportButton.disabled = upload.disabled = true;
    guide.setBusy(true);
    try {
      const handle = typeof window.showSaveFilePicker === 'function' ? await window.showSaveFilePicker({
        suggestedName: contentFilename, types: [{ description: '四季宝箱 JSON', accept: { 'application/json': ['.json'] } }],
      }) : null;
      await hydrated;
      if (disposed) return;
      const file = await exportTreasureContent(pack, await exportCabinMedia?.());
      if (handle) {
        const writable = await handle.createWritable();
        await writable.write(file);
        await writable.close();
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.download = contentFilename;
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      status.textContent = '已导出 ' + contentFilename;
    } catch (error) {
      if (error.name !== 'AbortError') {
        status.dataset.error = 'true';
        status.textContent = error.message || '无法导出宝箱内容。';
      }
    } finally {
      importing = false;
      exportButton.disabled = upload.disabled = false;
      guide.setBusy(false);
    }
  };
  exportButton.addEventListener('click', onExport);

  const close = () => {
    if (!dialog.open) return;
    dialog.close();
    companions.hide();
    stage.hide();
    shown = null;
    clearImage();
    guide.clear();
    content.replaceChildren();
    onClose();
  };
  const cancel = (event) => {
    event.preventDefault();
    close();
  };
  button.addEventListener('click', close);
  dialog.addEventListener('cancel', cancel);

  return {
    get open() { return dialog.open; },
    prompt(text) {
      prompt.hidden = !text;
      if (prompt.textContent !== text) prompt.textContent = text;
    },
    showTreasure(id, theme) {
      guide.clear();
      shown = { id, theme };
      dialog.dataset.season = id;
      dialog.style.setProperty('--season-color', theme.color);
      caption.textContent = theme.title;
      renderTreasure(id, theme);
      if (!dialog.open) dialog.showModal();
      header.append(companions.element);
      companions.show();
      stage.show(id);
      scroll.scrollTop = 0;
      button.focus({ preventScroll: true });
    },
    showImport() {
      clearImage();
      companions.hide();
      stage.hide();
      shown = null;
      dialog.dataset.season = 'import';
      dialog.style.removeProperty('--season-color');
      title.textContent = '四季宝箱导入';
      caption.textContent = '';
      if (!importing) {
        status.dataset.error = String(!!storageError);
        status.textContent = currentStatus();
      }
      const tools = document.createElement('div');
      tools.className = 'treasure-import-tools';
      const description = document.createElement('p');
      description.textContent = '切换季节管理文字、图片和视频。导出 JSON 可备份全部内容，也可保存到项目的 public/treasure-content.json。';
      tools.append(uploadLabel, exportButton, status, description);
      content.replaceChildren(tools, guide.element);
      refreshGuide();
      if (!dialog.open) dialog.showModal();
      scroll.scrollTop = 0;
      guide.element.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
    },
    close,
    dispose() {
      disposed = true;
      close();
      storage.dispose();
      upload.removeEventListener('change', onImport);
      exportButton.removeEventListener('click', onExport);
      button.removeEventListener('click', close);
      dialog.removeEventListener('cancel', cancel);
      prompt.remove();
      dialog.remove();
    },
  };
}
