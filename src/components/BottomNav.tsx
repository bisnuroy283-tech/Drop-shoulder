import React from 'react';
import {
  FileSpreadsheet,
  FolderKanban,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { TranslationStrings } from '../i18n/translations';
import type { WorkspaceTab } from '../types/ledger';

interface BottomNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  showAdmin?: boolean;
  t: TranslationStrings;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  showAdmin = true,
  t,
}) => {
  const items: {
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'chart', label: t.navDailyChart, icon: FileSpreadsheet },
    { id: 'sheets', label: t.navSheets, icon: FolderKanban },
    { id: 'profiles', label: t.navProfiles, icon: Users },
    ...(showAdmin ? [{ id: 'admin' as WorkspaceTab, label: t.navAdmin, icon: ShieldCheck }] : []),
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
    >
      <div
        className={`grid ${
          items.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
        } items-center h-[52px] max-w-lg mx-auto px-1`}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[40px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                active
                  ? 'text-orange-700 dark:text-orange-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
              <span className="text-[9.5px] leading-tight truncate max-w-[68px] whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
