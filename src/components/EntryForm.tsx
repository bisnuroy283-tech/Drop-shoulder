import React, { useMemo, useRef, useState } from 'react';
import { Keyboard, Plus, SlidersHorizontal } from 'lucide-react';
import type { TranslationStrings } from '../i18n/translations';
import {
  calculateAmount,
  calculateBricks,
  formatCleanNumber,
  normalizeNumericInput,
} from '../utils/ledger';
import { NumberWheelPicker } from './NumberWheelPicker';
import { BengaliSoftKeyboard } from './BengaliSoftKeyboard';

interface EntryFormProps {
  rate: number;
  existingNames: string[];
  onAddEntry: (name: string, qty1: number, qty2: number) => Promise<void> | void;
  t: TranslationStrings;
}

export const EntryForm: React.FC<EntryFormProps> = ({
  rate,
  existingNames,
  onAddEntry,
  t,
}) => {
  const [name, setName] = useState('');
  const [qty1Raw, setQty1Raw] = useState('12');
  const [qty2Raw, setQty2Raw] = useState('25');
  const [inputMode, setInputMode] = useState<'wheel' | 'keypad'>('wheel');
  const [keepName, setKeepName] = useState(true);
  const [keepNumbers, setKeepNumbers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showBnKeyboard, setShowBnKeyboard] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const qty1InputRef = useRef<HTMLInputElement>(null);

  const wheelQty1 = useMemo(() => {
    const n = Number(qty1Raw);
    return Number.isFinite(n) && n > 0 ? n : 12;
  }, [qty1Raw]);

  const wheelQty2 = useMemo(() => {
    const n = Number(qty2Raw);
    return Number.isFinite(n) && n > 0 ? n : 25;
  }, [qty2Raw]);

  const preview = useMemo(() => {
    const q1 = Number(qty1Raw);
    const q2 = Number(qty2Raw);
    if (!(Number.isFinite(q1) && q1 > 0 && Number.isFinite(q2) && q2 > 0)) {
      return null;
    }
    const bricks = calculateBricks(q1, q2);
    const amount = calculateAmount(bricks, rate);
    return { q1, q2, bricks, amount };
  }, [qty1Raw, qty2Raw, rate]);

  const handleSelectSavedName = (savedName: string) => {
    setName(savedName);
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanName = name.trim();
    const q1 = Number(qty1Raw);
    const q2 = Number(qty2Raw);

    if (!cleanName) {
      setError(t.validationName);
      nameInputRef.current?.focus();
      return;
    }
    if (!(Number.isFinite(q1) && q1 > 0 && q1 <= 1000000 && Number.isFinite(q2) && q2 > 0 && q2 <= 1000000)) {
      setError(t.validationNumbers);
      if (inputMode === 'keypad') qty1InputRef.current?.focus();
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onAddEntry(cleanName, q1, q2);

      if (!keepName) {
        setName('');
      }
      if (!keepNumbers) {
        setQty1Raw('');
        setQty2Raw('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label={t.formHeading}
      className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 transition-colors"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.formHeading}
          </h2>
          <div
            role="group"
            aria-label="Input Mode"
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0"
          >
            <button
              type="button"
              onClick={() => setInputMode('wheel')}
              aria-pressed={inputMode === 'wheel'}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                inputMode === 'wheel'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.wheelModeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('keypad')}
              aria-pressed={inputMode === 'keypad'}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                inputMode === 'keypad'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.keypadModeLabel}</span>
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="entry-name-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {t.nameLabel}
            </label>
            <button
              type="button"
              onClick={() => setShowBnKeyboard((prev) => !prev)}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                showBnKeyboard
                  ? 'bg-orange-600 border-orange-600 text-white'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>বাংলা কিবোর্ড</span>
            </button>
          </div>
          <input
            ref={nameInputRef}
            id="entry-name-input"
            type="text"
            inputMode="text"
            lang="bn"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            placeholder={t.namePlaceholder}
            autoComplete="off"
            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors"
          />
          {showBnKeyboard && (
            <BengaliSoftKeyboard
              onInsert={(ch) => {
                setName((prev) => `${prev}${ch}`);
                if (error) setError(null);
              }}
              onBackspace={() => {
                setName((prev) => Array.from(prev).slice(0, -1).join(''));
              }}
              onClose={() => setShowBnKeyboard(false)}
            />
          )}
        </div>

        {existingNames.length > 0 && (
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              {t.quickPickNamesLabel}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {existingNames.slice(0, 12).map((savedName) => {
                const isSelected = name.trim().toLowerCase() === savedName.toLowerCase();
                return (
                  <button
                    key={savedName}
                    type="button"
                    onClick={() => handleSelectSavedName(savedName)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-orange-600 text-white border-slate-900 dark:border-orange-600'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {savedName}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {inputMode === 'wheel' ? (
          <div className="space-y-3">
            <NumberWheelPicker
              qty1={wheelQty1}
              qty2={wheelQty2}
              onChangeQty1={(val) => {
                setQty1Raw(formatCleanNumber(val).replace(/,/g, ''));
                if (error) setError(null);
              }}
              onChangeQty2={(val) => {
                setQty2Raw(formatCleanNumber(val).replace(/,/g, ''));
                if (error) setError(null);
              }}
              t={t}
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 active:scale-[0.99] disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.addButton}</span>
              {preview && (
                <span className="font-mono tabular-nums text-xs opacity-90">
                  ({formatCleanNumber(preview.q1)} × {formatCleanNumber(preview.q2)} ={' '}
                  {formatCleanNumber(preview.bricks)})
                </span>
              )}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_auto_1fr_auto] gap-2 sm:gap-3 items-end">
            <div>
              <label
                htmlFor="entry-qty1-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                {t.qty1Label}
              </label>
              <input
                ref={qty1InputRef}
                id="entry-qty1-input"
                type="text"
                inputMode="decimal"
                value={qty1Raw}
                onChange={(e) => {
                  setQty1Raw(normalizeNumericInput(e.target.value));
                  if (error) setError(null);
                }}
                placeholder={t.qty1Placeholder}
                autoComplete="off"
                className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors"
              />
            </div>

            <div
              aria-hidden="true"
              className="flex h-11 items-center justify-center text-slate-400 dark:text-slate-500 font-mono text-base select-none"
            >
              ×
            </div>

            <div>
              <label
                htmlFor="entry-qty2-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                {t.qty2Label}
              </label>
              <input
                id="entry-qty2-input"
                type="text"
                inputMode="decimal"
                value={qty2Raw}
                onChange={(e) => {
                  setQty2Raw(normalizeNumericInput(e.target.value));
                  if (error) setError(null);
                }}
                placeholder={t.qty2Placeholder}
                autoComplete="off"
                className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="h-11 px-4 sm:px-5 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 active:scale-[0.99] disabled:opacity-60 transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.addButton}</span>
            </button>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer select-none min-h-[32px]">
              <input
                type="checkbox"
                checked={keepName}
                onChange={(e) => setKeepName(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-orange-600 focus:ring-orange-600 cursor-pointer"
              />
              <span>{t.keepNameToggle}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer select-none min-h-[32px]">
              <input
                type="checkbox"
                checked={keepNumbers}
                onChange={(e) => setKeepNumbers(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-orange-600 focus:ring-orange-600 cursor-pointer"
              />
              <span>{t.keepNumbersToggle}</span>
            </label>
          </div>

          {preview ? (
            <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300 flex items-center gap-2 flex-wrap">
              <span className="font-sans text-slate-500 dark:text-slate-400">
                {t.previewLabel}:
              </span>
              <span>
                {formatCleanNumber(preview.q1)} × {formatCleanNumber(preview.q2)} ={' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatCleanNumber(preview.bricks)}
                </strong>
              </span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                = {formatCleanNumber(preview.amount)} {t.currencyUnit}
              </span>
            </div>
          ) : (
            <p className="text-slate-400 dark:text-slate-500">{t.formulaNote}</p>
          )}
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </form>
    </section>
  );
};
