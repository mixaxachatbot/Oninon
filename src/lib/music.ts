/**
 * Soft background music made in the browser with the Web Audio API.
 * No audio files are downloaded and nothing plays until the user turns music on.
 *
 * Five small tracks share one pad synth. Each track has its own chords, filter, slow
 * lead line and (for Night Rain) soft rain noise.
 */
import type { MusicTrackId } from '../types';

export interface MusicTrackInfo {
  id: MusicTrackId;
  name: string;
  blurb: string;
}

export const MUSIC_TRACKS: readonly MusicTrackInfo[] = [
  { id: 'calm-pad', name: 'Calm Pad', blurb: 'Slow, warm chords with a few soft notes.' },
  { id: 'night-rain', name: 'Night Rain', blurb: 'Low chords with quiet rain and a slow bell.' },
  { id: 'soft-piano', name: 'Soft Piano', blurb: 'Gentle rising notes over soft chords.' },
  { id: 'warm-sunrise', name: 'Warm Sunrise', blurb: 'Bright chords with a simple, friendly tune.' },
  { id: 'quiet-space', name: 'Quiet Space', blurb: 'Very slow, wide chords with long pauses.' },
];

interface Lead {
  wave: OscillatorType;
  gain: number;
  /** Multiplier on the chord note, so the tune always fits the chord. */
  octave: number;
  stepMs: number;
  /** Notes last this long, in seconds. */
  decay: number;
  /** Chord note index (0..3) per step, or null for a rest. */
  steps: Array<number | null>;
}

interface TrackDef extends MusicTrackInfo {
  chords: number[][];
  chordMs: number;
  cutoff: number;
  q: number;
  lfoRate: number;
  lfoDepth: number;
  lead: Lead;
  /** Rain noise level, 0 = none. */
  rain: number;
}

const TRACKS: Record<MusicTrackId, TrackDef> = {
  'calm-pad': {
    id: 'calm-pad',
    name: 'Calm Pad',
    blurb: 'Slow, warm chords with a few soft notes.',
    chords: [
      [130.81, 196.0, 246.94, 329.63], // C major 7
      [110.0, 164.81, 261.63, 329.63], // A minor 7
      [87.31, 174.61, 220.0, 261.63], // F major 7
      [98.0, 146.83, 246.94, 293.66], // G add 9
    ],
    chordMs: 8000,
    cutoff: 760,
    q: 0.5,
    lfoRate: 0.045,
    lfoDepth: 220,
    lead: {
      wave: 'sine',
      gain: 0.075,
      octave: 4,
      stepMs: 2000,
      decay: 3.2,
      steps: [null, 0, 2, null, 3, null, 1, null],
    },
    rain: 0,
  },
  'night-rain': {
    id: 'night-rain',
    name: 'Night Rain',
    blurb: 'Low chords with quiet rain and a slow bell.',
    chords: [
      [110.0, 164.81, 196.0, 261.63], // A minor 7
      [87.31, 130.81, 174.61, 220.0], // F major 7
      [130.81, 196.0, 246.94, 329.63], // C major 7
      [82.41, 123.47, 196.0, 293.66], // E minor 7
    ],
    chordMs: 7000,
    cutoff: 640,
    q: 0.7,
    lfoRate: 0.06,
    lfoDepth: 160,
    lead: {
      wave: 'triangle',
      gain: 0.05,
      octave: 4,
      stepMs: 1750,
      decay: 2.8,
      steps: [null, null, 2, null, null, 1, null, null, 3, null, null, null],
    },
    rain: 0.55,
  },
  'soft-piano': {
    id: 'soft-piano',
    name: 'Soft Piano',
    blurb: 'Gentle rising notes over soft chords.',
    chords: [
      [87.31, 130.81, 174.61, 220.0], // F major 7
      [130.81, 196.0, 246.94, 329.63], // C major 7
      [73.42, 110.0, 146.83, 174.61], // D minor 7
      [98.0, 146.83, 196.0, 246.94], // G dominant 7
    ],
    chordMs: 5000,
    cutoff: 1500,
    q: 0.4,
    lfoRate: 0.08,
    lfoDepth: 90,
    lead: {
      wave: 'triangle',
      gain: 0.11,
      octave: 4,
      stepMs: 420,
      decay: 1.1,
      steps: [0, 2, 3, 2, 1, 3, 2, null, 0, 1, 2, 3, 2, 1, 0, null],
    },
    rain: 0,
  },
  'warm-sunrise': {
    id: 'warm-sunrise',
    name: 'Warm Sunrise',
    blurb: 'Bright chords with a simple, friendly tune.',
    chords: [
      [130.81, 164.81, 196.0, 261.63], // C major
      [98.0, 123.47, 146.83, 196.0], // G major
      [110.0, 130.81, 164.81, 220.0], // A minor
      [87.31, 110.0, 130.81, 174.61], // F major
    ],
    chordMs: 6000,
    cutoff: 1050,
    q: 0.5,
    lfoRate: 0.05,
    lfoDepth: 180,
    lead: {
      wave: 'sine',
      gain: 0.095,
      octave: 4,
      stepMs: 1000,
      decay: 1.9,
      steps: [3, 2, 1, 2, 0, 2, null, 3, 1, 2, 3, null, 2, 1, 0, null],
    },
    rain: 0,
  },
  'quiet-space': {
    id: 'quiet-space',
    name: 'Quiet Space',
    blurb: 'Very slow, wide chords with long pauses.',
    chords: [
      [82.41, 123.47, 196.0, 293.66], // E minor 9 feel
      [65.41, 98.0, 164.81, 246.94], // C add 9
      [110.0, 164.81, 246.94, 329.63], // A minor 7
      [73.42, 110.0, 185.0, 277.18], // D major 7
    ],
    chordMs: 10000,
    cutoff: 560,
    q: 0.3,
    lfoRate: 0.03,
    lfoDepth: 260,
    lead: {
      wave: 'sine',
      gain: 0.08,
      octave: 4,
      stepMs: 3300,
      decay: 4.5,
      steps: [null, 3, null, null, 1, null, null, 2, null, null, null, null],
    },
    rain: 0,
  },
};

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
let leadTimer: number | null = null;
let rainSource: AudioBufferSourceNode | null = null;
let rainGain: GainNode | null = null;
let chordIndex = 0;
let leadStep = 0;
let wanted = false;
let volume = 0.4;
let currentTrack: MusicTrackId = 'calm-pad';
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

