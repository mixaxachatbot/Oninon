import { useId, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { clamp } from '../lib/color';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  disabled?: boolean;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
  disabled = false,
}: SliderProps) {
  const id = useId();
  const safeValue = Number.isFinite(value) ? clamp(value, min, max) : min;
  const percent = max > min ? ((safeValue - min) / (max - min)) * 100 : 0;
  const style = { '--fill': `${clamp(percent, 0, 100).toFixed(2)}%` } as CSSProperties;
  return (
    <div className={`slider-field${disabled ? ' is-disabled' : ''}`}>
      <div className="slider-head">
        <label htmlFor={id}>{label}</label>
        <span className="slider-value">{format ? format(safeValue) : String(safeValue)}</span>
      </div>
      <input
        id={id}
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={safeValue}
        style={style}
        onChange={(event) => onChange(Number(event.target.value))}
        disabled={disabled}
      />
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

export function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch${checked ? ' is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" aria-hidden="true" />
    </button>
  );
}

interface SelectFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  ariaLabel?: string;
  id?: string;
}

export function SelectField({ label, value, onChange, children, ariaLabel, id }: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  return (
    <div className="select-field">
      {label ? (
        <label className="select-label" htmlFor={selectId}>
          {label}
        </label>
      ) : null}
      <div className="select-wrap">
        <select
          id={selectId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label ? undefined : ariaLabel}
        >
          {children}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
    </div>
  );
}
