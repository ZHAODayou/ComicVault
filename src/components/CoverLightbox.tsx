import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, FolderTree, Image as ImageIcon, X } from 'lucide-react';
import type { CoverVariant } from '../types/comic';
import { getImageExtension } from '../utils/sanitizer';

interface CoverLightboxProps {
  variant: CoverVariant | null;
  onClose: () => void;
  onToggleCheck: (uniqueKey: string) => void;
  onUpdateFileName: (uniqueKey: string, newName: string) => void;
}

export const CoverLightbox: React.FC<CoverLightboxProps> = ({
  variant,
  onClose,
  onToggleCheck,
  onUpdateFileName,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (variant) {
      setNameInput(variant.fileName);
      setImgError(false);
    }
  }, [variant]);

  useEffect(() => {
    if (!variant) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [variant, onClose]);

  if (!variant) return null;

  const ext = getImageExtension(variant.imageUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative grid max-h-[90vh] w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#12141C] md:grid-cols-[1.1fr_0.9fr]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭大图预览"
          className="absolute right-3.5 top-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-zinc-200 hover:border-amber-400 hover:text-amber-400"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Artwork Stage */}
        <div className="flex max-h-[55vh] items-center justify-center bg-[#090A0F] p-4 md:max-h-[90vh]">
          {!imgError && variant.imageUrl ? (
            <img
              src={variant.imageUrl}
              alt={variant.fileName}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          ) : (
            <div className="flex h-72 w-52 flex-col items-center justify-center rounded-lg border border-white/10 bg-[#12141C] p-6 text-center">
              <ImageIcon className="h-10 w-10 text-zinc-600" />
              <p className="mt-3 text-sm font-medium text-zinc-300">{variant.fileName}</p>
              <p className="mt-1 text-xs text-zinc-500">图床防盗链导致直连预览受限</p>
            </div>
          )}
        </div>

        {/* Metadata & Rename Inspector */}
        <div className="flex flex-col justify-between gap-6 overflow-y-auto p-6">
          <div className="space-y-4">
            <div className="text-xs text-zinc-400">
              <span>{variant.seriesName}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="tabular-nums">#{variant.issueNumber}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="text-amber-400">{variant.categoryLabel}</span>
            </div>

            <h3 className="font-display text-lg font-bold leading-snug text-white">
              {variant.fileName}
            </h3>

            <div>
              <label className="block text-xs font-medium text-zinc-400">
                自定义保存文件名（不含扩展名）
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 rounded-lg border border-white/[0.12] bg-[#090A0F] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (nameInput.trim()) {
                      onUpdateFileName(variant.uniqueKey, nameInput.trim());
                    }
                  }}
                  className="rounded-lg bg-[#1A1D28] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-amber-500 hover:text-zinc-950 whitespace-nowrap"
                >
                  应用命名
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/[0.08] pt-4 text-xs">
              <div className="flex items-start gap-2 text-zinc-400">
                <FolderTree className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                <span className="break-all font-mono text-zinc-300">
                  {variant.folderPath}/{nameInput || variant.fileName}.{ext}
                </span>
              </div>
              <div className="break-all font-mono text-[11px] text-zinc-500">
                大图直链：{variant.imageUrl}
              </div>
              <div className="text-zinc-400">
                历史状态：{variant.alreadyDownloaded ? '已收录过（默认跳过）' : '全新未下载封面'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => onToggleCheck(variant.uniqueKey)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                variant.checkedForDownload
                  ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                  : 'border border-white/[0.15] bg-[#1A1D28] text-zinc-100 hover:border-amber-400'
              }`}
            >
              <Check className="h-4 w-4" />
              {variant.checkedForDownload ? '已加入打包队列' : '勾选加入打包'}
            </button>

            <a
              href={variant.imageUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#090A0F] px-3.5 py-2.5 text-xs font-medium text-zinc-300 hover:border-amber-400 hover:text-amber-400 whitespace-nowrap"
            >
              打开原图
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
