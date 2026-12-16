import { readTreasureMedia, winterPhotos } from './treasure-pack.js';

function copyPack(pack) {
  return pack ? structuredClone(pack) : {
    manifest: { title: '我的四季宝箱', treasures: {} },
    images: {},
    videos: {},
  };
}

function target(next, slot) {
  const item = next.manifest.treasures[slot.season] ??= { title: slot.destination };
  return { item, holder: slot.fields.slice(0, -1).reduce((parent, part) => parent[part] ??= {}, item),
    key: slot.fields.at(-1) };
}

export function updateTreasureText(pack, slot, values) {
  const next = copyPack(pack);
  const { item, holder, key } = target(next, slot);
  if (slot.editor === 'letter') {
    const paragraphs = values.body.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!paragraphs.length || paragraphs.length > 30 || paragraphs.some(p => p.length > 2400)) {
      throw new Error('来信需要 1 至 30 段正文，每段最多 2400 字。每行视为一段。');
    }
    holder[key] = { paragraphs, salutation: values.salutation.trim(), signature: values.signature.trim() };
  } else {
    item.title = values.title.trim() || slot.destination;
    if (slot.editor === 'page') item.message = values.body.trim();
  }
  return next;
}

export async function updateTreasureSlot(pack, slot, { file, caption, remove } = {}) {
  const next = copyPack(pack);
  const { season, destination, fields, index, kind } = slot;
  const { item, holder, key } = target(next, slot);
  const media = kind === 'video' ? next.videos ??= {} : next.images;
  const folder = kind === 'video' ? 'videos' : 'images';
  const path = file && folder + '/' + crypto.randomUUID() + '/' + file.name;
  if (file) media[path] = await readTreasureMedia(file, kind);
  let previous;
  if (index === undefined) {
    previous = holder[key];
    if (remove) delete holder[key];
    else holder[key] = path;
  } else {
    const entries = key === 'photos' && season === 'winter' ? winterPhotos(item) : holder[key] ?? [];
    previous = entries[index]?.[kind];
    if (remove) entries.splice(index, 1);
    else entries[index] = { [kind]: path || previous, caption: caption?.trim() ?? entries[index]?.caption ?? '' };
    holder[key] = entries;
    if (key === 'photos' && season === 'winter') delete item.photo;
  }
  if ((remove || file) && previous && !JSON.stringify(next.manifest.treasures).includes(JSON.stringify(previous))) delete media[previous];
  if (remove && item.title === destination && !item.message && !item.image && !item.letter &&
      !item.photos?.length && !item.videos?.length && !Object.values(item.memories ?? {}).some(chapter =>
        chapter.sticker || chapter.photos?.length || chapter.paragraphs?.length)) {
    delete next.manifest.treasures[season];
  }
  return next;
}