function validTrack(id: unknown): MusicTrackId {
  return typeof id === 'string' && id in TRACKS ? (id as MusicTrackId) : 'calm-pad';
}

function buildNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
  try {
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let index = 0; index < length; index += 1) {
      const white = Math.random() * 2 - 1;
      // Soft brown-ish noise sounds more like rain than harsh white noise.
      last = (last + 0.02 * white) / 1.02;
      data[index] = white * 0.35 + last * 3.2;
    }
    return buffer;
  } catch {
    return null;
  }
}

function buildGraph(): boolean {
  const Ctor = audioConstructor();
  if (!Ctor) return false;
  if (context) return true;
  try {
    context = new Ctor();
    const track = TRACKS[currentTrack];
    master = context.createGain();
    master.gain.value = 0.0001;
    filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = track.cutoff;
    filter.Q.value = track.q;
    filter.connect(master);
    master.connect(context.destination);

    voices = [];
    for (let noteIndex = 0; noteIndex < track.chords[0].length; noteIndex += 1) {
      for (const octave of [1, 2]) {
        if (!context) return false;
        const osc = context.createOscillator();
        osc.type = octave === 1 ? 'sine' : 'triangle';
        osc.frequency.value = track.chords[0][noteIndex] * octave;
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
    lfo.frequency.value = track.lfoRate;
    lfoGain = context.createGain();
    lfoGain.gain.value = track.lfoDepth;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const noise = buildNoiseBuffer(context);
    if (noise) {
      rainSource = context.createBufferSource();
      rainSource.buffer = noise;
      rainSource.loop = true;
      const rainFilter = context.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1500;
      rainFilter.Q.value = 0.4;
      rainGain = context.createGain();
      rainGain.gain.value = 0.0001;
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSource.start();
    }
    return true;
  } catch {
    context = null;
    master = null;
    filter = null;
    voices = [];
    rainSource = null;
    rainGain = null;
    return false;
  }
}

function currentChords(): number[][] {
  return TRACKS[currentTrack].chords;
}

function applyChord(index: number): void {
  if (!context) return;
  const chords = currentChords();
  const chord = chords[index % chords.length];
  const now = context.currentTime;
  for (const voice of voices) {
    const target = chord[voice.noteIndex] * voice.octave * 1.001;
    voice.osc.frequency.cancelScheduledValues(now);
    voice.osc.frequency.setTargetAtTime(target, now, 1.5);
  }
}

function playLead(step: number): void {
  const track = TRACKS[currentTrack];
  if (!context || !filter) return;
  const noteIndex = track.lead.steps[step % track.lead.steps.length];
  if (noteIndex === null || noteIndex === undefined) return;
  const chords = track.chords;
  const chord = chords[chordIndex % chords.length];
  const base = chord[noteIndex % chord.length];
  if (!base) return;
  const freq = base * track.lead.octave;
  const now = context.currentTime;
  const hold = Math.max(0.15, track.lead.decay);
  const osc = context.createOscillator();
  osc.type = track.lead.wave;
  osc.frequency.value = freq;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(track.lead.gain, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + hold);
  osc.connect(gain);
  gain.connect(filter);
  osc.start(now);
  osc.stop(now + hold + 0.05);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Nodes may already be gone.
    }
  };
}

