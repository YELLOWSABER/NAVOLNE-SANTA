// These tiny synthesized chimes colour the reveal and cover a missing sample.
function makeBell(context, fundamental) {
  const rate = Math.min(context.sampleRate, 32000);
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.46), rate);
  const samples = buffer.getChannelData(0);
  const resonances = [
    [1, 0.37, 0.089],
    [1.32, 0.25, 0.069],
    [1.86, 0.15, 0.052],
    [2.67, 0.10, 0.038],
    [3.73, 0.07, 0.027],
  ];
  for (const [ratio, level, decay] of resonances) {
    const step = 2 * Math.PI * fundamental * ratio / rate;
    const falloff = Math.exp(-1 / (rate * decay));
    let amplitude = level;
    let phase = Math.random() * Math.PI;
    for (let i = 0; i < samples.length; i++) {
      samples[i] += Math.sin(phase) * amplitude;
      amplitude *= falloff;
      phase += step;
    }
  }
  let strike = 0.19;
  const damping = Math.exp(-1 / (rate * 0.007));
  for (let i = 0; i < samples.length; i++) {
    const attack = Math.min(1, i / (rate * 0.002));
    const release = Math.min(1, (samples.length - i - 1) / (rate * 0.012));
    samples[i] = (samples[i] + strike * (2 * Math.random() - 1)) * attack * release;
    strike *= damping;
  }
  return buffer;
}

function makeAir(context) {
  const rate = Math.min(context.sampleRate, 32000);
  const buffer = context.createBuffer(1, Math.ceil(rate * 1.15), rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  return buffer;
}

function asset(name) {
  return new URL('../assets/' + name, import.meta.url).href;
}

async function fetchClip(name) {
  try {
    const response = await fetch(asset(name));
    return response.ok ? response.arrayBuffer() : null;
  } catch { return null; }
}

function decodeClip(context, bytes) {
  return bytes.then(data => {
    if (!data) return null;
    return new Promise(resolve => {
      try { context.decodeAudioData(data, resolve, () => resolve(null)); }
      catch { resolve(null); }
    });
  }).catch(() => null);
}

// Find the first voiced syllable, retaining its attack and the room at the end.
function voiceRegion(buffer) {
  if (!buffer) return null;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const step = Math.max(1, Math.round(buffer.sampleRate * 0.01));
  const levels = [];
  let peak = 0, loudest = 0;
  for (let i = 0; i < buffer.length; i += step) {
    let squares = 0;
    const end = Math.min(buffer.length, i + step);
    for (const data of channels) {
      for (let j = i; j < end; j++) {
        peak = Math.max(peak, Math.abs(data[j]));
        squares += data[j] * data[j];
      }
    }
    const rms = Math.sqrt(squares / ((end - i) * channels.length));
    levels.push(rms);
    loudest = Math.max(loudest, rms);
  }
  const gate = Math.max(0.0014, loudest * 0.045);
  const first = levels.findIndex((v, i) => v > gate && levels[i + 1] > gate);
  let last = levels.length - 1;
  while (last > 0 && levels[last] <= gate * 0.6) last--;
  const offset = Math.max(0, (first - 1) * step / buffer.sampleRate);
  const end = Math.min(buffer.duration, (last + 1) * step / buffer.sampleRate + 0.10);
  return { buffer, offset, duration: Math.max(0, end - offset), level: Math.min(1.7, 0.79 / (peak || 1)) };
}

function voiceRoom(context, mixer) {
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 83;
  highpass.Q.value = 0.7;
  const presence = context.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2450;
  presence.Q.value = 0.85;
  presence.gain.value = 1.2;
  highpass.connect(presence);
  presence.connect(mixer);
  const reverb = context.createConvolver();
  const rate = context.sampleRate;
  const impulse = context.createBuffer(2, Math.ceil(rate * 0.19), rate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel);
    for (let i = Math.floor(rate * 0.013); i < samples.length; i++) {
      samples[i] = (2 * Math.random() - 1) * Math.exp(-i / (rate * 0.039)) / Math.sqrt(rate * 0.025);
    }
    samples[Math.round(rate * (0.024 + channel * 0.007))] += 0.52;
    samples[Math.round(rate * (0.054 - channel * 0.008))] += 0.26;
  }
  reverb.normalize = false;
  reverb.buffer = impulse;
  const wet = context.createGain();
  wet.gain.value = 0.16;
  presence.connect(reverb);
  reverb.connect(wet);
  wet.connect(mixer);
  return highpass;
}

