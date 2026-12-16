import { readTreasureMedia, validateTreasureManifest, winterPhotos } from './treasure-pack.js';
import { parseCabinPersonal } from './winter/cabin-personal.js';

export const contentFilename = 'treasure-content.json';
const contentFormat = 'papertrails-content';

function encode(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('无法读取媒体文件。'));
    reader.readAsDataURL(blob);
  });
}

function decode(value, name) {
  const parts = typeof value === 'string' && value.match(/^data:([\w.+/-]+);base64,([A-Za-z0-9+/=]*)$/);
  if (!parts) throw new Error('JSON 缺少有效的媒体数据：' + name);
  let bytes;
  try { bytes = Uint8Array.from(atob(parts[2]), char => char.charCodeAt(0)); }
  catch { throw new Error('媒体数据损坏：' + name); }
  return new File([bytes], name, { type: parts[1] });
}

function mediaPaths(treasures) {
  const { spring, summer, autumn, winter } = treasures;
  const images = new Set([spring?.image, summer?.image, autumn?.image,
    autumn?.memories?.firstChat?.sticker, ...winterPhotos(winter).map(photo => photo.image)].filter(Boolean));
  for (const key of ['firstMeeting', 'newYear', 'livingTogether']) {
    for (const photo of autumn?.memories?.[key]?.photos ?? []) images.add(photo.image);
  }
  return { images, videos: new Set(winter?.videos?.map(video => video.video)) };
}

export async function exportTreasureContent(pack, cabin) {
  const treasures = structuredClone(pack?.manifest.treasures ?? {});
  if (treasures.winter?.photo) {
    treasures.winter.photos = winterPhotos(treasures.winter);
    delete treasures.winter.photo;
  }
  const manifest = { format: 'papertrails-treasure-pack', version: 3,
    title: pack?.manifest.title ?? '我的四季宝箱', treasures };
  const result = { format: contentFormat, version: 1, manifest, images: {}, videos: {} };
  for (const [key, paths] of Object.entries(mediaPaths(treasures))) {
    for (const path of paths) result[key][path] = await encode(pack[key][path]);
  }
  if (cabin) {
    result.cabin = { photos: [], personal: null };
    for (const photo of cabin.photos) result.cabin.photos.push({ name: photo.name, data: await encode(photo) });
    if (cabin.personal) {
      const files = [];
      for (const [name, file] of cabin.personal.files) files.push({ name, data: await encode(file) });
      result.cabin.personal = { config: cabin.personal.config, files };
    }
  }
  return new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
}

function restoreCabinFile(entry, folder = false) {
  const name = entry?.name;
  if (typeof name !== 'string' || name.includes('\\') || name.includes('\0') ||
      name.split('/').some(part => !part || part === '.' || part === '..') || (!folder && name.includes('/'))) {
    throw new Error('小屋文件路径不正确。');
  }
  const file = decode(entry.data, name.split('/').at(-1));
  if (folder) Object.defineProperty(file, 'webkitRelativePath', { value: 'cabin/' + name });
  return file;
}

export async function readTreasureContent(file) {
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { throw new Error('请选择有效的宝箱 JSON 文件。'); }
  if (data?.format !== contentFormat || data.version !== 1) throw new Error('请选择从四季宝箱导出的 JSON 文件。');
  const manifest = validateTreasureManifest(data.manifest, true);
  const pack = { manifest, images: {}, videos: {} };
  for (const [key, paths] of Object.entries(mediaPaths(manifest.treasures))) {
    for (const path of paths) {
      const file = decode(data[key]?.[path], path.split('/').at(-1));
      pack[key][path] = await readTreasureMedia(file, key === 'videos' ? 'video' : 'image');
    }
  }
  let cabin;
  if (data.cabin) {
    if (!Array.isArray(data.cabin.photos) || data.cabin.photos.length > 8) throw new Error('小屋相框最多支持 8 张照片。');
    const photos = data.cabin.photos.map(entry => restoreCabinFile(entry));
    let personal = null;
    if (data.cabin.personal !== null) {
      const source = data.cabin.personal;
      if (!source?.config || !Array.isArray(source.files)) throw new Error('小屋私人内容配置不正确。');
      const config = new File([JSON.stringify(source.config)], 'personal.json');
      personal = await parseCabinPersonal([...source.files.map(entry => restoreCabinFile(entry, true)), config]);
    }
    cabin = { photos, personal };
  }
  return { pack, cabin };
}

export async function loadProjectTreasureContent() {
  const response = await fetch(import.meta.env.BASE_URL + contentFilename);
  if (response.status === 404 || response.headers.get('content-type')?.includes('text/html')) return null;
  if (!response.ok) throw new Error('无法读取项目里的 ' + contentFilename + '。');
  return readTreasureContent(await response.blob());
}
