import React, { useState } from 'react';
import { Check, Copy, Globe, ShieldCheck } from 'lucide-react';
import type { ProxyConfig } from '../types/comic';
import {
  CLOUDFLARE_WORKER_TEMPLATE,
  fetchPageHtml,
  PUBLIC_CORS_PROXIES,
} from '../utils/networkClient';

interface ProxySettingsViewProps {
  config: ProxyConfig;
  onChangeConfig: (next: ProxyConfig) => void;
}

export const ProxySettingsView: React.FC<ProxySettingsViewProps> = ({
  config,
  onChangeConfig,
}) => {
  const [copiedWorker, setCopiedWorker] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  const handleCopyWorker = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_TEMPLATE);
      setCopiedWorker(true);
      window.setTimeout(() => setCopiedWorker(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = CLOUDFLARE_WORKER_TEMPLATE;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedWorker(true);
        window.setTimeout(() => setCopiedWorker(false), 2000);
      } catch {
        setTestResult({
          ok: false,
          message: '浏览器限制自动复制，请直接选中下方代码块复制。',
        });
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const { html, via } = await fetchPageHtml(
        'https://leagueofcomicgeeks.com/comics/series/168170/transformers',
        config
      );
      setTestResult({
        ok: true,
        message: `连通测试成功：通过「${via}」成功读取页面（${Math.round(html.length / 1024)} KB）。`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '测试失败，建议配置自定义 Worker 或使用源码导入模式。',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
        <div className="border-b border-white/[0.06] pb-4">
          <p className="text-xs font-medium text-amber-400">防爬虫与跨域网关</p>
          <h2 className="mt-1 font-display text-2xl font-bold text-white">
            代理模式与请求限速配置
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            GitHub Pages 为纯静态环境，所有请求需经由自定义 Cloudflare Worker 或公共 CORS 代理转发，同时采用随机延时抖动规避目标站点限流。
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Proxy Mode & Worker URL */}
          <div className="space-y-5">
            <div>
              <label className="block text-xs font-medium text-zinc-300">首选转发通道</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, mode: 'public_pool' })}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    config.mode === 'public_pool'
                      ? 'border-amber-500/60 bg-amber-500/10 text-white'
                      : 'border-white/[0.08] bg-[#090A0F] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-xs font-semibold">公共 CORS 代理池</div>
                  <div className="mt-1 text-[11px] text-zinc-500">开箱即用，自动多节点容灾切换</div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, mode: 'worker' })}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    config.mode === 'worker'
                      ? 'border-amber-500/60 bg-amber-500/10 text-white'
                      : 'border-white/[0.08] bg-[#090A0F] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-xs font-semibold">自定义 Cloudflare Worker</div>
                  <div className="mt-1 text-[11px] text-zinc-500">独立节点，请求头伪装且最稳定</div>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Cloudflare Worker 地址（在 Worker 模式优先使用）
              </label>
              <input
                type="url"
                value={config.workerUrl}
                onChange={(e) => onChangeConfig({ ...config, workerUrl: e.target.value })}
                placeholder="https://locg-proxy.your-name.workers.dev"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3.5 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                公共代理优先节点
              </label>
              <select
                value={config.publicProxyIndex}
                onChange={(e) =>
                  onChangeConfig({ ...config, publicProxyIndex: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#090A0F] px-3.5 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
              >
                {PUBLIC_CORS_PROXIES.map((p, idx) => (
                  <option key={p.id} value={idx}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isTesting}
                onClick={handleTestConnection}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5" />
                {isTesting ? '正在测试连通性...' : '测试抓取 Transformers 系列页'}
              </button>
            </div>

            {testResult && (
              <p className={`text-xs ${testResult.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                {testResult.message}
              </p>
            )}
          </div>

          {/* Right Column: Anti-bot Rate Limiting */}
          <div className="space-y-5 rounded-xl border border-white/[0.06] bg-[#090A0F]/60 p-5">
            <div className="flex items-center gap-2 text-zinc-200">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold">防爬虫限速策略（随机间隔抖动）</h3>
            </div>

            <div>
              <div className="flex justify-between text-xs text-zinc-400">
                <span>单次请求最小冷却时间</span>
                <span className="font-mono text-amber-400 tabular-nums">{config.minDelayMs} ms</span>
              </div>
              <input
                type="range"
                min={300}
                max={4000}
                step={100}
                value={config.minDelayMs}
                onChange={(e) => {
                  const nextMin = Number(e.target.value);
                  onChangeConfig({
                    ...config,
                    minDelayMs: nextMin,
                    maxDelayMs: Math.max(nextMin, config.maxDelayMs),
                  });
                }}
                className="mt-2 w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-zinc-400">
                <span>单次请求最大冷却时间</span>
                <span className="font-mono text-amber-400 tabular-nums">{config.maxDelayMs} ms</span>
              </div>
              <input
                type="range"
                min={500}
                max={6000}
                step={100}
                value={config.maxDelayMs}
                onChange={(e) => {
                  const nextMax = Number(e.target.value);
                  onChangeConfig({
                    ...config,
                    maxDelayMs: nextMax,
                    minDelayMs: Math.min(config.minDelayMs, nextMax),
                  });
                }}
                className="mt-2 w-full accent-amber-500"
              />
            </div>

            <div className="border-t border-white/[0.06] pt-4 text-xs leading-relaxed text-zinc-400">
              每次读取单期或变体页面前，队列都会自动等待区间内的随机毫秒数，避免固定频率触发 Cloudflare WAF 阈值；一旦遭遇 403/429 或人机质询，会自动暂停该期并保留当前已抓取成果。
            </div>
          </div>
        </div>
      </section>

      {/* Cloudflare Worker One-Click Copy Script */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-display text-lg font-bold text-white">
              附带：免费 Cloudflare Worker 部署代码
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              登录 Cloudflare Dashboard → Workers & Pages → 创建 Worker → 粘贴以下代码并部署，将生成的 `.workers.dev` 域名填回上方即可。
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyWorker}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1D28] px-3.5 py-2 text-xs font-medium text-amber-400 hover:bg-amber-500 hover:text-zinc-950 whitespace-nowrap shrink-0"
          >
            {copiedWorker ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedWorker ? '已复制脚本' : '一键复制 Worker 代码'}
          </button>
        </div>

        <pre className="mt-4 max-h-80 overflow-auto rounded-lg border border-white/[0.08] bg-[#090A0F] p-4 font-mono text-xs leading-relaxed text-zinc-300">
          {CLOUDFLARE_WORKER_TEMPLATE}
        </pre>
      </section>

      {/* GitHub Pages Deployment Guide */}
      <section className="rounded-xl border border-white/[0.08] bg-[#12141C] p-6">
        <h3 className="font-display text-lg font-bold text-white">GitHub Pages 部署说明</h3>
        <ol className="mt-3 list-inside list-decimal space-y-2 text-xs leading-relaxed text-zinc-400">
          <li>本项目已配置相对路径构建（<code className="font-mono text-zinc-200">base: './'</code>）并附带 <code className="font-mono text-zinc-200">.github/workflows/deploy.yml</code> 自动发布工作流。</li>
          <li>将源码推送至您的 GitHub 仓库 <code className="font-mono text-zinc-200">main</code> 分支。</li>
          <li>在仓库的 <strong className="text-zinc-200">Settings → Pages → Build and deployment</strong> 中，将 Source 选择为 <strong className="text-zinc-200">GitHub Actions</strong>，即可自动构建并上线静态网页。</li>
        </ol>
      </section>
    </div>
  );
};
