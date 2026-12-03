export function createLoopingSound(audio, url, gain) {
  return createAmbientSound(audio, url, gain);
}

export function createIntermittentSound(audio, url, gain, interval) {
  return createAmbientSound(audio, url, gain, interval);
}

function createAmbientSound(audio, url, gain, interval) {
  let recording, context, clip, preparing, playback;
  let nextStart;

  function preload() {
    return recording ??= fetch(url).then(response => {
      if (!response.ok) throw new Error('Audio request failed (' + response.status + ')');
      return response.arrayBuffer();
    }).catch(error => {
      recording = undefined;
      console.warn('Could not load ambient sound.', url, error);
      return null;
    });
  }

  function stop() {
    nextStart = undefined;
    if (!playback) return;
    const { source, volume } = playback;
    playback = undefined;
    const time = source.context.currentTime;
    volume.gain.setTargetAtTime(0, time, .008);
    source.stop(time + .035);
  }

  function prepare() {
    const current = audio?.context;
    if (!current || audio.muted) return;
    if (context !== current) {
      stop();
      context = current;
      clip = preparing = undefined;
    }
    return preparing ??= preload()
      .then(bytes => bytes && current.decodeAudioData(bytes.slice(0)))
      .then(decoded => { if (current === context) clip = decoded; })
      .catch(error => console.warn('Could not decode ambient sound.', url, error));
  }

  return {
    preload, prepare, stop,
    update() {
      if (!audio || audio.muted || !audio.effectsInput || audio.context?.state !== 'running') return;
      prepare();
      if (interval) {
        nextStart ??= context.currentTime + interval.delay;
        if (context.currentTime < nextStart) return;
      }
      if (!clip || playback) return;
      const source = context.createBufferSource();
      const volume = context.createGain();
      source.buffer = clip;
      source.loop = !interval;
      volume.gain.value = gain;
      source.connect(volume).connect(audio.effectsInput);
      source.onended = () => {
        source.disconnect();
        volume.disconnect();
        if (playback?.source !== source) return;
        playback = undefined;
        if (interval) {
          const gap = interval.minGap + Math.random() * (interval.maxGap - interval.minGap);
          nextStart = source.context.currentTime + gap;
        }
      };
      playback = { source, volume };
      source.start();
    },
  };
}
