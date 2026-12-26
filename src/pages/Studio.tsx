import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  Check,
  Download,
  Grid3X3,
  Image as ImageIcon,
  ImagePlus,
  Info,
  LoaderCircle,
  MonitorPlay,
  Orbit,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Save,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import {
  SCENE_STYLES,
  SCENE_STYLE_LABELS,
  type ExportFormat,
  type ExportOptions,
  type GridEffect,
  type ImageLayer,
  type OrbsEffect,
  type ParticlesEffect,
  type Quality,
  type Scene,
  type SceneStyle,
  type WavesEffect,
} from '../types';
import { PALETTES } from '../data/palettes';
import { effectCount, QUALITY_LABELS, startTimeForScene } from '../lib/scene';
import { isDesktopApp } from '../lib/bridge';
import { isAdmin, shareCommunityScene } from '../lib/api';
import { useAccount } from '../state/AccountContext';
import { useLibrary } from '../state/LibraryContext';
import { useToast } from '../state/ToastContext';
import { SceneCanvas, type SceneCanvasHandle } from '../components/SceneCanvas';
import { SelectField, Slider, Toggle } from '../components/Controls';

interface StudioPageProps {
  draft: Scene;
  baseline: Scene | null;
  savedId: string | null;
  dirty: boolean;
  draftKey: number;
  applying: boolean;
  exporting: boolean;
  onUpdate: (updater: (scene: Scene) => Scene) => void;
  onReset: () => void;
  onSave: () => void;
  onApply: (timeSeconds: number) => void;
  onExport: (timeSeconds: number, options?: ExportOptions) => Promise<boolean>;
}

const ACCEPT_TYPES =
  '.png,.jpg,.jpeg,.webp,.avif,.bmp,.gif,image/png,image/jpeg,image/webp,image/avif,image/bmp,image/gif';

const percent = (value: number): string => `${Math.round(value * 100)}%`;

interface EffectShellProps {
  icon: ReactNode;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  children: ReactNode;
}

function EffectShell({ icon, title, description, enabled, onToggle, children }: EffectShellProps) {
  return (
    <div className={`effect-card${enabled ? ' is-enabled' : ''}`}>
      <div className="effect-head">
        <span className="effect-icon" aria-hidden="true">
          {icon}
        </span>
        <div className="effect-titles">
          <strong>{title}</strong>
          <span>{description}</span>
        </div>
        <Toggle checked={enabled} onChange={onToggle} label={`Enable ${title}`} />
      </div>
      {enabled ? <div className="effect-body">{children}</div> : null}
    </div>
  );
}

