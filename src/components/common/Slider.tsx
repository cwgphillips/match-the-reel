import { useId, type ChangeEvent } from 'react';
import { X } from 'lucide-react';
import type { NumericRange } from '../../types/models';

export interface SliderProps {
  id: string;
  label: string;
  minBound: number;
  maxBound: number;
  step?: number;
  value: NumericRange;
  onChange: (range: NumericRange) => void;
  unit?: string;
  formatValue?: (val: number) => string;
  disabled?: boolean;
}

const clampValue = (val: number, min: number, max: number): number =>
  Math.min(Math.max(val, min), max);

const roundToStep = (val: number, step: number): number => {
  if (!Number.isFinite(step) || step <= 0) {
    return val;
  }
  const decimals = (step.toString().split('.')[1] ?? '').length;
  return Number(val.toFixed(decimals));
};

export default function Slider({
  id,
  label,
  minBound,
  maxBound,
  step = 1,
  value,
  onChange,
  unit,
  formatValue,
  disabled = false,
}: SliderProps) {
  const generatedId = useId();
  const minInputId = `${id}-min-input-${generatedId}`;
  const maxInputId = `${id}-max-input-${generatedId}`;
  const minRangeId = `${id}-min-range-${generatedId}`;
  const maxRangeId = `${id}-max-range-${generatedId}`;

  const hasMin = typeof value.min === 'number' && Number.isFinite(value.min);
  const hasMax = typeof value.max === 'number' && Number.isFinite(value.max);

  const effectiveMin = hasMin ? clampValue(value.min as number, minBound, maxBound) : minBound;
  const effectiveMax = hasMax ? clampValue(value.max as number, minBound, maxBound) : maxBound;

  const displayValue = (val: number): string => {
    if (formatValue) {
      return formatValue(val);
    }
    return unit ? `${val} ${unit}` : String(val);
  };

  const summaryText = (() => {
    if (hasMin && hasMax) {
      return `${displayValue(effectiveMin)} – ${displayValue(effectiveMax)}`;
    }
    if (hasMin) {
      return `From ${displayValue(effectiveMin)}`;
    }
    if (hasMax) {
      return `Up to ${displayValue(effectiveMax)}`;
    }
    return 'Any';
  })();

  const updateMin = (rawNumber: number) => {
    const upperLimit = hasMax ? effectiveMax : maxBound;
    const clamped = roundToStep(clampValue(rawNumber, minBound, upperLimit), step);
    onChange({
      ...(hasMax ? { max: effectiveMax } : {}),
      min: clamped,
    });
  };

  const updateMax = (rawNumber: number) => {
    const lowerLimit = hasMin ? effectiveMin : minBound;
    const clamped = roundToStep(clampValue(rawNumber, lowerLimit, maxBound), step);
    onChange({
      ...(hasMin ? { min: effectiveMin } : {}),
      max: clamped,
    });
  };

  const clearMin = () => {
    if (!hasMin) {
      return;
    }
    onChange(hasMax ? { max: effectiveMax } : {});
  };

  const clearMax = () => {
    if (!hasMax) {
      return;
    }
    onChange(hasMin ? { min: effectiveMin } : {});
  };

  const clearBoth = () => {
    if (!hasMin && !hasMax) {
      return;
    }
    onChange({});
  };

  const handleMinNumberChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value.trim();
    if (raw === '') {
      clearMin();
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      updateMin(parsed);
    }
  };

  const handleMaxNumberChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value.trim();
    if (raw === '') {
      clearMax();
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      updateMax(parsed);
    }
  };

  const span = Math.max(maxBound - minBound, 1);
  const leftPercent = ((effectiveMin - minBound) / span) * 100;
  const rightPercent = ((effectiveMax - minBound) / span) * 100;

  return (
    <fieldset
      disabled={disabled}
      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <legend className="text-sm font-medium text-slate-800">{label}</legend>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-full px-2 py-0.5">
            {summaryText}
          </span>
          {(hasMin || hasMax) && (
            <button
              type="button"
              onClick={clearBoth}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Visual track + dual range controls */}
      <div className="space-y-2">
        <div className="relative h-2 rounded-full bg-slate-200">
          <div
            className="absolute top-0 bottom-0 rounded-full bg-indigo-600"
            style={{
              left: `${leftPercent}%`,
              width: `${Math.max(0, rightPercent - leftPercent)}%`,
            }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={minRangeId}
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Min slider
            </label>
            <input
              id={minRangeId}
              type="range"
              min={minBound}
              max={maxBound}
              step={step}
              value={effectiveMin}
              aria-label={`${label} minimum slider`}
              aria-valuemin={minBound}
              aria-valuemax={hasMax ? effectiveMax : maxBound}
              aria-valuenow={effectiveMin}
              onChange={(event) => updateMin(Number(event.target.value))}
              className="w-full accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label
              htmlFor={maxRangeId}
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Max slider
            </label>
            <input
              id={maxRangeId}
              type="range"
              min={minBound}
              max={maxBound}
              step={step}
              value={effectiveMax}
              aria-label={`${label} maximum slider`}
              aria-valuemin={hasMin ? effectiveMin : minBound}
              aria-valuemax={maxBound}
              aria-valuenow={effectiveMax}
              onChange={(event) => updateMax(Number(event.target.value))}
              className="w-full accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
            />
          </div>
        </div>
      </div>

      {/* Synced numeric inputs with independent clear triggers */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={minInputId}
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Min {unit ? `(${unit})` : ''}
          </label>
          <div className="relative flex items-center">
            <input
              id={minInputId}
              type="number"
              min={minBound}
              max={hasMax ? effectiveMax : maxBound}
              step={step}
              value={hasMin ? String(value.min) : ''}
              placeholder="No min"
              aria-label={`${label} minimum`}
              onChange={handleMinNumberChange}
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-2.5 pr-7 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {hasMin && (
              <button
                type="button"
                onClick={clearMin}
                aria-label={`Clear ${label} minimum`}
                className="absolute right-1.5 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor={maxInputId}
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Max {unit ? `(${unit})` : ''}
          </label>
          <div className="relative flex items-center">
            <input
              id={maxInputId}
              type="number"
              min={hasMin ? effectiveMin : minBound}
              max={maxBound}
              step={step}
              value={hasMax ? String(value.max) : ''}
              placeholder="No max"
              aria-label={`${label} maximum`}
              onChange={handleMaxNumberChange}
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-2.5 pr-7 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {hasMax && (
              <button
                type="button"
                onClick={clearMax}
                aria-label={`Clear ${label} maximum`}
                className="absolute right-1.5 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </fieldset>
  );
}