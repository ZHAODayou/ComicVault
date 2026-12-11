import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Code2,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  XCircle,
} from 'lucide-react';
import type { ComicIssue, SeriesInfo } from '../types/comic';

interface IssueSelectorProps {
  series: SeriesInfo;
  deepFetchVariants: boolean;
  onToggleDeepFetch: (enabled: boolean) => void;
  onToggleIssue: (comicId: string) => void;
  onBulkSelect: (ids: string[], selected: boolean) => void;
  onStartAnalyze: () => void;
  isAnalyzing: boolean;
  isPaused: boolean;
  onPauseResume: () => void;
  onCancelAnalyze: () => void;
  analyzeProgress: { completed: number; total: number; currentIssueLabel: string };
  onImportIssueHtml: (issue: ComicIssue) => void;
  onOpenSeriesHtmlImport: () => void;
  onLoadRemainingViaProxy?: () => void;
  isLoadingRemaining?: boolean;
  archivedCountsByComicId?: Record<string, number>;
}

const STATUS_TEXT: Record<ComicIssue['parseStatus'], { label: string; className: string }> = {
  idle: { label: '待分析', className: 'text-zinc-500' },
  queued: { label: '排队中', className: 'text-zinc-400' },
  fetching: { label: '抓取引擎中', className: 'text-amber-400' },
  done: { label: '已解析', className: 'text-emerald-400' },
  blocked: { label: '触发拦截（可粘贴源码）', className: 'text-red-400' },
  error: { label: '请求异常', className: 'text-red-400' },
};

