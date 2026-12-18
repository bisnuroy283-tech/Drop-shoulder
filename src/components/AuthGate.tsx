import React from 'react';
import { Cloud, WifiOff } from 'lucide-react';
import type { TranslationStrings } from '../i18n/translations';
import type { Language } from '../types/ledger';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  lang: Language;
  onLangChange: (lang: Language) => void;
  onSignIn: () => void;
  onUseOffline: () => void;
  signingIn: boolean;
  authError: string | null;
  t: TranslationStrings;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  lang,
  onLangChange,
  onSignIn,
  onUseOffline,
  signingIn,
  authError,
  t,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-between p-5 sm:p-8 transition-colors">
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandMark size="md" alt={t.brandTitle} />
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {t.brandTitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label={t.languageLabel}
            className="inline-flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl"
          >
            <button
              type="button"
              onClick={() => onLangChange('bn')}
              aria-pressed={lang === 'bn'}
              className={`min-h-[36px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'bn'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onLangChange('en')}
              aria-pressed={lang === 'en'}
              className={`min-h-[36px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-xl w-full mx-auto my-auto py-10">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <BrandMark size="lg" alt={t.brandTitle} />
            <div className="space-y-1.5 min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {t.signInTitle}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {t.signInSubtitle}
              </p>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-800 dark:text-red-300 leading-relaxed"
            >
              <strong className="font-semibold">{t.authErrorPrefix} </strong>
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{signingIn ? t.signingIn : t.signInButton}</span>
            </button>

            <button
              type="button"
              onClick={onUseOffline}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <WifiOff className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>{t.useOfflineModeButton}</span>
            </button>
            <p className="text-xs text-center text-slate-500 dark:text-slate-400">
              {t.offlineModeSubtitle}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>{t.formulaNote}</span>
            <PWAInstallButton lang={lang} compact />
          </div>
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto text-center text-xs text-slate-400 dark:text-slate-500">
        {t.brandTitle}
      </footer>
    </div>
  );
};
