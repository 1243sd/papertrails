import { createLoopingSound } from '../../../audio/loop.js';
import recordingUrl from '../../../audio/fireworks-pop-3105.wav?url';

export function createFireworkSound(audio) {
  const sound = createLoopingSound(audio, recordingUrl, .55);
  if (audio && !audio.muted) sound.preload();
  return sound;
}

