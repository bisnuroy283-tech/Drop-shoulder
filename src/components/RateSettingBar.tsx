import React, { useEffect, useState } from 'react';
import type { TranslationStrings } from '../i18n/translations';
import { formatCleanNumber, normalizeNumericInput } from '../utils/ledger';

interface RateSettingBarProps {
  rate: number;
  onRateChange: (nextRate: number) => void;
  t: TranslationStrings;
}

export const RateSettingBar: React.FC<RateSettingBarProps> = ({
  rate,
  onRateChange,
  t,
}) => {
  const [inputValue, setInputValue] = useState<string>(formatCleanNumber(rate));

  useEffect(() => {
    const parsed = Number(inputValue);
    if (inputValue === '' && rate === 0) return;
    if (!Number.isFinite(parsed) || parsed !== rate) {
      setInputValue(formatCleanNumber(rate));
    }
  }, [rate]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = normalizeNumericInput(e.target.value);
    setInputValue(cleaned);
    if (cleaned === '' || cleaned === '.') {
      onRateChange(0);
      return;
    }
    const num = Number(cleaned);
    if (Number.isFinite(num) && num >= 0 && num <= 1000000) {
      onRateChange(num);
    }
  };

  const handleBlur = () => {
    setInputValue(formatCleanNumber(rate));
  };

  return (
    <section
      aria-label={t.rateSettingLabel}
      className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors"
    >
      <div className="min-w-0">
        <label
          htmlFor="rate-per-thousand-input"
          className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {t.rateSettingLabel}
        </label>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {t.rateHint}
        </p>
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="relative flex items-center">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 text-sm font-mono font-medium text-slate-400 dark:text-slate-500"
          >
            {t.currencyShort}
          </span>
          <input
            id="rate-per-thousand-input"
            type="text"
            inputMode="decimal"
            value={inputValue}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-label={t.rateSettingLabel}
            className="w-32 sm:w-36 h-11 pl-8 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-right font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors"
          />
        </div>
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
          {t.ratePerThousandUnit}
        </span>
      </div>
    </section>
  );
};
