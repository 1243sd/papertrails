import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCabinPersonal, prepareCabinPersonal } from '../src/game/winter/cabin-personal.js';

test('maps the original personal fields to user-selected files in the same folder', async () => {
  const config = new File([JSON.stringify({
    language: 'zh',
    birthday: { month: 12, day: 25 },
    photos: [{ src: 'photos/mine.jpg', caption: '第一张' }],
    records: [{ src: 'audio/mine.mp3', title: '一首歌' }, { src: 'https://outside.invalid/x.mp3' }],
    musicBox: { src: 'audio/mine.mp3' },
    shelfPhoto: '../outside.jpg',
    en: { photos: [{ caption: 'First photo' }] },
  })], 'personal.json');
  const photo = new File(['jpeg'], 'mine.jpg');
  const song = new File(['mp3'], 'mine.mp3');
  for (const [file, path] of [[config, 'gift/personal.json'], [photo, 'gift/photos/mine.jpg'], [song, 'gift/audio/mine.mp3']]) {
    Object.defineProperty(file, 'webkitRelativePath', { value: path });
  }
  const selected = await parseCabinPersonal([config, photo, song]);
  const urls = [];
  const result = prepareCabinPersonal(selected, (file) => {
    urls.push(file.name);
    return 'blob:' + file.name;
  });
  assert.deepEqual(urls, ['mine.jpg', 'mine.mp3']);
  assert.equal(result.photos[0].src, 'blob:mine.jpg');
  assert.equal(result.records[0].src, 'blob:mine.mp3');
  assert.equal(result.musicBox.src, 'blob:mine.mp3');
  assert.equal(result.shelfPhoto, '');
  assert.equal(result.records[1].src, '');
  assert.equal(result.en.photos[0].caption, 'First photo');
  assert.deepEqual(result.birthday, { month: 12, day: 25 });
});

test('requires a JSON object at the root of the selected folder', async () => {
  await assert.rejects(() => parseCabinPersonal([new File(['{}'], 'personal.js')]), /personal.json/);
  await assert.rejects(() => parseCabinPersonal([new File(['[]'], 'personal.json')]), /personal.json/);
});
