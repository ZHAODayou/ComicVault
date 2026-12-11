import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderTree,
  Image as ImageIcon,
  Loader2,
  Maximize2,
} from 'lucide-react';
import type { CoverCategory, CoverVariant, ZipProgress } from '../types/comic';
import { getImageExtension } from '../utils/sanitizer';

interface CoverGalleryProps {
  variants: CoverVariant[];
  selectedIssueIds?: string[];
  onToggleVariant: (uniqueKey: string) => void;
  onBulkCheckVariants: (keys: string[], checked: boolean) => void;
  onUpdateFileName: (uniqueKey: string, newName: string) => void;
  onOpenLightbox: (variant: CoverVariant) => void;
  onStartZip: () => void;
  zipProgress: ZipProgress;
}

const CATEGORY_TABS: Array<{ id: 'all' | CoverCategory; label: string }> = [
  { id: 'all', label: '全部封面' },
  { id: 'main', label: '主封面' },
  { id: 'open_order', label: 'Open Order' },
  { id: 'incentive', label: 'Incentive' },
  { id: 'retailer_exclusive', label: 'Retailer Exclusives' },
  { id: 'reprint', label: 'Reprints' },
  { id: 'event_exclusive', label: 'Event Exclusives' },
  { id: 'miscellaneous', label: 'Miscellaneous Covers' },
  { id: 'blind_bag', label: 'Blind Bag Outcomes' },
];

