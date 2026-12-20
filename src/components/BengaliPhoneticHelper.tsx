import React from 'react';
import {
  extractTrailingLatinWord,
  getBengaliSuggestions,
  hasLatinLetters,
  replaceTrailingLatinWord,
  transliterateTextToBengali,
} from '../utils/bengaliTransliteration';

interface BengaliPhoneticSuggestionsProps {
  value: string;
  enabled: boolean;
  onApply: (nextValue: string) => void;
}

/**
 * Shows instant offline English -> Bengali phonetic suggestion pills
 * right underneath any text input when Latin letters are typed.
 */
export const BengaliPhoneticSuggestions: React.FC<BengaliPhoneticSuggestionsProps> = ({
  value,
  enabled,
  onApply,
}) => {
  if (!enabled || !hasLatinLetters(value)) return null;

  const trailingWord = extractTrailingLatinWord(value);
  const fullPhraseBn = transliterateTextToBengali(value);
  const wordSuggestions = trailingWord ? getBengaliSuggestions(trailingWord) : [];

  const pills: Array<{ label: string; applyValue: string }> = [];
  const seen = new Set<string>();

  if (trailingWord) {
    for (const s of wordSuggestions) {
      const applied = replaceTrailingLatinWord(value, s);
      if (!seen.has(applied)) {
        seen.add(applied);
        pills.push({ label: s, applyValue: applied });
      }
    }
  }

  if (fullPhraseBn && fullPhraseBn !== value && !seen.has(fullPhraseBn)) {
    seen.add(fullPhraseBn);
    pills.push({ label: fullPhraseBn, applyValue: fullPhraseBn });
  }

  if (pills.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="বাংলা শব্দ সাজেশন"
      className="no-print mt-1.5 flex flex-wrap items-center gap-1.5"
    >
      <span className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 shrink-0">
        বাংলা:
      </span>
      {pills.map((pill) => (
        <button
          key={pill.applyValue}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onApply(pill.applyValue)}
          className="h-7 px-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/50 border border-orange-300 dark:border-orange-800 text-xs font-bold text-orange-900 dark:text-orange-200 hover:bg-orange-100 dark:hover:bg-orange-900/60 active:scale-95 transition-all cursor-pointer"
        >
          {pill.label}
        </button>
      ))}
    </div>
  );
};

interface BengaliModeToggleProps {
  enabled: boolean;
  onToggle: () => void;
  compact?: boolean;
}

export const BengaliModeToggle: React.FC<BengaliModeToggleProps> = ({
  enabled,
  onToggle,
  compact = false,
}) => (
  <button
    type="button"
    onMouseDown={(e) => e.preventDefault()}
    onClick={onToggle}
    title={
      enabled
        ? 'ইংরেজি অক্ষরে লিখলেই বাংলা হবে (চালু)'
        : 'ইংরেজি থেকে বাংলা রূপান্তর চালু করুন'
    }
    aria-pressed={enabled}
    className={`${
      compact ? 'h-7 px-2 text-[11px]' : 'h-7 px-2.5 text-[11px]'
    } rounded-lg border font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      enabled
        ? 'bg-emerald-600 border-emerald-600 text-white'
        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
    }`}
  >
    <span>{enabled ? 'অ বাংলা' : 'A ENG'}</span>
  </button>
);
