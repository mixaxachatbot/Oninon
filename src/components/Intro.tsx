import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bug,
  Compass,
  Images,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import { Logo } from './Logo';

export const INTRO_STORAGE_KEY = 'oninon:intro:seen:v1';

export function shouldShowIntro(): boolean {
  try {
    return localStorage.getItem(INTRO_STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markIntroSeen(): void {
  try {
    localStorage.setItem(INTRO_STORAGE_KEY, '1');
  } catch {
    // Private mode: the intro shows again next time.
  }
}

interface IntroProps {
  open: boolean;
  onClose: () => void;
}

interface IntroStep {
  icon: typeof Sparkles;
  eyebrow: string;
  title: string;
  text: string;
  tip: string;
}

const STEPS: IntroStep[] = [
  {
    icon: Sparkles,
    eyebrow: 'WELCOME',
    title: 'Welcome to Oninon',
    text: 'Oninon makes animated and still wallpapers, and puts them on your desktop. This quick tour shows what each tab does. You can open it again from Settings.',
    tip: 'It takes about 30 seconds.',
  },
  {
    icon: Compass,
    eyebrow: 'EXPLORE',
    title: 'Pick a scene',
    text: 'Explore holds 41 scenes made in code: animated and still, nature and abstract. Filter by Animated or Still, open one in the Studio, or press Set as wallpaper straight from the card.',
    tip: 'Still scenes make calm, quiet desktops. Animated scenes move all the time.',
  },
  {
    icon: SlidersHorizontal,
    eyebrow: 'STUDIO',
    title: 'Make it yours',
    text: 'The Studio edits one scene. Change the backdrop style, colours, gradient angle and the four motion layers (waves, orbs, particles, grid). Add your own picture, save the scene, set it on your desktop, export a PNG or share it with the Community.',
    tip: 'The preview and the live desktop use the same renderer at 60 frames per second.',
  },
  {
    icon: Images,
    eyebrow: 'LIBRARY',
    title: 'Your saved work',
    text: 'The Library keeps your saved scenes and uploaded images on this device. Use them again, edit them in the Studio, or apply them with one click.',
    tip: 'Nothing is uploaded unless you share a scene in the Community.',
  },
  {
    icon: Users,
    eyebrow: 'COMMUNITY',
    title: 'Scenes from other people',
    text: 'The Community tab shows scenes shared by Oninon users. Open one in your Studio, change it and make it your own, or give it a like. To share a scene, sign in and press Share in the Studio.',
    tip: 'Your uploaded pictures are never shared.',
  },
  {
    icon: Bug,
    eyebrow: 'ERRORS & SETTINGS',
    title: 'Help when you need it',
    text: 'If something breaks, open Errors. Send a report and ask Oninon Helper what to do; it reads your recent errors and gives steps. Settings holds your account (Google or GitHub sign-in), wallpaper defaults, five background music tracks (off by default) and this tour.',
    tip: 'Music starts only when you turn it on in Settings.',
  },
];

/** First-run tour. Shows once per browser or app profile; reopen it from Settings. */
export function Intro({ open, onClose }: IntroProps) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') setIndex((current) => Math.min(STEPS.length - 1, current + 1));
      if (event.key === 'ArrowLeft') setIndex((current) => Math.max(0, current - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const step = STEPS[index];
  const Icon = step.icon;
  const last = index === STEPS.length - 1;

  return (
    <div className="intro-overlay" role="dialog" aria-modal="true" aria-label="Introduction to Oninon">
      <div className="intro-card">
        <div className="intro-top">
          <span className="intro-brand">
            <Logo size={30} />
            <span>Oninon</span>
          </span>
          <button type="button" className="intro-skip" onClick={onClose}>
            Skip tour
          </button>
        </div>

        <div className="intro-body">
          <span className="intro-icon" aria-hidden="true">
            <Icon size={26} />
          </span>
          <span className="eyebrow">{step.eyebrow}</span>
          <h2>{step.title}</h2>
          <p className="intro-text">{step.text}</p>
          <p className="intro-tip">
            <Settings size={13} aria-hidden="true" />
            {step.tip}
          </p>
        </div>

        <div className="intro-foot">
          <div className="intro-dots" aria-hidden="true">
            {STEPS.map((entry, position) => (
              <span key={entry.eyebrow} className={position === index ? 'is-active' : ''} />
            ))}
          </div>
          <div className="intro-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setIndex((current) => Math.max(0, current - 1))}
              disabled={index === 0}
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Back
            </button>
            {last ? (
              <button type="button" className="btn btn-primary" onClick={onClose}>
                <Sparkles size={15} aria-hidden="true" />
                Start creating
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setIndex((current) => Math.min(STEPS.length - 1, current + 1))}
              >
                Next
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