function stopTimers(): void {
  if (typeof window === 'undefined') return;
  if (chordTimer !== null) {
    window.clearInterval(chordTimer);
    chordTimer = null;
  }
  if (leadTimer !== null) {
    window.clearInterval(leadTimer);
    leadTimer = null;
  }
}

function startTimers(): void {
  if (typeof window === 'undefined') return;
  stopTimers();
  const track = TRACKS[currentTrack];
  chordTimer = window.setInterval(() => {
    chordIndex += 1;
    applyChord(chordIndex);
  }, track.chordMs);
  leadTimer = window.setInterval(() => {
    playLead(leadStep);
    leadStep += 1;
  }, track.lead.stepMs);
}

function applyTrackSound(): void {
  if (!context || !filter || !master) return;
  const track = TRACKS[currentTrack];
  const now = context.currentTime;
  filter.frequency.cancelScheduledValues(now);
  filter.frequency.setTargetAtTime(track.cutoff, now, 0.3);
  filter.Q.setTargetAtTime(track.q, now, 0.3);
  if (lfo && lfoGain) {
    lfo.frequency.setTargetAtTime(track.lfoRate, now, 0.3);
    lfoGain.gain.setTargetAtTime(track.lfoDepth, now, 0.3);
  }
  if (rainGain) {
    rainGain.gain.cancelScheduledValues(now);
    rainGain.gain.setTargetAtTime(wanted ? Math.max(0.0001, track.rain * 0.16) : 0.0001, now, 0.6);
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

/** Turn the music on or off, set its volume (0..1) and choose a track. Off by default. */
export function applyMusic(enabled: boolean, nextVolume: number, trackId?: MusicTrackId): void {
  wanted = enabled;
  volume = Math.min(1, Math.max(0, Number.isFinite(nextVolume) ? nextVolume : 0.4));
  const nextTrack = validTrack(trackId);
  const trackChanged = nextTrack !== currentTrack;
  currentTrack = nextTrack;
  if (!enabled) {
    stopTimers();
    if (context && master) {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.25);
      if (rainGain) {
        rainGain.gain.cancelScheduledValues(now);
        rainGain.gain.setTargetAtTime(0.0001, now, 0.25);
      }
    }
    return;
  }
  if (!buildGraph() || !context || !master) return;
  unlockMusic();
  if (trackChanged) {
    chordIndex = 0;
    leadStep = 0;
  }
  const now = context.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setTargetAtTime(Math.max(0.0001, volume * 0.5), now, 0.5);
  applyTrackSound();
  applyChord(chordIndex);
  startTimers();
  if (leadStep === 0 && TRACKS[currentTrack].lead.steps[0] !== null) playLead(0);
}
