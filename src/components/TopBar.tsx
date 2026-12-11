import React from 'react';
import { Archive } from 'lucide-react';

export type ActiveTab = 'workbench' | 'history' | 'proxy' | 'github';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  readyToZipCount: number;
  isZipping: boolean;
  onTriggerZip: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'workbench', label: '采集工作台' },
  { id: 'history', label: '历史档案库' },
  { id: 'proxy', label: '防爬虫与代理' },
  { id: 'github', label: 'GitHub 同步' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  readyToZipCount,
  isZipping,
  onTriggerZip,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090A0F]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('workbench')}
          className="font-display text-lg font-bold tracking-tight text-white transition-colors hover:text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0"
        >
          ComicVault
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  isActive
                    ? 'text-amber-400'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-amber-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="shrink-0">
          <button
            type="button"
            disabled={isZipping || readyToZipCount === 0}
            onClick={onTriggerZip}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 tabular-nums"
          >
            <Archive className="h-3.5 w-3.5" />
            {isZipping ? '正在打包...' : `打包下载 ZIP (${readyToZipCount})`}
          </button>
        </div>
      </div>
    </header>
  );
};