export const IssueSelector: React.FC<IssueSelectorProps> = ({
  series,
  deepFetchVariants,
  onToggleDeepFetch,
  onToggleIssue,
  onBulkSelect,
  onStartAnalyze,
  isAnalyzing,
  isPaused,
  onPauseResume,
  onCancelAnalyze,
  analyzeProgress,
  onImportIssueHtml,
  onOpenSeriesHtmlImport,
  onLoadRemainingViaProxy,
  isLoadingRemaining = false,
  archivedCountsByComicId = {},
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const min = rangeStart.trim() !== '' ? parseFloat(rangeStart) : null;
    const max = rangeEnd.trim() !== '' ? parseFloat(rangeEnd) : null;

    return series.issues.filter((issue) => {
      if (q) {
        const hay = `${issue.displayTitle} #${issue.issueNumber} ${issue.comicId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (min !== null && !Number.isNaN(min) && issue.numericOrder < min) return false;
      if (max !== null && !Number.isNaN(max) && issue.numericOrder > max) return false;
      return true;
    });
  }, [series.issues, searchTerm, rangeStart, rangeEnd]);

  const selectedCount = useMemo(
    () => series.issues.filter((i) => i.selected).length,
    [series.issues]
  );

  const filteredIds = useMemo(() => filteredIssues.map((i) => i.comicId), [filteredIssues]);
  const unparsedFilteredIds = useMemo(
    () => filteredIssues.filter((i) => i.parseStatus !== 'done').map((i) => i.comicId),
    [filteredIssues]
  );
  const archivedFilteredIds = useMemo(
    () => filteredIssues.filter((i) => (archivedCountsByComicId[i.comicId] || 0) > 0).map((i) => i.comicId),
    [filteredIssues, archivedCountsByComicId]
  );
  const missingEmbedCount = useMemo(
    () => series.issues.filter((i) => !i.embeddedVariants?.length && i.parseStatus !== 'done').length,
    [series.issues]
  );

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.06] pb-5 lg:flex-row lg:items-center">
        <div>
          <p className="text-xs font-medium text-amber-400">02. 选择检查并下载的期刊</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-display text-xl font-bold text-white">{series.seriesName}</h2>
            <span className="text-xs text-zinc-400 tabular-nums">
              已解析 {series.issues.length} 期
              {series.expectedTotal && series.expectedTotal > series.issues.length
                ? `（页面标示共 ${series.expectedTotal} 期）`
                : ''}{' '}
              · 已勾选 {selectedCount} 期
            </span>
            <button
              type="button"
              onClick={onOpenSeriesHtmlImport}
              className="text-xs text-amber-400 underline decoration-amber-400/50 underline-offset-4 hover:text-amber-300"
            >
              期号不全？追加导入完整源码
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
            <input
              type="checkbox"
              checked={deepFetchVariants}
              onChange={(e) => onToggleDeepFetch(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-600 bg-[#090A0F] text-amber-500 focus:ring-amber-500"
            />
            <span>深度进入 ?variant= 子页校验标题与大图（耗时更长）</span>
          </label>

          {!isAnalyzing ? (
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onStartAnalyze}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 whitespace-nowrap shrink-0 tabular-nums"
            >
              开始分析所选期号 ({selectedCount})
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onPauseResume}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1A1D28] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/50 whitespace-nowrap"
              >
                {isPaused ? <Play className="h-3.5 w-3.5 text-amber-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
                {isPaused ? '继续队列' : '暂停'}
              </button>
              <button
                type="button"
                onClick={onCancelAnalyze}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-200 hover:bg-red-500/20 whitespace-nowrap"
              >
                <XCircle className="h-3.5 w-3.5" />
                停止
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Partial issue warning when SSR/view-source only had initial batch */}
      {series.expectedTotal && series.issues.length < series.expectedTotal && (
        <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3.5 text-xs md:flex-row md:items-center">
          <div className="space-y-1 text-zinc-300">
            <p className="font-medium text-amber-300">
              {series.importedFromViewSource
                ? `检测到您导入的是「查看源代码 (Ctrl+U)」静态页面：该源码本身仅含最新 ${series.issues.length} 期，其余早期期号需在正常网页动态加载（页面显示共有 ${series.expectedTotal} 期正刊）。`
                : `当前已解析 ${series.issues.length} / ${series.expectedTotal} 期正刊：目标网站首屏混合了大量变体封面导致早期正刊尚未加载。`}
            </p>
            <p className="text-zinc-400">
              您可以先尝试通过代理直接拉取剩余正刊，或按提示在正常网页保持勾选「Variants &amp; Reprints」后用导出脚本另存完整 HTML 导入。
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {onLoadRemainingViaProxy && (
              <button
                type="button"
                disabled={isLoadingRemaining}
                onClick={onLoadRemainingViaProxy}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-300 hover:bg-amber-500/25 disabled:opacity-50 whitespace-nowrap"
              >
                {isLoadingRemaining ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                {isLoadingRemaining ? '正在补全期号...' : '尝试代理补全全部期号'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSeriesHtmlImport}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 whitespace-nowrap"
            >
              <Code2 className="h-3.5 w-3.5" />
              导入完整网页源码
            </button>
          </div>
        </div>
      )}

      {/* Missing embedded variants warning when series HTML was exported with Variants unchecked */}
      {missingEmbedCount > 0 && !(series.expectedTotal && series.issues.length < series.expectedTotal) && (
        <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-white/[0.1] bg-[#090A0F]/80 p-3.5 text-xs md:flex-row md:items-center">
          <p className="text-zinc-300">
            提示：有 <span className="font-mono font-semibold text-amber-400 tabular-nums">{missingEmbedCount}</span> 期当前未携带变体缓存（可能原网页导出时未勾选 <code className="font-mono text-zinc-200">Variants &amp; Reprints</code>）；若公共代理被 Cloudflare 拦截，请重新勾选变体后用导出脚本生成完整 HTML 导入，或对单期点击「贴入源码」。
          </p>
          <button
            type="button"
            onClick={onOpenSeriesHtmlImport}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" />
            重新导入完整源码
          </button>
        </div>
      )}

      {/* Live Queue Progress Bar */}
      {isAnalyzing && (
        <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-3.5">
          <div className="flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <Loader2 className={`h-3.5 w-3.5 text-amber-400 ${isPaused ? '' : 'animate-spin'}`} />
              <span>{isPaused ? '队列已暂停' : analyzeProgress.currentIssueLabel || '正在解析封面...'}</span>
            </div>
            <span className="font-mono text-amber-300 tabular-nums">
              {analyzeProgress.completed} / {analyzeProgress.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{
                width: `${
                  analyzeProgress.total > 0
                    ? Math.round((analyzeProgress.completed / analyzeProgress.total) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Filter & Bulk Selection Toolbar */}
      <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜索期号、标题或 Comic ID..."
            className="w-56 rounded-lg border border-white/[0.1] bg-[#090A0F] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
          />
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <span>期号范围</span>
            <input
              type="number"
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              placeholder="起"
              className="w-16 rounded-lg border border-white/[0.1] bg-[#090A0F] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums focus:border-amber-500 focus:outline-none"
            />
            <span>–</span>
            <input
              type="number"
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              placeholder="止"
              className="w-16 rounded-lg border border-white/[0.1] bg-[#090A0F] px-2 py-1.5 font-mono text-xs text-zinc-100 tabular-nums focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onBulkSelect(filteredIds, true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-zinc-200 hover:border-amber-500/40 whitespace-nowrap"
          >
            <CheckSquare className="h-3.5 w-3.5 text-amber-400" />
            全选当前 ({filteredIds.length})
          </button>
          <button
            type="button"
            onClick={() => onBulkSelect(unparsedFilteredIds, true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-zinc-200 hover:border-amber-500/40 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
            仅选未解析 ({unparsedFilteredIds.length})
          </button>
          {archivedFilteredIds.length > 0 && (
            <button
              type="button"
              onClick={() => onBulkSelect(archivedFilteredIds, true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-emerald-300 hover:border-emerald-500/40 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
              重检已归档 ({archivedFilteredIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => onBulkSelect(filteredIds, false)}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-zinc-400 hover:text-zinc-200 whitespace-nowrap"
          >
            <Square className="h-3.5 w-3.5" />
            取消当前选择
          </button>
        </div>
      </div>

      {/* Issue Table / Grid */}
      {filteredIssues.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-white/[0.1] py-10 text-center text-sm text-zinc-500">
          没有匹配筛选条件的期刊，请调整期号范围或搜索关键词。
        </div>
      ) : (
        <div className="mt-4 grid max-h-[380px] grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
          {filteredIssues.map((issue) => {
            const statusInfo = STATUS_TEXT[issue.parseStatus];
            const archivedCount = archivedCountsByComicId[issue.comicId] || 0;
            const isFailed = issue.parseStatus === 'blocked' || issue.parseStatus === 'error';
            return (
              <div
                key={issue.comicId}
                onClick={() => onToggleIssue(issue.comicId)}
                className={`group flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                  issue.selected
                    ? 'border-amber-500/50 bg-amber-500/[0.07]'
                    : 'border-white/[0.07] bg-[#090A0F]/60 hover:border-white/[0.18]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={issue.selected}
                    onChange={() => {}}
                    aria-label={`选择 ${issue.displayTitle}`}
                    className="h-4 w-4 shrink-0 rounded border-zinc-600 bg-[#090A0F] text-amber-500 focus:ring-amber-500"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums shrink-0">
                        #{issue.issueNumber}
                      </span>
                      <span className="truncate text-sm font-medium text-zinc-100">
                        {issue.displayTitle}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-zinc-500 tabular-nums">
                      <span>ID {issue.comicId}</span>
                      {issue.releaseDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{issue.releaseDate}</span>
                        </>
                      )}
                      {archivedCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400/90">已归档 {archivedCount} 张</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={statusInfo.className}>
                        {statusInfo.label}
                        {typeof issue.variantCount === 'number' && issue.parseStatus === 'done'
                          ? ` (${issue.variantCount} 封面${issue.parsedSource === 'series_cache' ? '·源码提取' : ''})`
                          : issue.parseStatus === 'idle' && issue.embeddedVariants?.length
                          ? ` (已缓存 ${issue.embeddedVariants.length} 封面)`
                          : ''}
                      </span>
                    </div>
                    {isFailed && issue.errorMessage && (
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-red-300/90">
                        {issue.errorMessage}
                      </p>
                    )}
                  </div>
                </div>

                {isFailed ? (
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onImportIssueHtml(issue);
                      }}
                      title="粘贴该期网页源码手动解析"
                      className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
                    >
                      <Code2 className="h-3 w-3" />
                      贴入源码
                    </button>
                    <a
                      href={issue.issueUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-[11px] text-zinc-400 underline underline-offset-2 hover:text-amber-300 whitespace-nowrap"
                    >
                      打开原页
                    </a>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onImportIssueHtml(issue);
                    }}
                    title="重贴该期最新单期网页源码以检查封面更新"
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#1A1D28] px-2 py-1 text-[11px] text-zinc-400 opacity-0 transition-opacity hover:border-amber-500/40 hover:text-amber-300 group-hover:opacity-100 focus:opacity-100 whitespace-nowrap"
                  >
                    <Code2 className="h-3 w-3" />
                    重贴源码
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
