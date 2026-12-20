import React, { useMemo, useRef, useState } from 'react';
import { Delete, Plus, Space, X } from 'lucide-react';
import {
  getBengaliSuggestions,
  transliterateTextToBengali,
} from '../utils/bengaliTransliteration';

interface BengaliSoftKeyboardProps {
  onInsert: (text: string) => void;
  onBackspace: () => void;
  onClose: () => void;
}

type KeyTab = 'phonetic' | 'consonants' | 'vowels' | 'digits';

const CONSONANTS: string[] = [
  'ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ',
  'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন',
  'প', 'ফ', 'ব', 'ভ', 'ম', 'য', 'র', 'ল', 'শ', 'ষ',
  'স', 'হ', 'ড়', 'ঢ়', 'য়', 'ৎ',
];

const VOWELS: string[] = [
  'অ', 'আ', 'ই', 'ঈ', 'উ', 'ঊ', 'ঋ', 'এ', 'ঐ', 'ও', 'ঔ',
  'ং', 'ঃ', 'ঁ', '।', '-', '/',
];

const MATRAS: string[] = ['া', 'ি', 'ী', 'ু', 'ূ', 'ৃ', 'ে', 'ৈ', 'ো', 'ৌ', '্'];

const DIGITS: string[] = ['১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯', '০', '.', ',', '-', ':'];

export const BengaliSoftKeyboard: React.FC<BengaliSoftKeyboardProps> = ({
  onInsert,
  onBackspace,
  onClose,
}) => {
  const [tab, setTab] = useState<KeyTab>('phonetic');
  const [latinDraft, setLatinDraft] = useState('');
  const latinRef = useRef<HTMLInputElement>(null);

  const liveConverted = useMemo(
    () => (latinDraft.trim() ? transliterateTextToBengali(latinDraft) : ''),
    [latinDraft]
  );

  const suggestions = useMemo(() => {
    const trimmed = latinDraft.trim();
    if (!trimmed) return [];
    const list = new Set<string>();
    if (liveConverted) list.add(liveConverted);
    if (!/\s/.test(trimmed)) {
      for (const s of getBengaliSuggestions(trimmed)) {
        list.add(s);
      }
    }
    return Array.from(list).slice(0, 5);
  }, [latinDraft, liveConverted]);

  const applyConverted = (text: string) => {
    if (!text) return;
    onInsert(text);
    setLatinDraft('');
    if (latinRef.current) latinRef.current.value = '';
  };

  const keys = tab === 'consonants' ? CONSONANTS : tab === 'vowels' ? VOWELS : DIGITS;

  return (
    <div
      role="group"
      aria-label="বাংলা কিবোর্ড"
      className="no-print mt-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-2.5 space-y-2 shadow-sm"
    >
      {/* Tabs & Close */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700">
          {(
            [
              { id: 'phonetic', label: 'A→বাংলা' },
              { id: 'consonants', label: 'ব্যঞ্জন' },
              { id: 'vowels', label: 'স্বর' },
              { id: 'digits', label: 'সংখ্যা' },
            ] as { id: KeyTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTab(item.id)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-700 text-orange-700 dark:text-orange-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClose}
          aria-label="কিবোর্ড বন্ধ করুন"
          className="h-7 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>বন্ধ</span>
        </button>
      </div>

      {/* Live English -> Bengali Phonetic Converter */}
      {tab === 'phonetic' && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-950 p-2.5 space-y-2">
          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
            ইংরেজি অক্ষরে লিখুন (যেমন: <span className="font-mono">tapos</span> → <strong className="text-emerald-700 dark:text-emerald-400">তাপস</strong>, <span className="font-mono">rahim</span> → <strong className="text-emerald-700 dark:text-emerald-400">রহিম</strong>)
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={latinRef}
              type="text"
              inputMode="text"
              value={latinDraft}
              onInput={(e) => setLatinDraft(e.currentTarget.value)}
              onChange={(e) => setLatinDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && liveConverted) {
                  e.preventDefault();
                  applyConverted(liveConverted);
                }
              }}
              placeholder="ekhane English likhun..."
              className="flex-1 h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={!liveConverted}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyConverted(liveConverted)}
              className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>বসান</span>
            </button>
          </div>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {suggestions.map((word) => (
                <button
                  key={word}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyConverted(word)}
                  className="h-8 px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-sm font-bold text-emerald-900 dark:text-emerald-200 active:scale-95 cursor-pointer"
                >
                  {word}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Matra / Kar Strip */}
      {tab !== 'phonetic' && (
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {MATRAS.map((m) => (
            <button
              key={m}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onInsert(m)}
              className="min-w-[32px] h-9 px-2 rounded-lg bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900/60 text-sm font-bold text-orange-800 dark:text-orange-200 active:scale-95 shrink-0 cursor-pointer"
            >
              {m === '্' ? '্ (যুক্ত)' : `◌${m}`}
            </button>
          ))}
        </div>
      )}

      {/* Character Grid */}
      {tab !== 'phonetic' && (
        <div className="grid grid-cols-7 sm:grid-cols-9 gap-1">
          {keys.map((ch) => (
            <button
              key={ch}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onInsert(ch)}
              className="h-10 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 hover:bg-orange-50 dark:hover:bg-slate-700 active:scale-95 transition-transform cursor-pointer"
            >
              {ch}
            </button>
          ))}
        </div>
      )}

      {/* Space & Backspace */}
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onInsert(' ')}
          className="h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.99] cursor-pointer"
        >
          <Space className="w-3.5 h-3.5" aria-hidden="true" />
          <span>স্পেস</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onBackspace}
          className="h-9 px-4 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs font-bold text-red-700 dark:text-red-300 inline-flex items-center justify-center gap-1.5 hover:bg-red-100 dark:hover:bg-red-900/60 active:scale-[0.98] cursor-pointer"
        >
          <Delete className="w-3.5 h-3.5" aria-hidden="true" />
          <span>মুছুন</span>
        </button>
      </div>
    </div>
  );
};
