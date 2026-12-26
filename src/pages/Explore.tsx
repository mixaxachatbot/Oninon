import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { PRESETS } from '../data/presets';
import { CATEGORIES, type CommunityItem, type Scene } from '../types';
import { fetchFeaturedCommunity } from '../lib/api';
import { previewKey, readPreviewCache, writePreviewCache } from '../lib/previewCache';
import { PresetCard } from '../components/PresetCard';
import { Reveal } from '../components/Reveal';
import { SceneCanvas } from '../components/SceneCanvas';

interface ExplorePageProps {
  applyingKey: string | null;
  downloadingKey: string | null;
  hasLibraryItems: boolean;
  onOpenStudio: () => void;
  onCreateBlank: () => void;
  onCustomizePreset: (preset: Scene) => void;
  onApplyPreset: (preset: Scene) => void;
  onDownloadPreset: (preset: Scene) => void;
  onOpenLibrary: () => void;
  onOpenCommunityScene: (scene: Scene) => void;
}

type Filter = (typeof CATEGORIES)[number];
type Kind = 'all' | 'live' | 'still';

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'live', label: 'Animated' },
  { value: 'still', label: 'Still' },
];

const LIVE_COUNT = PRESETS.filter((preset) => preset.animated !== false).length;
const STILL_COUNT = PRESETS.length - LIVE_COUNT;

