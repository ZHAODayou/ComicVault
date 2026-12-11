import React, { useState } from 'react';
import { Check, Code2, Copy, ExternalLink, FileUp, X } from 'lucide-react';

export type HtmlImportMode = 'series' | 'issue';

interface HtmlImportModalProps {
  isOpen: boolean;
  initialMode: HtmlImportMode;
  targetUrl: string;
  targetIssueLabel?: string;
  hasExistingSeries?: boolean;
  onClose: () => void;
  onSubmitHtml: (
    mode: HtmlImportMode,
    html: string,
    url: string,
    mergeWithExisting: boolean
  ) => void;
}

const CONSOLE_COPY_SNIPPET =
  `(async()=>{const v=document.querySelector('#filter-options-formats-list-series li.filter-options-formats[data-id="2"]');if(v&&!v.classList.contains('selected')){v.click();await new Promise(r=>setTimeout(r,2000));}const sub=document.querySelectorAll('#filter-options-formats-list-series #filters-variant-types li.filter-options-facet:not(.selected)');if(sub.length){sub.forEach(x=>x.click());await new Promise(r=>setTimeout(r,2000));}let p=0,s=0;for(let i=0;i<60;i++){window.scrollTo(0,document.body.scrollHeight);await new Promise(r=>setTimeout(r,1100));const c=document.querySelectorAll('#comic-list-issues li.issue').length;document.title='已加载 '+c+' 条';if(c===p){if(++s>=3)break;}else{p=c;s=0;}}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([document.documentElement.outerHTML],{type:'text/html'}));a.download='locg-series-full.html';a.click();})()`;

export const HtmlImportModal: React.FC<HtmlImportModalProps> = ({
  isOpen,
  initialMode,
  targetUrl,
  targetIssueLabel,
  hasExistingSeries = false,
  onClose,
  onSubmitHtml,
}) => {
  const [mode, setMode] = useState<HtmlImportMode>(initialMode);
  const [urlInput, setUrlInput] = useState(targetUrl);
  const [htmlText, setHtmlText] = useState('');
  const [mergeWithExisting, setMergeWithExisting] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setUrlInput(targetUrl);
      setHtmlText('');
      setMergeWithExisting(hasExistingSeries && initialMode === 'series');
      setError(null);
    }
  }, [isOpen, initialMode, targetUrl, hasExistingSeries]);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setHtmlText(typeof reader.result === 'string' ? reader.result : '');
      setError(null);
    };
    reader.onerror = () => setError('读取本地 HTML 文件失败');
    reader.readAsText(file);
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(CONSOLE_COPY_SNIPPET);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = CONSOLE_COPY_SNIPPET;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedSnippet(true);
        window.setTimeout(() => setCopiedSnippet(false), 2000);
      } catch {
        setError('当前浏览器限制自动写入剪贴板，请直接手动复制脚本。');
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!htmlText.trim() || htmlText.trim().length < 50) {
      setError('请粘贴完整的网页 HTML 源代码，或选择本地保存的 .html 文件。');
      return;
    }
    onSubmitHtml(mode, htmlText, urlInput.trim() || targetUrl, mergeWithExisting);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#12141C] p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400">
              <Code2 className="h-4 w-4" />
              <span className="text-xs font-semibold">离线 HTML 源码兜底解析</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-bold text-white">
              {targetIssueLabel ? `手动导入「${targetIssueLabel}」源码` : '粘贴或上传网页源码'}
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              支持直接粘贴网页源代码或上传浏览器保存的 <code className="font-mono text-zinc-200">.html</code> 文件。
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导入弹窗"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#090A0F] p-1">
              <button
                type="button"
                onClick={() => setMode('series')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === 'series' ? 'bg-[#1A1D28] text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                系列目录页源码
              </button>
              <button
                type="button"
                onClick={() => setMode('issue')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === 'issue' ? 'bg-[#1A1D28] text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                单期 / 变体详情页源码
              </button>
            </div>

            {urlInput && (
              <a
                href={urlInput}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:underline"
              >
                在新标签页打开目标网址
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {/* Practical tip for infinite-scroll / variant-packed series pages */}
          {mode === 'series' && (
            <div className="rounded-lg border border-white/[0.08] bg-[#090A0F] p-3.5 text-xs leading-relaxed text-zinc-400">
              <p className="font-medium text-amber-300">
                为什么「查看网页源代码 (Ctrl+U)」里只解析出最近 13 期？
              </p>
              <p className="mt-1">
                League of Comic Geeks 首次响应只输出前 145 条（其中 130 多条是默认折叠的变体封面），因此 <code className="font-mono text-zinc-200">view-source:</code> 源码文件里<strong className="text-zinc-200">本身只有这最新 13 期</strong>，更早的期号必须打开<strong className="text-zinc-200">正常系列网页</strong>加载。获取全部正刊任选以下一法：
              </p>
              <div className="mt-2.5 space-y-2">
                <div>
                  1. <strong className="text-zinc-200">免代码最简法</strong>：打开正常的系列网页（不要进 <code className="font-mono text-zinc-200">view-source:</code>）→ 保持默认的 <code className="font-mono text-zinc-200">Variants &amp; Reprints</code> 勾选并一直滚到底部加载全部期号（若已有自建 Worker，也可先取消勾选变体快速加载目录）→ 按 <kbd className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-zinc-200">Ctrl+S</kbd> 保存网页为 <code className="font-mono text-zinc-200">.html</code> → 在下方导入该文件。
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      2. <strong className="text-zinc-200">一键全量导出脚本（连带所有变体封面一起离线提取）</strong>：在正常网页按 <kbd className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-zinc-200">F12</kbd> 切到 Console 运行右侧脚本，会自动滚到底部加载全部期刊及变体并下载 <code className="font-mono text-zinc-200">locg-series-full.html</code>：
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySnippet}
                      className="inline-flex items-center gap-1.5 rounded bg-[#1A1D28] px-2.5 py-1 font-mono text-[11px] text-amber-400 hover:bg-amber-500 hover:text-zinc-950"
                    >
                      {copiedSnippet ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedSnippet ? '已复制导出脚本' : '复制全量导出脚本'}
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    提示：Chrome/Edge 首次在 Console 粘贴代码若弹出警告，请先输入 <code className="font-mono text-zinc-300">allow pasting</code> 回车，再粘贴脚本回车执行。
                  </p>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-400">
              对应的网页 URL（用于识别系列 ID 与基准路径）
            </label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://leagueofcomicgeeks.com/comic/5776090/transformers-39"
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-400">HTML 源码内容</label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300">
                <FileUp className="h-3.5 w-3.5" />
                选择本地 .html 文件
                <input
                  type="file"
                  accept=".html,.htm,.mhtml,text/html,multipart/related"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={7}
              value={htmlText}
              onChange={(e) => {
                setHtmlText(e.target.value);
                setError(null);
              }}
              placeholder="在此粘贴网页源代码或 Console 复制的完整 outerHTML..."
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] p-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {mode === 'series' && hasExistingSeries && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
              <input
                type="checkbox"
                checked={mergeWithExisting}
                onChange={(e) => setMergeWithExisting(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-600 bg-[#090A0F] text-amber-500 focus:ring-amber-500"
              />
              <span>追加合并到当前已加载的期刊列表中（保留已有勾选与解析状态）</span>
            </label>
          )}

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/[0.1] bg-[#1A1D28] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              立即解析源码
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
