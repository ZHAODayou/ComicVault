import React from 'react';
import { Code2, Link2, Loader2, Search, ShieldAlert } from 'lucide-react';
import type { ProxyConfig, SeriesPreset } from '../types/comic';

interface SeriesInputBarProps {
  seriesUrl: string;
  onSeriesUrlChange: (url: string) => void;
  presets: SeriesPreset[];
  proxyConfig: ProxyConfig;
  isLoadingSeries: boolean;
  seriesError: string | null;
  lastFetchedVia: string | null;
  onFetchSeries: () => void;
  onOpenHtmlImport: () => void;
  onOpenProxySettings: () => void;
}

export const SeriesInputBar: React.FC<SeriesInputBarProps> = ({
  seriesUrl,
  onSeriesUrlChange,
  presets,
  proxyConfig,
  isLoadingSeries,
  seriesError,
  lastFetchedVia,
  onFetchSeries,
  onOpenHtmlImport,
  onOpenProxySettings,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onFetchSeries();
  };

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-amber-400">01. 系列链接与数据入口</p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl text-balance">
              League of Comic Geeks 封面批量归档
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              输入任意系列主页链接读取全部期刊目录，筛选需下载的期号后，自动抽取主封面、Open Order、Incentive 与 Retailer Exclusives 高清大图并按目录打包。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
            <span>
              当前通道：
              <button
                type="button"
                onClick={onOpenProxySettings}
                className="ml-1 font-medium text-zinc-200 underline decoration-zinc-700 underline-offset-4 hover:text-amber-400 hover:decoration-amber-400"
              >
                {proxyConfig.mode === 'worker' && proxyConfig.workerUrl.trim()
                  ? '自定义 Cloudflare Worker'
                  : '公共 CORS 代理池'}
              </button>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              防爬虫间隔 {proxyConfig.minDelayMs}–{proxyConfig.maxDelayMs}ms
            </span>
            {lastFetchedVia && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">最近通过 {lastFetchedVia} 成功读取</span>
              </>
            )}
          </div>
        </div>

        {/* Series URL Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="url"
              required
              value={seriesUrl}
              onChange={(e) => onSeriesUrlChange(e.target.value)}
              placeholder="https://leagueofcomicgeeks.com/comics/series/168170/transformers"
              className="w-full rounded-lg border border-white/[0.1] bg-[#090A0F] py-2.5 pl-10 pr-4 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="submit"
              disabled={isLoadingSeries || !seriesUrl.trim()}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 whitespace-nowrap shrink-0"
            >
              {isLoadingSeries ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  读取期刊目录...
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  读取系列期号
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenHtmlImport}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-[#1A1D28] px-4 text-sm font-medium text-zinc-200 transition-colors hover:border-amber-500/50 hover:text-white whitespace-nowrap shrink-0"
            >
              <Code2 className="h-4 w-4 text-amber-400" />
              粘贴/导入源码
            </button>
          </div>
        </form>

        {/* Quick Series Presets */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.06] pt-3.5 text-xs">
          <span className="text-zinc-500">常用系列预设：</span>
          {presets.map((preset) => {
            const isCurrent = seriesUrl.trim() === preset.url;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSeriesUrlChange(preset.url)}
                className={`transition-colors whitespace-nowrap ${
                  isCurrent
                    ? 'font-semibold text-amber-400 underline decoration-amber-400/60 underline-offset-4'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>

        {/* Error / Anti-Bot Banner */}
        {seriesError && (
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div>
                <p className="font-medium text-red-100">无法自动读取系列页面</p>
                <p className="mt-0.5 text-xs text-red-200/80">{seriesError}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenProxySettings}
                className="rounded-md border border-red-400/30 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/25 whitespace-nowrap"
              >
                配置 Worker
              </button>
              <button
                type="button"
                onClick={onOpenHtmlImport}
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 whitespace-nowrap"
              >
                直接粘贴网页源码
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
