const waterBuffers = new WeakMap();

export function createSpringInteractionSound(audio) {
  let release;
  function stop() {
    release?.();
    release = undefined;
  }

  function play(kind) {
    stop();
    const ctx = audio?.context;
    const output = audio?.effectsInput;
    if (!ctx || !output || audio.muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(output);
    if (kind === 'fountain') {
      let buffer = waterBuffers.get(ctx);
      if (!buffer) {
        buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const wave = buffer.getChannelData(0);
        for (let i = 0; i < wave.length; i++) {
          const phase = i / ctx.sampleRate * Math.PI * 2;
          wave[i] = (Math.random() * 2 - 1) * (.62 + .17 * Math.sin(phase * 6) + .11 * Math.sin(phase * 3.5));
        }
        waterBuffers.set(ctx, buffer);
      }
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1050;
      filter.Q.value = .51;
      source.buffer = buffer;
      source.loop = true;
      source.connect(filter).connect(gain);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(.13, t + .38);
      source.start(t);
      release = () => {
        const end = ctx.currentTime;
        gain.gain.cancelAndHoldAtTime(end);
        gain.gain.linearRampToValueAtTime(0, end + .18);
        source.stop(end + .19);
      };
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    } else {
      const source = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const jaw = kind === 'jaw';
      const end = t + (jaw ? .19 : .43);
      source.type = jaw ? 'triangle' : 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = jaw ? 850 : 1250;
      filter.Q.value = 1.3;
      source.connect(filter).connect(gain);
      source.frequency.setValueAtTime(jaw ? 190 : 440, t);
      if (!jaw) source.frequency.exponentialRampToValueAtTime(690, t + .11);
      source.frequency.exponentialRampToValueAtTime(jaw ? 59 : 365, end - .04);
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.exponentialRampToValueAtTime(jaw ? .18 : .053, t + (jaw ? .012 : .12));
      gain.gain.exponentialRampToValueAtTime(.0001, end - .03);
      source.start(t);
      source.stop(end);
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
      release = () => {
        if (ctx.currentTime < end) source.stop(ctx.currentTime);
      };
    }
  }

  return { play, stop };
}