export function createSound() {
  let context;
  let mixer;
  let output;
  let bells;
  let air;
  let enabled = true;
  let music, musicBus, musicRequested = false, duckTimer;
  let sleigh, laugh, laughReady, voiceInput, fallbackLaugh, laughId = 0, stroke = 0;
  let sleighBytes = fetchClip('sleigh-bells.wav');
  let laughBytes = fetchClip('ho-ho-ho.mp3');
  const voices = new Set();
  const last = { jingle: -10, whoosh: -10, pop: -10, settle: -10, warningLow: -10, warningHigh: -10 };
  const masterLevel = 0.78;
  const musicLevel = 0.235;
  const maxVoices = 24;

  function connectMusic() {
    if (!music || !context || musicBus || !context.createMediaElementSource) return;
    try {
      const source = context.createMediaElementSource(music);
      musicBus = context.createGain();
      musicBus.gain.value = musicLevel;
      source.connect(musicBus);
      musicBus.connect(mixer);
      music.volume = 1;
    } catch { /* HTML audio can play directly when routing is unavailable. */ }
  }

  function startMusic() {
    musicRequested = true;
    if (!enabled || !globalThis.Audio) return Promise.resolve(false);
    try {
      if (!music) {
        music = new globalThis.Audio(asset('jingle-bell-rock.mp3'));
        music.loop = true;
        music.preload = 'auto';
        music.volume = musicLevel * masterLevel;
      }
      connectMusic();
      music.muted = false;
      if (!music.paused) return Promise.resolve(true);
      // The first user gesture retries a page-load play rejected by autoplay.
      return Promise.resolve(music.play()).then(() => !music.paused, () => false);
    } catch { return Promise.resolve(false); }
  }

  function duckMusic(seconds) {
    if (!music) return;
    clearTimeout(duckTimer);
    if (musicBus) {
      const now = context.currentTime;
      const level = musicBus.gain;
      level.cancelScheduledValues(now);
      level.setTargetAtTime(musicLevel * 0.29, now, 0.03);
      level.setTargetAtTime(musicLevel, now + seconds + 0.07, 0.27);
    } else {
      music.volume = musicLevel * masterLevel * 0.29;
      duckTimer = setTimeout(() => { if (!musicBus) music.volume = musicLevel * masterLevel; }, (seconds + 0.16) * 1000);
    }
  }

  function unlock() {
    if (!enabled) return Promise.resolve(false);
    try {
      if (!context) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return musicRequested ? startMusic() : Promise.resolve(false);
        context = new Audio();
        mixer = context.createGain();
        const compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -17;
        compressor.knee.value = 12;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.12;
        output = context.createGain();
        output.gain.value = masterLevel;
        mixer.connect(compressor);
        compressor.connect(output);
        output.connect(context.destination);
        bells = [1390, 1640, 1940].map(f => makeBell(context, f));
        air = makeAir(context);
        voiceInput = voiceRoom(context, mixer);
        decodeClip(context, sleighBytes).then(value => { sleigh = value; });
        laughReady = decodeClip(context, laughBytes).then(value => { laugh = voiceRegion(value); });
        sleighBytes = null;
        laughBytes = null;
      }
      if (musicRequested) startMusic();
      if (context.state === 'running') return Promise.resolve(true);
      // Call resume synchronously within the initiating tap on iOS.
      return Promise.resolve(context.resume()).then(() => context.state === 'running', () => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  function releaseVoices() {
    const now = context.currentTime;
    for (const voice of voices) {
      const gain = voice.gain.gain;
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
      else gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, 0.004);
      try { voice.source.stop(now + 0.018); } catch { /* Already ended. */ }
    }
    voices.clear();
  }

  function setEnabled(value) {
    const next = Boolean(value);
    if (enabled === next) return;
    enabled = next;
    if (!enabled) {
      laughId++;
      fallbackLaugh?.pause();
      if (music) { music.muted = true; music.pause(); }
      clearTimeout(duckTimer);
      if (musicBus) {
        musicBus.gain.cancelScheduledValues(context.currentTime);
        musicBus.gain.setValueAtTime(musicLevel, context.currentTime);
      } else if (music) music.volume = musicLevel * masterLevel;
    } else if (musicRequested) startMusic();
    if (!context || !output) return;
    const now = context.currentTime;
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(enabled ? masterLevel : 0, now, 0.002);
    if (!enabled) releaseVoices();
  }

  function ready(kind, minimumGap) {
    if (!enabled || !bells || !air || context.state !== 'running') return false;
    const now = context.currentTime;
    if (now - last[kind] < minimumGap) return false;
    last[kind] = now;
    return true;
  }

  function play(source, filter, when, duration, level, pan, attack = null, offset = 0, target = mixer) {
    const gain = context.createGain();
    const panner = context.createStereoPanner?.();
    const nodes = [source, filter, gain, panner].filter(Boolean);
    const voice = { source, gain };
    function clean() {
      voices.delete(voice);
      source.onended = null;
      for (const node of nodes) node.disconnect();
    }
    if (voices.size >= maxVoices) { clean(); return; }
    if (panner) panner.pan.value = pan;
    for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
    nodes[nodes.length - 1].connect(target);
    if (attack === null) {
      gain.gain.value = level;
    } else {
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(level, when + attack);
      gain.gain.exponentialRampToValueAtTime(0.00005, when + duration);
    }
    source.onended = clean;
    voices.add(voice);
    if ('buffer' in source) source.start(when, offset);
    else source.start(when);
    source.stop(when + duration + 0.004);
  }

  function bell(when, index, level, pitch, pan) {
    const hit = context.createBufferSource();
    hit.buffer = bells[index];
    hit.playbackRate.value = pitch;
    play(hit, null, when, hit.buffer.duration / pitch, level, pan);
  }

  function rustle(when, duration, attack, level, low, high, pan) {
    const source = context.createBufferSource();
    source.buffer = air;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.72;
    filter.frequency.setValueAtTime(low, when);
    filter.frequency.exponentialRampToValueAtTime(high, when + duration);
    play(source, filter, when, duration, level, pan, attack, Math.random() * 0.4);
  }

  const strengthOf = value => Math.max(0, Math.min(1, Number(value) || 0));

  function jingle(strength = 0.6) {
    if (!ready('jingle', 0.11)) return;
    const s = strengthOf(strength);
    const now = context.currentTime;
    if (sleigh) {
      // Three natural gestures from the VCSL sleigh-bell recordings, with tails.
      const slot = s > 0.82 && stroke % 3 === 0 ? 2 : stroke % 2;
      const hit = context.createBufferSource();
      hit.buffer = sleigh;
      const pitch = (slot === 0 ? 0.98 : 1.02) + (Math.random() - 0.5) * 0.055;
      hit.playbackRate.value = pitch;
      play(hit, null, now, 0.56 / pitch, 0.46 + 0.46 * s, stroke % 2 ? 0.12 : -0.12, null, 0.6 * slot);
      stroke++;
      return;
    }
    const index = Math.floor(Math.random() * bells.length);
    const pitch = 0.94 + Math.random() * 0.12;
    const pan = (Math.random() - 0.5) * 0.42;
    bell(now, index, 0.13 + 0.21 * s, pitch, pan);
    bell(now + 0.017 + Math.random() * 0.021, (index + 1) % bells.length, 0.075 + 0.15 * s, 1.03 / pitch, -pan);
    if (s > 0.48) bell(now + 0.056 + Math.random() * 0.024, (index + 2) % bells.length, 0.13 * s, pitch, pan * 0.45);
  }

  function whoosh(strength = 0.8) {
    if (!ready('whoosh', 0.22)) return;
    const s = strengthOf(strength);
    const now = context.currentTime;
    rustle(now, 0.21 + s * 0.13, 0.06, 0.18 + 0.19 * s, 730, 2750 + 950 * s, -0.18);
    rustle(now + 0.06, 0.23, 0.042, 0.13 + 0.1 * s, 2400, 640, 0.2);
  }

  function warning(strength = 0.65) {
    const high = strengthOf(strength) >= 0.8;
    if (!ready(high ? 'warningHigh' : 'warningLow', 0.55)) return;
    const now = context.currentTime;
    const root = high ? 493.88 : 392;
    const lift = context.createOscillator();
    lift.type = 'sine';
    lift.frequency.value = root;
    play(lift, null, now, high ? 0.40 : 0.32, high ? 0.16 : 0.13, -0.13, 0.065);
    const reply = context.createOscillator();
    reply.type = 'sine';
    reply.frequency.value = root * 1.5;
    play(reply, null, now + 0.075, 0.29, high ? 0.115 : 0.09, 0.17, 0.055);
    rustle(now, 0.36, 0.11, high ? 0.19 : 0.13, 1150, high ? 4450 : 2950, 0);
  }

  function playLaugh() {
    const id = ++laughId;
    fallbackLaugh?.pause();
    function onceLoaded() {
      if (!enabled || id !== laughId) return;
      if (laugh && context.state === 'running') {
        const voice = context.createBufferSource();
        voice.buffer = laugh.buffer;
        duckMusic(laugh.duration);
        play(voice, null, context.currentTime, laugh.duration, laugh.level, 0, null, laugh.offset, voiceInput);
        return;
      }
      if (!globalThis.Audio) return;
      try {
        fallbackLaugh ??= new globalThis.Audio(asset('ho-ho-ho.mp3'));
        // The delivered file has 1.84 seconds of silence before the first syllable.
        const onset = 1.84;
        try { fallbackLaugh.currentTime = onset; }
        catch {
          fallbackLaugh.addEventListener('loadedmetadata', () => {
            if (id === laughId) fallbackLaugh.currentTime = onset;
          }, { once: true });
        }
        fallbackLaugh.volume = 0.76;
        Promise.resolve(fallbackLaugh.play()).then(() => {
          if (enabled && id === laughId) duckMusic(Number.isFinite(fallbackLaugh.duration) ? Math.max(0, fallbackLaugh.duration - onset) : 2.7);
        }, () => {});
      } catch { /* Playback is optional when media is unavailable. */ }
    }
    if (laugh || !laughReady) onceLoaded();
    else laughReady.then(onceLoaded);
  }

  function pop() {
    if (enabled && !context) {
      if (!fallbackLaugh || fallbackLaugh.paused) playLaugh();
      return;
    }
    if (!ready('pop', 0.7)) return;
    releaseVoices();
    const now = context.currentTime;
    const puff = context.createOscillator();
    puff.type = 'sine';
    puff.frequency.setValueAtTime(250, now);
    puff.frequency.exponentialRampToValueAtTime(112, now + 0.11);
    play(puff, null, now, 0.14, 0.23, 0, 0.012);
    rustle(now + 0.008, 0.24, 0.017, 0.44, 1250, 3750, 0);
    rustle(now + 0.095, 0.34, 0.06, 0.21, 3900, 1450, -0.37);
    rustle(now + 0.17, 0.37, 0.04, 0.14, 3100, 1700, 0.37);
    bell(now + 0.075, 2, 0.16, 1.13, 0.26);
    bell(now + 0.15, 1, 0.11, 1.05, -0.25);
    playLaugh();
  }

  function settle() {
    if (!ready('settle', 0.8)) return;
    const now = context.currentTime;
    bell(now, 0, 0.17, 0.90, -0.13);
    bell(now + 0.11, 2, 0.11, 0.96, 0.18);
  }

  return { startMusic, unlock, setEnabled, jingle, whoosh, warning, pop, settle };
}
