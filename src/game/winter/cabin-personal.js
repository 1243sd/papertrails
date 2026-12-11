const picture = /\.(?:jpe?g|png|webp|gif|bmp)$/i;
const audio = /\.(?:mp3|ogg|wav|m4a|aac|flac|opus|webm)$/i;

function record(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export async function parseCabinPersonal(files) {
  const byPath = new Map();
  for (const file of files) {
    const path = file.webkitRelativePath?.split('/').slice(1).join('/') || file.name;
    if (picture.test(path) || audio.test(path) || path === 'personal.json') byPath.set(path, file);
  }
  const manifest = byPath.get('personal.json');
  if (!manifest || manifest.size > 256 * 1024) throw new Error('请选择包含 personal.json 的定制文件夹。');
  const config = JSON.parse(await manifest.text());
  if (!record(config)) throw new Error('personal.json 必须包含一个对象。');
  byPath.delete('personal.json');
  return { config, files: byPath };
}

export function prepareCabinPersonal(personal, makeUrl) {
  if (!personal) return null;
  const urls = new Map();
  function resolve(src, extension) {
    if (typeof src !== 'string') return '';
    const path = src.replace(/^\.\//, '');
    if (!extension.test(path)) return '';
    const file = personal.files.get(path);
    if (!file) return '';
    if (!urls.has(path)) urls.set(path, makeUrl(file));
    return urls.get(path);
  }
  function convert(config) {
    const value = { ...config };
    if (Array.isArray(value.photos)) {
      value.photos = value.photos.map((item) => record(item) ? { ...item, src: resolve(item.src, picture) } : item);
    }
    if (Array.isArray(value.records)) {
      value.records = value.records.map((item) => record(item) ? { ...item, src: resolve(item.src, audio) } : item);
    }
    if (record(value.musicBox)) value.musicBox = { ...value.musicBox, src: resolve(value.musicBox.src, audio) };
    if (typeof value.shelfPhoto === 'string') value.shelfPhoto = resolve(value.shelfPhoto, picture);
    return value;
  }
  const result = convert(personal.config);
  if (record(result.en)) result.en = convert(result.en);
  return result;
}
