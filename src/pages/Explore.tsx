import { useMemo, useState } from 'react';
import { ImagePlus, Plus, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { PRESETS } from '../data/presets';
import { CATEGORIES, type Scene } from '../types';
import { PresetCard } from '../components/PresetCard';

interface ExplorePageProps {
  applyingKey: string | null;
  hasLibraryItems: boolean;
  onOpenStudio: () => void;
  onCreateBlank: () => void;
  onCustomizePreset: (preset: Scene) => void;
  onApplyPreset: (preset: Scene) => void;
  onOpenLibrary: () => void;
}

type Filter = (typeof CATEGORIES)[number];

export function ExplorePage({
  applyingKey,
  hasLibraryItems,
  onOpenStudio,
  onCreateBlank,
  onCustomizePreset,
  onApplyPreset,
  onOpenLibrary,
}: ExplorePageProps) {
  const [category, setCategory] = useState<Filter>('All');
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    return PRESETS.filter((preset) => {
      if (category !== 'All' && preset.category !== category) return false;
      if (!normalizedQuery) return true;
      const haystack = `${preset.name} ${preset.tagline ?? ''} ${preset.category}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [category, normalizedQuery]);

  const hasActiveFilters = category !== 'All' || query.trim().length > 0;
  const clearFilters = () => {
    setCategory('All');
    setQuery('');
  };

  return (
    <div className="page explore-page">
      <header className="page-head explore-head">
        <div className="head-copy">
          <span className="eyebrow">
            <Sparkles size={13} aria-hidden="true" />
            WALLPAPER STUDIO
          </span>
          <h1>
            Make your desktop <span className="grad-text">come alive.</span>
          </h1>
          <p className="head-sub">
            Animated scenes for Windows 11, macOS and Linux. Start with a preset, tune every
            layer, or bring your own image.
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
        <label className="search-box">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search presets"
            aria-label="Search presets"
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

      <div className="section-heading">
        <h2>Animated presets</h2>
        <span>
          {filtered.length} of {PRESETS.length} scenes · live desktop or still image
        </span>
      </div>

      {filtered.length > 0 ? (
        <div className="preset-grid">
          {filtered.map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              applying={applyingKey === `preset:${preset.id}`}
              onCustomize={onCustomizePreset}
              onApply={onApplyPreset}
            />
          ))}
        </div>
      ) : (
        <div className="empty-panel explore-empty">
          <span className="empty-icon" aria-hidden="true">
            <Search size={22} />
          </span>
          <div>
            <h3>No presets match your search</h3>
            <p>Try another word or clear the filters to see every scene.</p>
          </div>
          {hasActiveFilters ? (
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}
        </div>
      )}

      <section className="explore-cta" aria-label="Upload your own background">
        <span className="cta-icon" aria-hidden="true">
          <ImagePlus size={24} />
        </span>
        <div className="cta-copy">
          <h2>Have a favourite image?</h2>
          <p>
            Upload it to your library, then layer waves, glow orbs, particles and a retro grid
            on top.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onOpenLibrary}>
          <ImagePlus size={16} aria-hidden="true" />
          {hasLibraryItems ? 'Open library' : 'Upload an image'}
        </button>
      </section>
    </div>
  );
}
