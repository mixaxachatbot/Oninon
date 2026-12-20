/**
 * Soft background music made in the browser with the Web Audio API.
 * No audio files are downloaded and nothing plays until the user turns music on.
 */

const CHORDS: number[][] = [
  [130.81, 196.0, 246.94, 329.63], // C major 7
  [110.0, 164.81, 261.63, 329.63], // A minor 7
  [87.31, 174.61, 220.0, 261.63], // F major 7
  [98.0, 146.83, 246.94, 293.66], // G add 9
];

type AudioContextCtor = typeof AudioContext;

interface Voice {
  osc: OscillatorNode;
  gain: GainNode;
  noteIndex: number;
  octave: number;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let filter: BiquadFilterNode | null = null;
let voices: Voice[] = [];
let lfo: OscillatorNode | null = null;
let lfoGain: GainNode | null = null;
let chordTimer: number | null = null;
let chordIndex = 0;
let wanted = false;
let volume = 0.4;
let gestureBound = false;

function audioConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

export function isMusicSupported(): boolean {
  return Boolean(audioConstructor());
}

function buildGraph(): boolean {
  const Ctor = audioConstructor();
  if (!Ctor) return false;
  if (context) return true;
  try {
    context = new Ctor();
    master = context.createGain();
    master.gain.value = 0.0001;
    filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 760;
    filter.Q.value = 0.5;
    filter.connect(master);
    master.connect(context.destination);

    voices = [];
    for (let noteIndex = 0; noteIndex < CHORDS[0].length; noteIndex += 1) {
      for (const octave of [1, 2]) {
        if (!context) return false;
        const osc = context.createOscillator();
        osc.type = octave === 1 ? 'sine' : 'triangle';
        osc.frequency.value = CHORDS[0][noteIndex] * octave;
        const gain = context.createGain();
        gain.gain.value = octave === 1 ? 0.2 : 0.045;
        osc.connect(gain);
        gain.connect(filter);
        osc.start();
        voices.push({ osc, gain, noteIndex, octave });
      }
    }

    // A slow filter sweep gives the pad movement without any rhythm.
    lfo = context.createOscillator();
    lfo.frequency.value = 0.045;
    lfoGain = context.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    return true;
  } catch {
    context = null;
    master = null;
    filter = null;
    voices = [];
    return false;
  }
}

function applyChord(index: number): void {
  if (!context) return;
  const chord = CHORDS[index % CHORDS.length];
  const now = context.currentTime;
  for (const voice of voices) {
    const target = chord[voice.noteIndex] * voice.octave * 1.001;
    voice.osc.frequency.cancelScheduledValues(now);
    voice.osc.frequency.setTargetAtTime(target, now, 1.5);
  }
}

/** Call from a click or key press so the browser lets audio start. */
export function unlockMusic(): void {
  if (!buildGraph() || !context) return;
  if (!gestureBound && typeof window !== 'undefined') {
    gestureBound = true;
    const resume = () => {
      if (wanted && context && context.state === 'suspended') {
        void context.resume().catch(() => undefined);
      }
    };
    window.addEventListener('pointerdown', resume, { passive: true });
    window.addEventListener('keydown', resume);
  }
  if (context.state === 'suspended') {
    void context.resume().catch(() => undefined);
  }
}

/** Turn the music on or off and set its volume (0..1). Off by default. */
export function applyMusic(enabled: boolean, nextVolume: number): void {
  wanted = enabled;
  volume = Math.min(1, Math.max(0, Number.isFinite(nextVolume) ? nextVolume : 0.4));
  if (!enabled) {
    if (chordTimer !== null) {
      window.clearInterval(chordTimer);
      chordTimer = null;
    }
    if (context && master) {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.25);
    }
    return;
  }
  if (!buildGraph() || !context || !master) return;
  unlockMusic();
  const now = context.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setTargetAtTime(Math.max(0.0001, volume * 0.5), now, 0.5);
  applyChord(chordIndex);
  if (chordTimer === null) {
    chordTimer = window.setInterval(() => {
      chordIndex += 1;
      applyChord(chordIndex);
    }, 8000);
  }
}