export function StudioPage({
  draft,
  baseline,
  savedId,
  dirty,
  draftKey,
  applying,
  exporting,
  onUpdate,
  onReset,
  onSave,
  onApply,
  onExport,
}: StudioPageProps) {
  const { assets, assetUrls, settings, updateSettings, addFiles } = useLibrary();
  const { user, available: signInAvailable } = useAccount();
  const pushToast = useToast();
  const previewRef = useRef<SceneCanvasHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState(draft.animated !== false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [featureOnMain, setFeatureOnMain] = useState(true);
  const canFeature = isAdmin(user);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [exportSize, setExportSize] = useState<Quality>(settings.quality);
  const [exportQuality, setExportQuality] = useState(0.9);
  const exportTitleId = useId();

  const handleShare = async () => {
    if (sharing) return;
    if (!user) {
      pushToast({
        kind: 'info',
        title: 'Sign in to share',
        detail: signInAvailable
          ? 'Open Settings → Account and press Sign in (sign in with Google, GitHub or Apple), then press Share again.'
          : 'Sharing works in the hosted web app. Sign in there with Google, GitHub or Apple, then press Share.',
      });
      return;
    }
    setSharing(true);
    try {
      const scene = { ...draft, name: draft.name.trim() || 'Untitled scene' };
      const shared = await shareCommunityScene(scene, user, {
        featured: canFeature && featureOnMain,
      });
      pushToast({
        kind: 'success',
        title: shared.featured ? 'Posted to the main page' : 'Shared to Community',
        detail: shared.featured
          ? `"${scene.name}" is now on the main page and in the Community tab.`
          : `"${scene.name}" is now in the Community tab for everyone.`,
      });
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not share scene',
        detail: error instanceof Error ? error.message : 'Try again in a moment.',
      });
    } finally {
      setSharing(false);
    }
  };

  // Each time a different scene opens, start moving only if that scene is animated.
  useEffect(() => {
    setPlaying(draft.animated !== false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  useEffect(() => {
    if (!exportOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !exporting) setExportOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportOpen, exporting]);

  const currentAsset = draft.image
    ? assets.find((asset) => asset.id === draft.image?.assetId)
    : undefined;
  const layersOn = effectCount(draft);
  const mode = settings.mode;
  const previewTime = () => previewRef.current?.getTime() ?? startTimeForScene(draft);

  const setColor = (index: number, value: string) => {
    onUpdate((scene) => {
      const colors: [string, string, string] = [scene.colors[0], scene.colors[1], scene.colors[2]];
      colors[index] = value;
      return { ...scene, colors };
    });
  };

  const applyPalette = (colors: readonly [string, string, string]) => {
    onUpdate((scene) => ({ ...scene, colors: [colors[0], colors[1], colors[2]] }));
  };

  const setWaves = (patch: Partial<WavesEffect>) => {
    onUpdate((scene) => ({
      ...scene,
      effects: { ...scene.effects, waves: { ...scene.effects.waves, ...patch } },
    }));
  };
  const setOrbs = (patch: Partial<OrbsEffect>) => {
    onUpdate((scene) => ({
      ...scene,
      effects: { ...scene.effects, orbs: { ...scene.effects.orbs, ...patch } },
    }));
  };
  const setParticles = (patch: Partial<ParticlesEffect>) => {
    onUpdate((scene) => ({
      ...scene,
      effects: { ...scene.effects, particles: { ...scene.effects.particles, ...patch } },
    }));
  };
  const setGrid = (patch: Partial<GridEffect>) => {
    onUpdate((scene) => ({
      ...scene,
      effects: { ...scene.effects, grid: { ...scene.effects.grid, ...patch } },
    }));
  };

  const setImage = (patch: Partial<ImageLayer>) => {
    onUpdate((scene) => (scene.image ? { ...scene, image: { ...scene.image, ...patch } } : scene));
  };
  const removeImage = () => onUpdate((scene) => ({ ...scene, image: null }));

  const pickExistingImage = (assetId: string) => {
    if (!assetId || !assets.some((asset) => asset.id === assetId)) return;
    onUpdate((scene) => ({
      ...scene,
      image: scene.image
        ? { ...scene.image, assetId }
        : { assetId, fit: 'cover', dim: 0, blur: 0 },
    }));
  };

  const openImagePicker = () => {
    if (!uploadingImage) fileInputRef.current?.click();
  };

  const handleImageFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const result = await addFiles([file]);
      const added = result.assets[0];
      if (added) {
        onUpdate((scene) => ({
          ...scene,
          image: scene.image
            ? { ...scene.image, assetId: added.id }
            : { assetId: added.id, fit: 'cover', dim: 0, blur: 0 },
        }));
        pushToast({
          kind: 'success',
          title: 'Image added',
          detail: `"${added.name}" is now your image layer.`,
        });
      }
      if (result.errors.length > 0) {
        pushToast({ kind: 'error', title: 'Image not added', detail: result.errors[0] });
      }
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Upload failed',
        detail: error instanceof Error ? error.message : 'Something went wrong.',
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const saveLabel = savedId ? (dirty ? 'Save changes' : 'Saved') : 'Save scene';
  const saveDisabled = Boolean(savedId) && !dirty;
  const exportLabel = exportFormat === 'jpeg' ? 'JPG' : exportFormat === 'webp' ? 'WebP' : 'PNG';

  const openExport = () => {
    setExportSize(settings.quality);
    setExportOpen(true);
  };

  const handleExportSubmit = async () => {
    const saved = await onExport(previewTime(), {
      format: exportFormat,
      size: exportSize,
      quality: exportQuality,
    });
    if (saved) setExportOpen(false);
  };

  return (
    <div className="page studio-page">
      <header className="studio-head">
        <div className="studio-title">
          <span className="eyebrow">
            <SlidersHorizontal size={13} aria-hidden="true" />
            STUDIO
          </span>
          <div className="name-row">
            <input
              className="scene-name-input"
              value={draft.name}
              onChange={(event) =>
                onUpdate((scene) => ({ ...scene, name: event.target.value.slice(0, 80) }))
              }
              onBlur={() => {
                if (!draft.name.trim()) {
                  onUpdate((scene) => ({ ...scene, name: 'Untitled scene' }));
                }
              }}
              aria-label="Scene name"
              placeholder="Scene name"
              maxLength={80}
              spellCheck={false}
            />
            {dirty ? (
              <span className="status-pill status-unsaved">
                <span className="status-dot" aria-hidden="true" />
                Unsaved changes
              </span>
            ) : savedId ? (
              <span className="status-pill status-saved">
                <Check size={12} aria-hidden="true" />
                Saved
              </span>
            ) : (
              <span className="status-pill status-draft">Draft</span>
            )}
          </div>
        </div>
        <div className="studio-actions">
          {dirty && baseline ? (
            <button type="button" className="btn btn-ghost" onClick={onReset} title="Reset changes">
              <RotateCcw size={15} aria-hidden="true" />
              Reset
            </button>
          ) : null}
          {canFeature ? (
            <label
              className="share-feature"
              title="Show this wallpaper on the main page for everyone"
            >
              <input
                type="checkbox"
                checked={featureOnMain}
                onChange={(event) => setFeatureOnMain(event.target.checked)}
              />
              Main page
            </label>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleShare()}
            disabled={sharing}
            title="Share this scene in the Community"
          >
            {sharing ? (
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
            ) : (
              <Share2 size={15} aria-hidden="true" />
            )}
            {sharing ? 'Sharing…' : 'Share'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={openExport}
            disabled={exporting}
            title="Export a PNG, JPG or WebP image"
          >
            {exporting ? (
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
            ) : (
              <Download size={15} aria-hidden="true" />
            )}
            {exporting ? 'Exporting…' : 'Export'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSave}
            disabled={saveDisabled}
          >
            {savedId && !dirty ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <Save size={15} aria-hidden="true" />
            )}
            {saveLabel}
          </button>
        </div>
      </header>

      <div className="studio-grid">
        <div className="stage-col">
          <div className="stage-card">
            <SceneCanvas
              key={draftKey}
              ref={previewRef}
              scene={draft}
              assetUrls={assetUrls}
              playing={playing}
              fps={60}
              renderWidth={1280}
              aspect={16 / 9}
              initialTime={4.2}
              className="stage-canvas"
              ariaLabel={`${draft.name || 'Scene'} animated preview`}
            />
            <div className="stage-topbar">
              <span className="stage-live">
                <span className="status-dot" aria-hidden="true" />
                {draft.animated === false ? 'STILL PREVIEW' : 'LIVE PREVIEW'}
              </span>
              <span className="stage-res">16:9</span>
            </div>
            <div className="stage-controls">
              <button
                type="button"
                className="stage-play"
                onClick={() => setPlaying((current) => !current)}
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                title={playing ? 'Pause preview' : 'Play preview'}
              >
                {playing ? (
                  <Pause size={15} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={15} fill="currentColor" aria-hidden="true" />
                )}
              </button>
              <span className="stage-caption">
                {playing ? 'Animating' : 'Paused'} · preview uses the same engine as your desktop
              </span>
            </div>
          </div>

          <section className="apply-panel" aria-label="Put it on your desktop">
            <div className="apply-top">
              <div className="apply-copy">
                <h2>Put it on your desktop</h2>
                <p>
                  {mode === 'live'
                    ? 'Plays as an animated desktop on your primary display. Keep the app open while it runs.'
                    : 'Saves a crisp PNG at the selected size and sets it as your desktop background.'}
                </p>
              </div>
              <div className="mode-switch" role="group" aria-label="Wallpaper mode">
                <button
                  type="button"
                  className={mode === 'live' ? 'is-active' : ''}
                  aria-pressed={mode === 'live'}
                  onClick={() => void updateSettings({ mode: 'live' })}
                >
                  <MonitorPlay size={15} aria-hidden="true" />
                  Live desktop
                </button>
                <button
                  type="button"
                  className={mode === 'still' ? 'is-active' : ''}
                  aria-pressed={mode === 'still'}
                  onClick={() => void updateSettings({ mode: 'still' })}
                >
                  <ImageIcon size={15} aria-hidden="true" />
                  Still image
                </button>
              </div>
            </div>
            <div className="apply-bottom">
              <SelectField
                label="Still image & export size"
                value={String(settings.quality)}
                onChange={(value) =>
                  void updateSettings({ quality: Number(value) as Quality })
                }
              >
                {([1080, 1440, 2160] as Quality[]).map((quality) => (
                  <option key={quality} value={quality}>
                    {QUALITY_LABELS[quality]}
                  </option>
                ))}
              </SelectField>
              <button
                type="button"
                className="btn btn-primary btn-lg apply-btn"
                onClick={() => onApply(previewTime())}
                disabled={applying}
              >
                {applying ? (
                  <LoaderCircle size={17} className="spin" aria-hidden="true" />
                ) : mode === 'live' ? (
                  <MonitorPlay size={17} aria-hidden="true" />
                ) : (
                  <ImageIcon size={17} aria-hidden="true" />
                )}
                {applying
                  ? 'Setting wallpaper…'
                  : mode === 'live'
                    ? 'Start live desktop'
                    : 'Set still wallpaper'}
              </button>
            </div>
            {!isDesktopApp ? (
              <p className="apply-note">
                <Info size={14} aria-hidden="true" />
                Browser preview downloads a PNG instead. Use the desktop app to set your real
                wallpaper.
              </p>
            ) : null}
          </section>
        </div>

        <aside className="inspector" aria-label="Scene settings">
          <section className="inspector-section">
            <div className="section-head">
              <h3>
                <Palette size={15} aria-hidden="true" />
                Backdrop
              </h3>
            </div>
            <div className="color-row">
              {(['Base', 'Glow', 'Accent'] as const).map((label, index) => (
                <label className="color-field" key={label}>
                  <span className="color-chip" style={{ backgroundColor: draft.colors[index] }}>
                    <input
                      type="color"
                      value={draft.colors[index]}
                      onChange={(event) => setColor(index, event.target.value)}
                      aria-label={`${label} color`}
                    />
                  </span>
                  <span className="color-meta">
                    <em>{label}</em>
                    <code>{draft.colors[index].toUpperCase()}</code>
                  </span>
                </label>
              ))}
            </div>

            <div className="palette-row">
              <span className="mini-label">Palettes</span>
              <div className="palette-list">
                {PALETTES.map((palette) => {
                  const active = palette.colors.every(
                    (color, index) => color.toLowerCase() === draft.colors[index].toLowerCase(),
                  );
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      className={`palette-btn${active ? ' is-active' : ''}`}
                      title={palette.name}
                      aria-label={`Use ${palette.name} palette`}
                      aria-pressed={active}
                      onClick={() => applyPalette(palette.colors)}
                    >
                      {palette.colors.map((color) => (
                        <span key={color} style={{ backgroundColor: color }} />
                      ))}
                    </button>
                  );
                })}
              </div>
            </div>

            <SelectField
              label="Scene style"
              value={draft.style}
              onChange={(value) =>
                onUpdate((scene) => ({ ...scene, style: value as SceneStyle }))
              }
            >
              {SCENE_STYLES.map((style) => (
                <option key={style} value={style}>
                  {SCENE_STYLE_LABELS[style]}
                </option>
              ))}
            </SelectField>

            <Slider
              label="Gradient angle"
              value={draft.angle}
              min={0}
              max={360}
              step={1}
              onChange={(value) => onUpdate((scene) => ({ ...scene, angle: value }))}
              format={(value) => `${Math.round(value)}°`}
            />
          </section>

          <section className="inspector-section">
            <div className="section-head">
              <h3>
                <ImageIcon size={15} aria-hidden="true" />
                Image layer
              </h3>
              {draft.image ? (
                <button type="button" className="text-btn danger" onClick={removeImage}>
                  Remove
                </button>
              ) : null}
            </div>

            {draft.image && currentAsset ? (
              <div className="image-layer">
                <div className="image-chip">
                  <img src={currentAsset.dataUrl} alt="" draggable={false} />
                  <div>
                    <strong title={currentAsset.name}>{currentAsset.name}</strong>
                    <span>
                      {currentAsset.width} × {currentAsset.height}
                    </span>
                  </div>
                </div>
                <div className="fit-row">
                  <span className="mini-label">Fit</span>
                  <div className="mini-seg" role="group" aria-label="Image fit">
                    <button
                      type="button"
                      className={draft.image.fit === 'cover' ? 'is-active' : ''}
                      aria-pressed={draft.image.fit === 'cover'}
                      onClick={() => setImage({ fit: 'cover' })}
                    >
                      Cover
                    </button>
                    <button
                      type="button"
                      className={draft.image.fit === 'contain' ? 'is-active' : ''}
                      aria-pressed={draft.image.fit === 'contain'}
                      onClick={() => setImage({ fit: 'contain' })}
                    >
                      Contain
                    </button>
                  </div>
                </div>
                <Slider
                  label="Dim"
                  value={draft.image.dim}
                  min={0}
                  max={0.85}
                  step={0.01}
                  onChange={(value) => setImage({ dim: value })}
                  format={percent}
                />
                <Slider
                  label="Soften"
                  value={draft.image.blur}
                  min={0}
                  max={24}
                  step={1}
                  onChange={(value) => setImage({ blur: value })}
                  format={(value) => `${Math.round(value)} px`}
                />
                <div className="image-layer-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openImagePicker}
                    disabled={uploadingImage}
                  >
                    {uploadingImage ? (
                      <LoaderCircle size={14} className="spin" aria-hidden="true" />
                    ) : (
                      <Upload size={14} aria-hidden="true" />
                    )}
                    Replace
                  </button>
                  {assets.length > 1 ? (
                    <SelectField
                      value=""
                      onChange={pickExistingImage}
                      ariaLabel="Choose another image from your library"
                    >
                      <option value="">Choose from library…</option>
                      {assets.map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.name}
                        </option>
                      ))}
                    </SelectField>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="image-empty">
                {draft.image && !currentAsset ? (
                  <p className="missing-note">The selected image is no longer in your library.</p>
                ) : null}
                <div className="image-empty-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openImagePicker}
                    disabled={uploadingImage}
                  >
                    {uploadingImage ? (
                      <LoaderCircle size={14} className="spin" aria-hidden="true" />
                    ) : (
                      <ImagePlus size={14} aria-hidden="true" />
                    )}
                    Upload image
                  </button>
                </div>
                {assets.length > 0 ? (
                  <SelectField
                    value=""
                    onChange={pickExistingImage}
                    ariaLabel="Choose an image from your library"
                  >
                    <option value="">Or choose from library…</option>
                    {assets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.name}
                      </option>
                    ))}
                  </SelectField>
                ) : (
                  <p className="hint">
                    Add a photo or illustration as the base. Motion layers can sit on top.
                  </p>
                )}
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              className="visually-hidden"
              accept={ACCEPT_TYPES}
              onChange={handleImageFile}
              tabIndex={-1}
              aria-hidden="true"
            />
          </section>

          <section className="inspector-section">
            <div className="section-head">
              <h3>
                <Sparkles size={15} aria-hidden="true" />
                Motion layers
              </h3>
              <span className="section-count">{layersOn}/4 on</span>
            </div>

            <EffectShell
              icon={<Waves size={16} />}
              title="Aurora waves"
              description="Flowing ribbons of light"
              enabled={draft.effects.waves.enabled}
              onToggle={(enabled) => setWaves({ enabled })}
            >
              <Slider
                label="Flow strength"
                value={draft.effects.waves.intensity}
                min={0.1}
                max={1}
                step={0.01}
                onChange={(value) => setWaves({ intensity: value })}
                format={percent}
              />
              <Slider
                label="Opacity"
                value={draft.effects.waves.opacity}
                min={0.05}
                max={1}
                step={0.01}
                onChange={(value) => setWaves({ opacity: value })}
                format={percent}
              />
            </EffectShell>

            <EffectShell
              icon={<Orbit size={16} />}
              title="Glow orbs"
              description="Soft drifting light pools"
              enabled={draft.effects.orbs.enabled}
              onToggle={(enabled) => setOrbs({ enabled })}
            >
              <Slider
                label="Count"
                value={draft.effects.orbs.count}
                min={2}
                max={12}
                step={1}
                onChange={(value) => setOrbs({ count: value })}
                format={(value) => `${Math.round(value)}`}
              />
              <Slider
                label="Size"
                value={draft.effects.orbs.size}
                min={0.4}
                max={1.6}
                step={0.05}
                onChange={(value) => setOrbs({ size: value })}
                format={percent}
              />
              <Slider
                label="Opacity"
                value={draft.effects.orbs.opacity}
                min={0.05}
                max={1}
                step={0.01}
                onChange={(value) => setOrbs({ opacity: value })}
                format={percent}
              />
            </EffectShell>

            <EffectShell
              icon={<Sparkles size={16} />}
              title="Particles"
              description="Floating sparkles and stars"
              enabled={draft.effects.particles.enabled}
              onToggle={(enabled) => setParticles({ enabled })}
            >
              <Slider
                label="Count"
                value={draft.effects.particles.count}
                min={20}
                max={280}
                step={5}
                onChange={(value) => setParticles({ count: value })}
                format={(value) => `${Math.round(value)}`}
              />
              <Slider
                label="Size"
                value={draft.effects.particles.size}
                min={0.3}
                max={2}
                step={0.05}
                onChange={(value) => setParticles({ size: value })}
                format={percent}
              />
              <Slider
                label="Opacity"
                value={draft.effects.particles.opacity}
                min={0.05}
                max={1}
                step={0.01}
                onChange={(value) => setParticles({ opacity: value })}
                format={percent}
              />
            </EffectShell>

            <EffectShell
              icon={<Grid3X3 size={16} />}
              title="Retro grid"
              description="A neon horizon in perspective"
              enabled={draft.effects.grid.enabled}
              onToggle={(enabled) => setGrid({ enabled })}
            >
              <Slider
                label="Horizon position"
                value={draft.effects.grid.horizon}
                min={0.35}
                max={0.8}
                step={0.01}
                onChange={(value) => setGrid({ horizon: value })}
                format={percent}
              />
              <Slider
                label="Glow"
                value={draft.effects.grid.glow}
                min={0}
                max={1}
                step={0.01}
                onChange={(value) => setGrid({ glow: value })}
                format={percent}
              />
              <Slider
                label="Opacity"
                value={draft.effects.grid.opacity}
                min={0.05}
                max={1}
                step={0.01}
                onChange={(value) => setGrid({ opacity: value })}
                format={percent}
              />
            </EffectShell>
          </section>

          <section className="inspector-section">
            <div className="section-head">
              <h3>
                <SlidersHorizontal size={15} aria-hidden="true" />
                Finish
              </h3>
            </div>
            <div className="toggle-row">
              <div className="toggle-copy">
                <strong>Animated</strong>
                <span>Off keeps the scene still, like a printed wallpaper.</span>
              </div>
              <Toggle
                checked={draft.animated !== false}
                onChange={(animated) => {
                  onUpdate((scene) => ({ ...scene, animated }));
                  setPlaying(animated);
                }}
                label="Animate scene"
              />
            </div>
            <Slider
              label="Animation speed"
              value={draft.speed}
              min={0.1}
              max={2.5}
              step={0.05}
              onChange={(value) => onUpdate((scene) => ({ ...scene, speed: value }))}
              format={(value) => `${value.toFixed(2)}×`}
            />
            <Slider
              label="Vignette"
              value={draft.vignette}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => onUpdate((scene) => ({ ...scene, vignette: value }))}
              format={percent}
            />
            <Slider
              label="Film grain"
              value={draft.grain}
              min={0}
              max={0.3}
              step={0.005}
              onChange={(value) => onUpdate((scene) => ({ ...scene, grain: value }))}
              format={(value) => `${(value * 100).toFixed(1)}%`}
            />
          </section>
        </aside>
      </div>

      {exportOpen ? (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !exporting) setExportOpen(false);
          }}
        >
          <div
            className="modal-panel export-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby={exportTitleId}
          >
            <div className="modal-top">
              <span className="modal-icon export-icon" aria-hidden="true">
                <Download size={18} />
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setExportOpen(false)}
                aria-label="Close export dialog"
                disabled={exporting}
              >
                <X size={16} />
              </button>
            </div>
            <h2 id={exportTitleId}>Export wallpaper</h2>
            <p>
              Save a still frame of this scene. PNG keeps every pixel. JPG and WebP make smaller
              files.
            </p>
            <div className="export-options">
              <div className="export-field">
                <span className="select-label">Format</span>
                <div className="mode-switch export-switch" role="group" aria-label="Export format">
                  {(['png', 'jpeg', 'webp'] as ExportFormat[]).map((format) => (
                    <button
                      key={format}
                      type="button"
                      className={exportFormat === format ? 'is-active' : ''}
                      aria-pressed={exportFormat === format}
                      onClick={() => setExportFormat(format)}
                    >
                      {format === 'jpeg' ? 'JPG' : format === 'webp' ? 'WebP' : 'PNG'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="export-field">
                <span className="select-label">Size</span>
                <div className="mode-switch export-switch" role="group" aria-label="Export size">
                  {([1080, 1440, 2160] as Quality[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={exportSize === size ? 'is-active' : ''}
                      aria-pressed={exportSize === size}
                      onClick={() => setExportSize(size)}
                    >
                      {QUALITY_LABELS[size]}
                    </button>
                  ))}
                </div>
              </div>
              {exportFormat !== 'png' ? (
                <Slider
                  label="Image quality"
                  value={exportQuality}
                  min={0.6}
                  max={1}
                  step={0.01}
                  onChange={setExportQuality}
                  format={(value) => `${Math.round(value * 100)}%`}
                />
              ) : null}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setExportOpen(false)}
                disabled={exporting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleExportSubmit()}
                disabled={exporting}
              >
                {exporting ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Download size={15} aria-hidden="true" />
                )}
                {exporting ? 'Preparing…' : `Download ${exportLabel}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
