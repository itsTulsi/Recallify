'use client';

import type { DateFilterValue } from '@recallify/shared';
import { useState } from 'react';
import { Calendar, X } from 'lucide-react';

export const EMPTY_DATE_FILTER: DateFilterValue = {
  mode: 'all',
  date: '',
  fromDate: '',
  toDate: '',
};

function toLocalYmd(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDateFilterActive(filter: DateFilterValue): boolean {
  if (filter.mode === 'single') return Boolean(filter.date);
  if (filter.mode === 'range') return Boolean(filter.fromDate || filter.toDate);
  return false;
}

export function formatDateFilterLabel(filter: DateFilterValue): string {
  if (filter.mode === 'single' && filter.date) return filter.date;
  if (filter.mode === 'range' && (filter.fromDate || filter.toDate)) {
    if (filter.fromDate && filter.toDate) return `${filter.fromDate} → ${filter.toDate}`;
    if (filter.fromDate) return `From ${filter.fromDate}`;
    return `Until ${filter.toDate}`;
  }
  return 'Date';
}

interface ButtonProps {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
  onToggleExpand: () => void;
}

export function DateFilterButton({ value, onChange, onToggleExpand }: ButtonProps) {
  const active = isDateFilterActive(value);
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={onToggleExpand}
        title="Filter by date or between two dates"
        className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition ${
          active
            ? 'border-navy bg-navy font-semibold text-white'
            : 'border-slate-300 bg-white text-ink hover:border-accent'
        }`}
      >
        <Calendar className="h-4 w-4" />
        <span>{formatDateFilterLabel(value)}</span>
      </button>
      {active && (
        <button
          type="button"
          onClick={() => onChange(EMPTY_DATE_FILTER)}
          title="Clear date filter"
          className="rounded-md p-1 text-muted transition hover:bg-slate-200 hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function DateFilterPanel({
  value,
  onChange,
  embedded = false,
}: {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
  /** Drop the outer border/padding when the panel sits inside a popover. */
  embedded?: boolean;
}) {
  const today = toLocalYmd(new Date());

  function applyLastDays(days: number) {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    onChange({ mode: 'range', date: '', fromDate: toLocalYmd(start), toDate: toLocalYmd(end) });
  }

  const input =
    'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none';
  const preset =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-ink transition hover:border-accent hover:text-accent';

  return (
    <div
      className={`space-y-3 text-sm text-ink ${embedded ? '' : 'border-b border-line bg-white px-4 py-3'}`}
    >
      <div className="inline-flex rounded-lg bg-canvas p-0.5">
        {(
          [
            ['single', 'Single day'],
            ['range', 'Between dates'],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() =>
              onChange(
                mode === 'single'
                  ? { ...value, mode, date: value.date || today }
                  : { ...value, mode }
              )
            }
            className={`rounded-md px-3 py-1 text-xs font-medium transition ${
              value.mode === mode ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {value.mode === 'single' && (
        <input
          type="date"
          value={value.date}
          onChange={(e) => onChange({ ...value, mode: 'single', date: e.target.value })}
          className={input}
        />
      )}

      {value.mode === 'range' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-medium text-muted">
            From
            <input
              type="date"
              value={value.fromDate}
              max={value.toDate || undefined}
              onChange={(e) => onChange({ ...value, mode: 'range', fromDate: e.target.value })}
              className={`${input} mt-1`}
            />
          </label>
          <label className="text-xs font-medium text-muted">
            To
            <input
              type="date"
              value={value.toDate}
              min={value.fromDate || undefined}
              onChange={(e) => onChange({ ...value, mode: 'range', toDate: e.target.value })}
              className={`${input} mt-1`}
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange({ mode: 'single', date: today, fromDate: '', toDate: '' })}
          className={preset}
        >
          Today
        </button>
        <button type="button" onClick={() => applyLastDays(7)} className={preset}>
          Last 7 days
        </button>
        <button type="button" onClick={() => applyLastDays(30)} className={preset}>
          Last 30 days
        </button>
        {isDateFilterActive(value) && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_DATE_FILTER)}
            className="ml-auto text-xs font-medium text-muted hover:text-ink"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** Date button with a floating panel, for list and gallery toolbars. */
export function DateFilterPopover({
  value,
  onChange,
  align = 'right',
}: {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <DateFilterButton value={value} onChange={onChange} onToggleExpand={() => setOpen((v) => !v)} />
      {open && (
        <>
          <button
            type="button"
            aria-label="Close date filter"
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            className={`absolute top-full z-40 mt-2 w-72 rounded-2xl border border-line bg-white p-4 shadow-xl ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <DateFilterPanel embedded value={value} onChange={onChange} />
          </div>
        </>
      )}
    </div>
  );
}