export const CoverGallery: React.FC<CoverGalleryProps> = ({
  variants,
  selectedIssueIds = [],
  onToggleVariant,
  onBulkCheckVariants,
  onUpdateFileName,
  onOpenLightbox,
  onStartZip,
  zipProgress,
}) => {
  const [activeCategory, setActiveCategory] = useState<'all' | CoverCategory>('all');
  const [hideDownloaded, setHideDownloaded] = useState(false);
  const [onlySelectedIssues, setOnlySelectedIssues] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const selectedIssueIdSet = useMemo(() => new Set(selectedIssueIds), [selectedIssueIds]);

  const scopedVariants = useMemo(() => {
    if (!onlySelectedIssues || selectedIssueIdSet.size === 0) return variants;
    return variants.filter((v) => selectedIssueIdSet.has(v.comicId));
  }, [variants, onlySelectedIssues, selectedIssueIdSet]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: scopedVariants.length,
      main: 0,
      open_order: 0,
      incentive: 0,
      retailer_exclusive: 0,
      reprint: 0,
      event_exclusive: 0,
      miscellaneous: 0,
      blind_bag: 0,
    };
    for (const v of scopedVariants) {
      counts[v.category] = (counts[v.category] || 0) + 1;
    }
    return counts;
  }, [scopedVariants]);

  const filteredVariants = useMemo(() => {
    return scopedVariants.filter((v) => {
      if (activeCategory !== 'all' && v.category !== activeCategory) return false;
      if (hideDownloaded && v.alreadyDownloaded) return false;
      return true;
    });
  }, [scopedVariants, activeCategory, hideDownloaded]);

  const stats = useMemo(() => {
    let selected = 0;
    let skippedDupes = 0;
    for (const v of variants) {
      if (v.checkedForDownload) selected++;
      if (v.alreadyDownloaded) skippedDupes++;
    }
    return { total: variants.length, selected, skippedDupes };
  }, [variants]);

  const filteredNewKeys = useMemo(
    () => filteredVariants.filter((v) => !v.alreadyDownloaded).map((v) => v.uniqueKey),
    [filteredVariants]
  );

  const filteredAllKeys = useMemo(
    () => filteredVariants.map((v) => v.uniqueKey),
    [filteredVariants]
  );

  const commitEdit = (uniqueKey: string) => {
    if (editingDraft.trim()) {
      onUpdateFileName(uniqueKey, editingDraft.trim());
    }
    setEditingKey(null);
  };

  if (variants.length === 0) {
    return null;
  }

  const isZipping =
    zipProgress.phase === 'fetching_images' || zipProgress.phase === 'compressing';

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
      {/* Header & Summary */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.06] pb-5 lg:flex-row lg:items-center">
        <div>
          <p className="text-xs font-medium text-amber-400">03. 变体封面预览与 ZIP 打包</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-display text-xl font-bold text-white">已解析封面图库</h2>
            <span className="text-xs text-zinc-400 tabular-nums">
              共 {stats.total} 张 · 历史已收录 {stats.skippedDupes} 张 · 待打包 {stats.selected} 张
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedIssueIdSet.size > 0 && (
            <button
              type="button"
              onClick={() => setOnlySelectedIssues((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                onlySelectedIssues
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-white/[0.1] bg-[#1A1D28] text-zinc-200 hover:border-amber-500/40'
              }`}
            >
              {onlySelectedIssues
                ? `仅显示当前所选期 (${selectedIssueIdSet.size})`
                : `仅看当前所选期 (${selectedIssueIdSet.size})`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setHideDownloaded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1A1D28] px-3 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/40 whitespace-nowrap"
          >
            {hideDownloaded ? <Eye className="h-3.5 w-3.5 text-amber-400" /> : <EyeOff className="h-3.5 w-3.5 text-zinc-400" />}
            {hideDownloaded ? '显示已下载封面' : '隐藏已下载封面'}
          </button>

          <button
            type="button"
            disabled={isZipping || stats.selected === 0}
            onClick={onStartZip}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 whitespace-nowrap tabular-nums"
          >
            {isZipping ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                打包中 ({zipProgress.completed}/{zipProgress.total})
              </>
            ) : (
              <>
                <Archive className="h-4 w-4" />
                生成结构化 ZIP ({stats.selected})
              </>
            )}
          </button>
        </div>
      </div>

      {/* ZIP Progress / Result Banner */}
      {zipProgress.phase !== 'idle' && (
        <div className="mt-4 rounded-lg border border-white/[0.1] bg-[#090A0F] p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-zinc-200">
              {zipProgress.phase === 'fetching_images' && `正在拉取高清原图：${zipProgress.currentFile}`}
              {zipProgress.phase === 'compressing' && zipProgress.currentFile}
              {zipProgress.phase === 'done' && `打包完成：${zipProgress.currentFile}（已自动写入增量去重记录）`}
              {zipProgress.phase === 'error' && `打包出错：${zipProgress.currentFile}`}
            </span>
            <span className="font-mono text-amber-400 tabular-nums">
              {zipProgress.completed} / {zipProgress.total}
            </span>
          </div>
          {(zipProgress.phase === 'fetching_images' || zipProgress.phase === 'compressing') && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-amber-400 transition-all duration-200"
                style={{
                  width: `${
                    zipProgress.total > 0
                      ? Math.round((zipProgress.completed / zipProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          )}
          {zipProgress.failedItems.length > 0 && (
            <p className="mt-2 text-red-400">
              其中 {zipProgress.failedItems.length} 张封面因图床或代理限制未能获取（详见 archive-manifest.json）。
            </p>
          )}
        </div>
      )}

      {/* Category Filter Tabs & Bulk Check */}
      <div className="mt-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#090A0F] p-1">
          {CATEGORY_TABS.map((tab) => {
            const isActive = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  isActive
                    ? 'bg-[#1A1D28] text-amber-400'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label} ({categoryCounts[tab.id] || 0})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onBulkCheckVariants(filteredNewKeys, true)}
            className="rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-zinc-200 hover:border-amber-500/40 whitespace-nowrap"
          >
            仅全选新增未下载 ({filteredNewKeys.length})
          </button>
          <button
            type="button"
            onClick={() => onBulkCheckVariants(filteredAllKeys, true)}
            className="rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-zinc-300 hover:border-white/[0.2] whitespace-nowrap"
          >
            全部勾选（含重下）
          </button>
          <button
            type="button"
            onClick={() => onBulkCheckVariants(filteredAllKeys, false)}
            className="rounded-md border border-white/[0.08] bg-[#1A1D28] px-3 py-1.5 text-zinc-400 hover:text-zinc-200 whitespace-nowrap"
          >
            清空勾选
          </button>
        </div>
      </div>

      {/* Cover Cards Grid */}
      {filteredVariants.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-white/[0.1] py-12 text-center text-sm text-zinc-500">
          当前分类下没有可显示的封面（可能已全部隐藏已下载记录）。
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredVariants.map((variant) => {
            const isBroken = brokenImages[variant.uniqueKey];
            const ext = getImageExtension(variant.imageUrl);
            const isEditing = editingKey === variant.uniqueKey;

            return (
              <article
                key={variant.uniqueKey}
                className={`group flex flex-col overflow-hidden rounded-xl border transition-colors ${
                  variant.checkedForDownload
                    ? 'border-amber-500/50 bg-[#1A1D28]'
                    : 'border-white/[0.08] bg-[#090A0F]/80 hover:border-white/[0.2]'
                }`}
              >
                {/* Cover Artwork Viewport */}
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0E1017]">
                  {!isBroken && variant.imageUrl ? (
                    <img
                      src={variant.imageUrl}
                      alt={variant.fileName}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [variant.uniqueKey]: true }))
                      }
                      onClick={() => onOpenLightbox(variant)}
                      className="h-full w-full cursor-zoom-in object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div
                      onClick={() => onOpenLightbox(variant)}
                      className="flex h-full w-full cursor-pointer flex-col items-center justify-center bg-gradient-to-b from-[#161923] to-[#0B0D13] p-5 text-center"
                    >
                      <ImageIcon className="h-8 w-8 text-zinc-600" />
                      <p className="mt-3 font-display text-sm font-semibold text-zinc-200 line-clamp-3">
                        {variant.fileName}
                      </p>
                      <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
                        预览受图床防盗链限制，打包时将自动走代理拉取
                      </p>
                    </div>
                  )}

                  {/* Subtle bottom scrim */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

                  {/* Top left checkbox */}
                  <button
                    type="button"
                    onClick={() => onToggleVariant(variant.uniqueKey)}
                    aria-label={variant.checkedForDownload ? '取消选择该封面' : '选择该封面'}
                    className={`absolute left-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                      variant.checkedForDownload
                        ? 'border-amber-400 bg-amber-500 text-zinc-950'
                        : 'border-white/25 bg-black/60 text-transparent hover:border-amber-400'
                    }`}
                  >
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  </button>

                  {/* Top right zoom trigger */}
                  <button
                    type="button"
                    onClick={() => onOpenLightbox(variant)}
                    aria-label="放大查看封面"
                    className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/60 text-zinc-200 opacity-0 transition-opacity hover:border-amber-400 hover:text-amber-400 group-hover:opacity-100 focus:opacity-100"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>

                  {/* Bottom unboxed metadata inside scrim */}
                  <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between text-[11px] font-medium text-zinc-200">
                    <span className="truncate">{variant.categoryLabel}</span>
                    {variant.alreadyDownloaded && (
                      <span className="shrink-0 text-emerald-400">已下载过</span>
                    )}
                  </div>
                </div>

                {/* Cover Metadata & Editable Filename (Zero-pill discipline) */}
                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                  <div>
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        onBlur={() => commitEdit(variant.uniqueKey)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit(variant.uniqueKey);
                          if (e.key === 'Escape') setEditingKey(null);
                        }}
                        className="w-full rounded border border-amber-500 bg-[#090A0F] px-2 py-1 text-xs text-white focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <h3
                          onClick={() => {
                            setEditingKey(variant.uniqueKey);
                            setEditingDraft(variant.fileName);
                          }}
                          title="点击修改打包文件名"
                          className="cursor-text text-sm font-semibold leading-snug text-zinc-100 hover:text-amber-300 line-clamp-2"
                        >
                          {variant.fileName}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(variant.uniqueKey);
                            setEditingDraft(variant.fileName);
                          }}
                          aria-label="编辑文件名"
                          className="mt-0.5 shrink-0 text-zinc-500 hover:text-amber-400"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Clean unboxed path & status metadata */}
                    <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
                      <FolderTree className="h-3 w-3 shrink-0 text-zinc-600" />
                      <span className="truncate">
                        {variant.folderPath}/{variant.fileName}.{ext}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-zinc-500">
                    <span className="tabular-nums">#{variant.issueNumber}</span>
                    <a
                      href={variant.pageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-400 hover:text-amber-400"
                    >
                      源页面
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
