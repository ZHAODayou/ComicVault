import React, { useState } from 'react';
import { CloudDownload, CloudUpload, GitBranch, KeyRound, Loader2 } from 'lucide-react';
import type { DownloadHistoryRecord, GitHubSyncConfig } from '../types/comic';
import { pullHistoryFromGitHub, pushHistoryToGitHub } from '../utils/storage';

interface GitHubSyncViewProps {
  config: GitHubSyncConfig;
  onChangeConfig: (next: GitHubSyncConfig) => void;
  localHistory: DownloadHistoryRecord[];
  onMergedHistory: (merged: DownloadHistoryRecord[]) => void;
}

export const GitHubSyncView: React.FC<GitHubSyncViewProps> = ({
  config,
  onChangeConfig,
  localHistory,
  onMergedHistory,
}) => {
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handlePull = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const remote = await pullHistoryFromGitHub(config);
      onMergedHistory(remote);
      onChangeConfig({ ...config, lastSyncedAt: new Date().toISOString() });
      setFeedback({
        ok: true,
        text: `拉取成功：从远端读取 ${remote.length} 条记录并已与本地去重合并。`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '拉取失败',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handlePush = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const result = await pushHistoryToGitHub(config, localHistory);
      onChangeConfig({
        ...config,
        ...(result.createdGistId ? { gistId: result.createdGistId } : {}),
        lastSyncedAt: result.syncedAt,
      });
      setFeedback({
        ok: true,
        text: result.createdGistId
          ? `提交成功：已自动创建私有 Gist（${result.createdGistId}）并同步 ${result.count} 条记录。`
          : `提交成功：已将 ${result.count} 条去重记录同步至您的 GitHub。`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '推送失败',
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
      <div className="border-b border-white/[0.06] pb-4">
        <p className="text-xs font-medium text-amber-400">GitHub Pages 云端档案持久化</p>
        <h2 className="mt-1 font-display text-2xl font-bold text-white">
          同步下载历史至 GitHub 仓库或 Gist
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
          由于 GitHub Pages 本身是只读静态服务器，通过填入仅保存在您本地浏览器中的 GitHub Personal Access Token（PAT），工具即可直接调用 GitHub REST API 将 <code className="font-mono text-zinc-200">download-history.json</code> 提交回您的 GitHub Pages 仓库或私有 Gist，实现跨设备增量去重。
        </p>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#090A0F] p-3.5">
            <div>
              <div className="text-xs font-semibold text-zinc-100">启用 GitHub 云端同步</div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                开启后可手动拉取远端记录，或在打包 ZIP 后自动提交
              </div>
            </div>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => onChangeConfig({ ...config, enabled: e.target.checked })}
              className="h-4 w-4 rounded border-zinc-600 bg-[#090A0F] text-amber-500 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">存储目标</label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, target: 'repo' })}
                className={`rounded-lg border p-3 text-left text-xs ${
                  config.target === 'repo'
                    ? 'border-amber-500/60 bg-amber-500/10 text-white'
                    : 'border-white/[0.08] bg-[#090A0F] text-zinc-400'
                }`}
              >
                <div className="font-semibold">GitHub Pages 仓库文件</div>
                <div className="mt-1 text-[11px] text-zinc-500">直接提交 JSON 到仓库分支</div>
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, target: 'gist' })}
                className={`rounded-lg border p-3 text-left text-xs ${
                  config.target === 'gist'
                    ? 'border-amber-500/60 bg-amber-500/10 text-white'
                    : 'border-white/[0.08] bg-[#090A0F] text-zinc-400'
                }`}
              >
                <div className="font-semibold">GitHub Gist（推荐私有）</div>
                <div className="mt-1 text-[11px] text-zinc-500">不触发 Pages 重新构建，秒级写入</div>
              </button>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <KeyRound className="h-3.5 w-3.5 text-amber-400" />
              GitHub Personal Access Token（仅存本地浏览器）
            </label>
            <input
              type="password"
              value={config.token}
              onChange={(e) => onChangeConfig({ ...config, token: e.target.value })}
              placeholder="github_pat_... 或 ghp_..."
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3.5 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {config.target === 'repo' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-400">GitHub 用户名 (Owner)</label>
                <input
                  type="text"
                  value={config.owner}
                  onChange={(e) => onChangeConfig({ ...config, owner: e.target.value })}
                  placeholder="your-username"
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400">仓库名 (Repo)</label>
                <input
                  type="text"
                  value={config.repo}
                  onChange={(e) => onChangeConfig({ ...config, repo: e.target.value })}
                  placeholder="comic-vault"
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400">分支 (Branch)</label>
                <input
                  type="text"
                  value={config.branch}
                  onChange={(e) => onChangeConfig({ ...config, branch: e.target.value })}
                  placeholder="main"
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400">仓库内文件路径</label>
                <input
                  type="text"
                  value={config.filePath}
                  onChange={(e) => onChangeConfig({ ...config, filePath: e.target.value })}
                  placeholder="data/download-history.json"
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-zinc-400">
                Gist ID（支持直接粘贴网址，或留空点推送自动新建）
              </label>
              <input
                type="text"
                value={config.gistId}
                onChange={(e) => onChangeConfig({ ...config, gistId: e.target.value })}
                placeholder="例如：a1b2c3d4e5f6...（留空则自动新建私有 Gist）"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3.5 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
            <input
              type="checkbox"
              checked={config.autoPushAfterZip}
              onChange={(e) => onChangeConfig({ ...config, autoPushAfterZip: e.target.checked })}
              className="h-4 w-4 rounded border-zinc-600 bg-[#090A0F] text-amber-500 focus:ring-amber-500"
            />
            <span>每次打包 ZIP 下载完成后，自动将最新去重记录推送至 GitHub</span>
          </label>
        </div>

        {/* Right Side: Sync Actions & Status */}
        <div className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#090A0F]/60 p-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-zinc-200">
              <GitBranch className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold">即时双向同步操作</h3>
            </div>

            <div className="space-y-1.5 text-xs text-zinc-400 tabular-nums">
              <div>本地已缓存封面记录：{localHistory.length} 条</div>
              <div>
                上次云端同步时间：
                {config.lastSyncedAt
                  ? new Date(config.lastSyncedAt).toLocaleString('zh-CN')
                  : '尚未同步'}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={handlePull}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#1A1D28] px-4 py-2 text-xs font-medium text-zinc-100 hover:border-amber-500/50 disabled:opacity-50"
              >
                {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudDownload className="h-3.5 w-3.5 text-amber-400" />}
                从 GitHub 拉取并合并
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={handlePush}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
                立即推送本地记录到 GitHub
              </button>
            </div>

            {feedback && (
              <p className={`text-xs ${feedback.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                {feedback.text}
              </p>
            )}
          </div>

          <div className="mt-6 border-t border-white/[0.06] pt-4 text-[11px] leading-relaxed text-zinc-500">
            权限提示：如同步到仓库，请为 Fine-grained PAT 授予该仓库的 <code className="font-mono text-zinc-300">Contents: Read and write</code> 权限；如同步到 Gist，需使用经典 Token 勾选 <code className="font-mono text-zinc-300">gist</code>（或 Fine-grained Token 的 <code className="font-mono text-zinc-300">Account → Gists: Read and write</code>）。Token 仅保存在浏览器 <code className="font-mono text-zinc-300">localStorage</code>，绝不会上传至任何第三方服务。
          </div>
        </div>
      </div>
    </section>
  );
};
