// Ember Isle — tiny WebAudio synth. Every sound is generated, no audio files: a chop is a
// short filtered noise burst, a pickup a rising blip, a howl a falling sine.
let audioContext = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}

export function isMuted() {
  return muted;
}

function ensureContext() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();
  }
  if (audioContext.state === 'suspended') audioContext.resume();
  return audioContext;
}

function playTone(freqStart, freqEnd, duration, type, volume) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freqStart, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  } catch {
    // Sound must never break the game: a hostile audio environment silences us.
    muted = true;
  }
}

function playNoise(duration, volume, lowpass) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(now);
  } catch {
    // Sound must never break the game: a hostile audio environment silences us.
    muted = true;
  }
}

/** Named game sounds, so main.js says playSound('chop') and never knows the synth. */
export function playSound(name) {
  if (muted) return;
  switch (name) {
    case 'chop': playNoise(0.12, 0.35, 900); playTone(180, 90, 0.1, 'triangle', 0.2); break;
    case 'chip': playNoise(0.08, 0.3, 2400); playTone(900, 500, 0.07, 'square', 0.08); break;
    case 'pickup': playTone(520, 880, 0.12, 'sine', 0.22); break;
    case 'eat': playTone(300, 420, 0.12, 'sine', 0.2); playTone(420, 560, 0.1, 'sine', 0.15); break;
    case 'craft': playTone(392, 392, 0.1, 'triangle', 0.2); playTone(523, 523, 0.1, 'triangle', 0.2); playTone(659, 659, 0.16, 'triangle', 0.2); break;
    case 'cook': playNoise(0.3, 0.12, 500); playTone(220, 330, 0.25, 'sine', 0.12); break;
    case 'swing': playNoise(0.09, 0.18, 1400); break;
    case 'hit': playNoise(0.1, 0.35, 700); playTone(140, 70, 0.12, 'square', 0.18); break;
    case 'bite': playNoise(0.18, 0.4, 600); playTone(110, 55, 0.2, 'sawtooth', 0.22); break;
    case 'kill': playTone(660, 330, 0.18, 'triangle', 0.2); playTone(330, 220, 0.15, 'triangle', 0.15); break;
    case 'howl': playTone(620, 240, 0.9, 'sine', 0.14); playTone(930, 360, 0.9, 'sine', 0.06); break;
    case 'dawn': playTone(392, 392, 0.15, 'sine', 0.16); playTone(523, 523, 0.15, 'sine', 0.16); playTone(659, 784, 0.3, 'sine', 0.18); break;
    case 'heal': playTone(440, 660, 0.2, 'sine', 0.16); break;
    case 'sleep': playTone(330, 220, 0.5, 'sine', 0.12); playTone(262, 196, 0.6, 'sine', 0.1); break;
    case 'deny': playTone(160, 110, 0.15, 'square', 0.1); break;
    case 'over': playTone(392, 196, 0.5, 'triangle', 0.2); playTone(311, 155, 0.7, 'triangle', 0.18); break;
    default: break;
  }
}
