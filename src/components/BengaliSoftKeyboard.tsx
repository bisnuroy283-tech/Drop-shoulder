import React, { useState } from 'react';
import { Delete, Space, X } from 'lucide-react';

interface BengaliSoftKeyboardProps {
  onInsert: (text: string) => void;
  onBackspace: () => void;
  onClose: () => void;
}

type KeyTab = 'consonants' | 'vowels' | 'digits';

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
  const [tab, setTab] = useState<KeyTab>('consonants');

  const keys = tab === 'consonants' ? CONSONANTS : tab === 'vowels' ? VOWELS : DIGITS;

  return (
    <div
      role="group"
      aria-label="বাংলা কিবোর্ড"
      className="no-print mt-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-2.5 space-y-2 shadow-sm"
    >
      {/* Tabs & Close */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700">
          {(
            [
              { id: 'consonants', label: 'ব্যঞ্জন' },
              { id: 'vowels', label: 'স্বর ও চিহ্ন' },
              { id: 'digits', label: 'সংখ্যা' },
            ] as { id: KeyTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTab(item.id)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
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

      {/* Quick Matra / Kar Strip */}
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

      {/* Character Grid */}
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
