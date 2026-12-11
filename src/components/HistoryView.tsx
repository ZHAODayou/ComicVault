import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, Trash2, Upload } from 'lucide-react';
import type { DownloadHistoryRecord } from '../types/comic';
import { CATEGORY_LABELS } from '../utils/sanitizer';
import { triggerBlobDownload } from '../utils/zipPackager';

interface HistoryViewProps {
  records: DownloadHistoryRecord[];
  onRemoveRecord: (uniqueKey: string) => void;
  onClearAll: () => void;
  onImportRecords: (incoming: DownloadHistoryRecord[]) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  records,
  onRemoveRecord,
  onClearAll,
  onImportRecords,
}) => {
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      `${r.seriesName} #${r.issueNumber} ${r.coverTitle} ${r.uniqueKey}`
        .toLowerCase()
        .includes(q)
    );
  }, [records, search]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(records, null, 2)], {
      type: 'application/json',
    });
    triggerBlobDownload(blob, `comicvault-history-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        if (!Array.isArray(parsed)) {
          setImportFeedback('JSON 格式不正确：根节点必须为记录数组。');
          return;
        }
        onImportRecords(parsed);
        setImportFeedback(`成功导入并合并 ${parsed.length} 条记录。`);
      } catch {
        setImportFeedback('解析 JSON 文件失败，请确认文件未损坏。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.06] pb-5 lg:flex-row lg:items-center">
        <div>
          <p className="text-xs font-medium text-amber-400">增量去重档案</p>
          <h2 className="mt-1 font-display text-2xl font-bold text-white">
            已下载封面历史库
          </h2>
          <p className="mt-1 text-xs text-zinc-400 tabular-nums">
            共收录 {records.length} 条封面记录；下次解析同系列同变体封面时将自动跳过。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={records.length === 0}
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1A1D28] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/40 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-amber-400" />
            导出 JSON 备份
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1A1D28] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/40 whitespace-nowrap">
            <Upload className="h-3.5 w-3.5 text-amber-400" />
            导入 JSON 合并
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="hidden"
            />
          </label>

          {records.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400 hover:text-white whitespace-nowrap"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空记录
              </button>
            )
          )}
        </div>
      </div>

      {importFeedback && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {importFeedback}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索系列名、期号、变体标题或 ID..."
          className="w-full max-w-md rounded-lg border border-white/[0.1] bg-[#090A0F] px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
        />
        <span className="text-xs text-zinc-500 tabular-nums shrink-0">
          显示 {filtered.length} 条
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-white/[0.1] py-14 text-center text-sm text-zinc-500">
          {records.length === 0
            ? '暂无已下载记录。完成一次 ZIP 打包下载后，封面指纹将自动记录于此。'
            : '没有匹配搜索条件的记录。'}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-zinc-500">
                <th className="py-2.5 pr-4 font-medium">封面标题</th>
                <th className="py-2.5 pr-4 font-medium">目录归档</th>
                <th className="py-2.5 pr-4 font-medium">变体分类</th>
                <th className="py-2.5 pr-4 font-medium">唯一指纹</th>
                <th className="py-2.5 pr-4 font-medium">收录时间</th>
                <th className="py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.map((rec) => (
                <tr key={rec.uniqueKey} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-medium text-zinc-100">{rec.coverTitle}</td>
                  <td className="py-3 pr-4 font-mono text-zinc-400">{rec.folderPath}</td>
                  <td className="py-3 pr-4 text-zinc-400">
                    {CATEGORY_LABELS[rec.category] || rec.category}
                  </td>
                  <td className="py-3 pr-4 font-mono text-zinc-500 tabular-nums">
                    {rec.uniqueKey}
                  </td>
                  <td className="py-3 pr-4 font-mono text-zinc-400 tabular-nums">
                    {new Date(rec.downloadedAt).toLocaleString('zh-CN')}
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-3">
                      <a
                        href={rec.imageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-zinc-400 hover:text-amber-400"
                        title="查看原图链接"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onRemoveRecord(rec.uniqueKey)}
                        className="text-zinc-500 hover:text-red-400"
                        title="移除此记录（下次允许重新下载）"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
