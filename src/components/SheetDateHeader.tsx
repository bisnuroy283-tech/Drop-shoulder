import React, { useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  BengaliModeToggle,
  BengaliPhoneticSuggestions,
} from './BengaliPhoneticHelper';
import { convertCompletedLatinWords } from '../utils/bengaliTransliteration';
import type { TranslationStrings } from '../i18n/translations';
import type { Language } from '../types/ledger';
import {
  formatSheetDateParts,
  getTodayIsoDate,
  shiftIsoDate,
} from '../utils/ledger';

interface SheetDateHeaderProps {
  title: string;
  sheetDate: string;
  lang: Language;
  onTitleChange: (nextTitle: string) => void;
  onDateChange: (nextDate: string) => void;
  t: TranslationStrings;
}

export const SheetDateHeader: React.FC<SheetDateHeaderProps> = ({
  title,
  sheetDate,
  lang,
  onTitleChange,
  onDateChange,
  t,
}) => {
  const [bnPhonetic, setBnPhonetic] = useState(lang === 'bn');
  const parts = formatSheetDateParts(sheetDate, lang);
  const todayIso = getTodayIsoDate();
  const isToday = parts.isoDate === todayIso;

  return (
    <section
      aria-label={t.sheetDateLabel}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl sm:rounded-2xl p-3 sm:p-5 space-y-2 sm:space-y-3 transition-colors"
    >
      {/* Print-only Summary */}
      <div className="print-only pb-3 border-b border-slate-300 space-y-1">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-bold text-slate-900">
            {title || parts.fullText}
          </h2>
          <p className="text-sm text-slate-700">{parts.fullText}</p>
        </div>
        <div className="text-xs text-slate-600 tabular-nums">
          {parts.year} · {parts.month} · {parts.day} · {parts.weekday}
        </div>
      </div>

      {/* Automatic Date Detection & Day Switcher */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <div className="text-sm sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            {parts.fullText}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              {t.dayLabel}:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {parts.day}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.monthLabel}:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {parts.month}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.yearLabel}:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {parts.year}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.weekdayLabel}:{' '}
              <strong className="font-semibold text-orange-700 dark:text-orange-400">
                {parts.weekday}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onDateChange(shiftIsoDate(parts.isoDate, -1))}
            aria-label={t.prevDay}
            title={t.prevDay}
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>

          <div className="relative flex items-center">
            <Calendar
              className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 dark:text-slate-500 pointer-events-none absolute left-2.5 sm:left-3"
              aria-hidden="true"
            />
            <input
              id="sheet-date-input"
              type="date"
              value={parts.isoDate}
              aria-label={t.sheetDateLabel}
              onChange={(e) => {
                if (e.target.value) onDateChange(e.target.value);
              }}
              className="h-9 sm:h-11 pl-8 sm:pl-9 pr-2 sm:pr-2.5 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950 font-mono tabular-nums text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors cursor-pointer dark:[color-scheme:dark]"
            />
          </div>

          <button
            type="button"
            onClick={() => onDateChange(shiftIsoDate(parts.isoDate, 1))}
            aria-label={t.nextDay}
            title={t.nextDay}
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>

          {!isToday && (
            <button
              type="button"
              onClick={() => onDateChange(todayIso)}
              className="h-9 sm:h-11 px-2.5 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.todayLabel}
            </button>
          )}
        </div>
      </div>

      {/* Sheet Title */}
      <div className="no-print pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label
            htmlFor="sheet-title-input"
            className="block text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            {t.sheetTitleLabel}
          </label>
          <BengaliModeToggle
            enabled={bnPhonetic}
            onToggle={() => setBnPhonetic((prev) => !prev)}
            compact
          />
        </div>
        <input
          id="sheet-title-input"
          type="text"
          inputMode="text"
          maxLength={120}
          value={title}
          onInput={(e) => {
            const v = e.currentTarget.value;
            onTitleChange(bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
          }}
          onCompositionEnd={(e) => onTitleChange(e.currentTarget.value)}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder={t.sheetTitlePlaceholder}
          className="w-full h-9 sm:h-11 px-2.5 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors"
        />
        <BengaliPhoneticSuggestions
          value={title}
          enabled={bnPhonetic}
          onApply={onTitleChange}
        />
      </div>
    </section>
  );
};