export function ExplorePage({
  applyingKey,
  downloadingKey,
  hasLibraryItems,
  onOpenStudio,
  onCreateBlank,
  onCustomizePreset,
  onApplyPreset,
  onDownloadPreset,
  onOpenLibrary,
  onOpenCommunityScene,
}: ExplorePageProps) {
  const [featured, setFeatured] = useState<CommunityItem[]>([]);
  const [category, setCategory] = useState<Filter>('All');
  const [kind, setKind] = useState<Kind>('all');
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  // Cached still previews let the first screen paint before the scene renderer loads.
  // Missing previews are painted one by one in the background, so every card has a
  // cached image on the next launch.
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const previewsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    fetchFeaturedCommunity()
      .then((items) => {
        if (active) setFeatured(items);
      })
      .catch(() => {
        // The main page works without featured wallpapers.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let renderer: ((scene: Scene) => string) | null = null;

    const step = async () => {
      if (cancelled) return;
      const preset = PRESETS.find((entry) => !previewsRef.current[previewKey(entry)]);
      if (!preset) return;
      try {
        if (!renderer) {
          const module = await import('../lib/previews');
          renderer = module.renderPreviewDataUrl;
        }
        if (cancelled) return;
        const key = previewKey(preset);
        const dataUrl = renderer(preset);
        previewsRef.current = { ...previewsRef.current, [key]: dataUrl };
        setPreviews(previewsRef.current);
        void writePreviewCache(key, dataUrl);
      } catch {
        // No canvas: cards keep their simple colour gradient.
        return;
      }
      timer = window.setTimeout(() => void step(), 80);
    };

    const start = async () => {
      const stored = await readPreviewCache();
      if (cancelled) return;
      if (Object.keys(stored).length > 0) {
        previewsRef.current = { ...stored, ...previewsRef.current };
        setPreviews(previewsRef.current);
      }
      timer = window.setTimeout(() => void step(), 120);
    };
    void start();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const filtered = useMemo(() => {
    return PRESETS.filter((preset) => {
      if (category !== 'All' && preset.category !== category) return false;
      if (kind === 'live' && preset.animated === false) return false;
      if (kind === 'still' && preset.animated !== false) return false;
      if (!normalizedQuery) return true;
      const haystack = `${preset.name} ${preset.tagline ?? ''} ${preset.category} ${preset.style}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [category, kind, normalizedQuery]);

  const hasActiveFilters = category !== 'All' || kind !== 'all' || query.trim().length > 0;
  const clearFilters = () => {
    setCategory('All');
    setKind('all');
    setQuery('');
  };

  const sectionTitle =
    kind === 'live' ? 'Animated scenes' : kind === 'still' ? 'Still scenes' : 'Every scene';

  return (
    <div className="page explore-page">
      <header className="page-head explore-head">
        <div className="head-copy">
          <span className="eyebrow">Wallpaper studio</span>
          <h1>
            Wallpapers
            <em>worth staring at.</em>
          </h1>
          <p className="head-sub">
            {PRESETS.length} scenes painted in code: dunes, peaks, silk, aurora and more.{' '}
            {LIVE_COUNT} move, {STILL_COUNT} hold still. Pick one, make it yours, set it on your
            desktop.
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-secondary" onClick={onCreateBlank}>
            <Plus size={16} aria-hidden="true" />
            Start blank
          </button>
          <button type="button" className="btn btn-primary" onClick={onOpenStudio}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            Open Studio
          </button>
        </div>
      </header>

      {featured.length > 0 ? (
        <Reveal>
          <section className="featured-section" aria-label="Wallpapers posted to the main page">
            <div className="section-heading">
              <h2>On the main page</h2>
              <span>{featured.length} posted by Oninon</span>
            </div>
            <div className="community-grid">
              {featured.map((item) => {
                const animated = item.scene.animated !== false;
                return (
                  <article key={item.id} className="community-card">
                    <div className="community-preview">
                      <SceneCanvas
                        scene={item.scene}
                        playing={animated}
                        fps={24}
                        renderWidth={640}
                        aspect={16 / 9}
                        ariaLabel={`${item.name} preview`}
                      />
                      <span className={`card-badge${animated ? '' : ' card-badge-still'}`}>
                        {animated ? <span className="badge-dot" aria-hidden="true" /> : null}
                        {animated ? 'ANIMATED' : 'STILL'}
                      </span>
                    </div>
                    <div className="community-body">
                      <div className="community-meta">
                        <span>MAIN PAGE</span>
                        <span>{item.category}</span>
                      </div>
                      <h3>{item.name}</h3>
                      <p className="community-tagline">{item.tagline || 'Posted by Oninon.'}</p>
                      <div className="community-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onApplyPreset(item.scene)}
                          disabled={applyingKey === `preset:${item.scene.id}`}
                        >
                          Use wallpaper
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onOpenCommunityScene(item.scene)}
                        >
                          Open in Studio
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </Reveal>
      ) : null}

      <Reveal>
        <div className="explore-toolbar">
          <div className="chips" role="group" aria-label="Filter presets by category">
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip${category === item ? ' is-active' : ''}`}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="toolbar-right">
            <div className="kind-switch" role="group" aria-label="Filter by animation">
              {KIND_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`kind-btn${kind === option.value ? ' is-active' : ''}`}
                  aria-pressed={kind === option.value}
                  onClick={() => setKind(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                placeholder="Search scenes"
                aria-label="Search scenes"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              ) : null}
            </label>
          </div>
        </div>
      </Reveal>

      <Reveal>
        <div className="section-heading">
          <h2>{sectionTitle}</h2>
          <span>
            {filtered.length} of {PRESETS.length} · {LIVE_COUNT} animated · {STILL_COUNT} still
          </span>
        </div>
      </Reveal>

      {filtered.length > 0 ? (
        <div className="preset-grid">
          {filtered.map((preset, position) => (
            <Reveal key={preset.id} delay={(position % 3) * 60} className="preset-reveal">
              <PresetCard
                preset={preset}
                index={PRESETS.indexOf(preset)}
                applying={applyingKey === `preset:${preset.id}`}
                downloading={downloadingKey === `download:preset:${preset.id}`}
                previewSrc={previews[previewKey(preset)]}
                onCustomize={onCustomizePreset}
                onApply={onApplyPreset}
                onDownload={onDownloadPreset}
              />
            </Reveal>
          ))}
        </div>
      ) : (
        <div className="empty-panel explore-empty">
          <span className="empty-icon" aria-hidden="true">
            <Search size={22} />
          </span>
          <div>
            <h3>No scenes match your search</h3>
            <p>Try another word or clear the filters to see every scene.</p>
          </div>
          {hasActiveFilters ? (
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}
        </div>
      )}

      <Reveal>
        <section className="explore-cta" aria-label="Upload your own background">
          <span className="cta-icon" aria-hidden="true">
            <ImagePlus size={24} />
          </span>
          <div className="cta-copy">
            <h2>Use your own picture</h2>
            <p>
              Upload a photo from your computer. Layer motion on top in the Studio, or keep it as
              a clean still wallpaper.
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onOpenLibrary}>
            <ImagePlus size={16} aria-hidden="true" />
            {hasLibraryItems ? 'Open library' : 'Upload an image'}
          </button>
        </section>
      </Reveal>
    </div>
  );
}
