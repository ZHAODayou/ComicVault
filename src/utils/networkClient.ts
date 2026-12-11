import type { ProxyConfig } from '../types/comic';
import { isCloudflareChallenge } from './sanitizer';

export interface PublicProxyPreset {
  id: string;
  name: string;
  buildUrl: (targetUrl: string) => string;
}

export const PUBLIC_CORS_PROXIES: PublicProxyPreset[] = [
  {
    id: 'allorigins',
    name: 'AllOrigins Raw',
    buildUrl: (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  },
  {
    id: 'codetabs',
    name: 'CodeTabs Proxy',
    buildUrl: (url) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
  },
  {
    id: 'corsproxy',
    name: 'CorsProxy.io',
    buildUrl: (url) => `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
  },
];

export const CLOUDFLARE_WORKER_TEMPLATE = `// 部署到 Cloudflare Workers（免费版每天 100,000 次请求）
// 支持透传 HTML 与 S3 高清封面图，内置浏览器请求头伪装，大幅降低防爬虫拦截概率

export default {
  async fetch(request) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const reqUrl = new URL(request.url);
    const targetUrl = reqUrl.searchParams.get("url");

    if (!targetUrl) {
      return new Response(JSON.stringify({ error: "Missing ?url= parameter" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let parsedTarget;
    try {
      parsedTarget = new URL(targetUrl);
    } catch {
      return new Response("Invalid target URL", { status: 400, headers: corsHeaders });
    }

    // 仅允许代理目标漫画站点与 S3 图床，保障 Worker 安全不被滥用
    const allowedHosts = [
      "leagueofcomicgeeks.com",
      "www.leagueofcomicgeeks.com",
      "s3.amazonaws.com",
      "cdn.leagueofcomicgeeks.com"
    ];
    if (!allowedHosts.some((h) => parsedTarget.hostname === h || parsedTarget.hostname.endsWith("." + h))) {
      return new Response("Forbidden host", { status: 403, headers: corsHeaders });
    }

    const upstream = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://leagueofcomicgeeks.com/",
        "Cache-Control": "no-cache"
      },
      redirect: "follow"
    });

    const responseHeaders = new Headers(corsHeaders);
    const contentType = upstream.headers.get("Content-Type");
    if (contentType) responseHeaders.set("Content-Type", contentType);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  },
};`;

export class AntiBotBlockedError extends Error {
  public targetUrl: string;
  public statusCode?: number;

  constructor(message: string, targetUrl: string, statusCode?: number) {
    super(message);
    this.name = 'AntiBotBlockedError';
    this.targetUrl = targetUrl;
    this.statusCode = statusCode;
  }
}

export function buildWorkerFetchUrl(workerBaseUrl: string, targetUrl: string): string {
  const clean = workerBaseUrl.trim().replace(/\/+$/, '');
  if (!clean) return targetUrl;
  const separator = clean.includes('?') ? '&' : '?';
  return `${clean}${separator}url=${encodeURIComponent(targetUrl)}`;
}

/**
 * Sleep with randomized jitter to stay respectful of rate limits and avoid anti-bot spikes.
 */
export function sleepWithJitter(minMs: number, maxMs: number, signal?: AbortSignal): Promise<void> {
  const low = Math.max(200, Math.min(minMs, maxMs));
  const high = Math.max(low, maxMs);
  const delay = Math.floor(low + Math.random() * (high - low));

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delay);

    function onAbort() {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function combineSignals(outer?: AbortSignal, timeoutMs = 10000): {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onOuterAbort = () => controller.abort();
  if (outer) {
    if (outer.aborted) {
      controller.abort();
    } else {
      outer.addEventListener('abort', onOuterAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    },
    didTimeout: () => timedOut,
  };
}

/**
 * Fetch HTML text via either the user's custom Cloudflare Worker or public CORS proxy pool.
 */
export async function fetchPageHtml(
  targetUrl: string,
  config: ProxyConfig,
  signal?: AbortSignal
): Promise<{ html: string; via: string }> {
  const attempts: Array<{ name: string; fetchUrl: string }> = [];

  if (config.mode === 'worker' && config.workerUrl.trim()) {
    attempts.push({
      name: '自定义 Cloudflare Worker',
      fetchUrl: buildWorkerFetchUrl(config.workerUrl, targetUrl),
    });
  }

  // Order public proxies starting from preferred index
  const ordered = [
    ...PUBLIC_CORS_PROXIES.slice(config.publicProxyIndex),
    ...PUBLIC_CORS_PROXIES.slice(0, config.publicProxyIndex),
  ];
  for (const preset of ordered) {
    attempts.push({
      name: preset.name,
      fetchUrl: preset.buildUrl(targetUrl),
    });
  }

  let lastError: Error | null = null;
  let sawAntiBot = false;
  const failureNotes: string[] = [];

  for (const attempt of attempts) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const perAttempt = combineSignals(signal, 10000);
    try {
      const res = await fetch(attempt.fetchUrl, {
        method: 'GET',
        signal: perAttempt.signal,
      });

      if (res.status === 401) {
        failureNotes.push(`${attempt.name}: 需付费Key(401)`);
        lastError = new Error(`${attempt.name} 需要 API Key（401）`);
        continue;
      }

      if (res.status === 403 || res.status === 429 || res.status === 503 || (res.status >= 520 && res.status <= 526)) {
        sawAntiBot = true;
        failureNotes.push(`${attempt.name}: 被拦截(${res.status})`);
        lastError = new AntiBotBlockedError(
          `节点 ${attempt.name} 返回 ${res.status}（触发 Cloudflare 拦截或限流）`,
          targetUrl,
          res.status
        );
        continue;
      }

      if (!res.ok) {
        failureNotes.push(`${attempt.name}: HTTP ${res.status}`);
        lastError = new Error(`节点 ${attempt.name} 请求失败（HTTP ${res.status}）`);
        continue;
      }

      const html = await res.text();
      if (!html || html.length < 200) {
        failureNotes.push(`${attempt.name}: 响应过短`);
        lastError = new Error(`节点 ${attempt.name} 返回内容过短`);
        continue;
      }

      if (isCloudflareChallenge(html)) {
        sawAntiBot = true;
        failureNotes.push(`${attempt.name}: Cloudflare质询页`);
        lastError = new AntiBotBlockedError(
          `目标站点返回了 Cloudflare 人机验证页（${attempt.name}）`,
          targetUrl,
          403
        );
        continue;
      }

      return { html, via: attempt.name };
    } catch (err) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (perAttempt.didTimeout()) {
        failureNotes.push(`${attempt.name}: 超时(10s)`);
        lastError = new Error(`节点 ${attempt.name} 请求超时`);
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        failureNotes.push(`${attempt.name}: 网络异常`);
        lastError = new Error(`节点 ${attempt.name} 请求失败（${msg}）`);
      }
    } finally {
      perAttempt.cleanup();
    }
  }

  const summary = failureNotes.join(' / ');
  const advice =
    config.mode === 'worker' && config.workerUrl.trim()
      ? `所有节点均失败（${summary}），建议直接点击「贴入源码」导入该期 HTML`
      : `公共代理无法绕过目标站 Cloudflare 防护（${summary}），请在「代理设置」配置自建 Worker 或点击「贴入源码」`;

  if (sawAntiBot || lastError instanceof AntiBotBlockedError) {
    throw new AntiBotBlockedError(advice, targetUrl, 403);
  }
  throw new AntiBotBlockedError(advice, targetUrl);
}

/**
 * Fetch image binary Blob for ZIP packaging.
 * Strategy: Try direct CORS fetch from S3 first (fast, zero proxy load), then fallback to Worker / CORS proxy.
 */
export async function fetchImageBlob(
  imageUrl: string,
  config: ProxyConfig,
  signal?: AbortSignal
): Promise<Blob> {
  const candidates: string[] = [imageUrl];

  if (config.mode === 'worker' && config.workerUrl.trim()) {
    candidates.push(buildWorkerFetchUrl(config.workerUrl, imageUrl));
  }

  for (const preset of PUBLIC_CORS_PROXIES) {
    candidates.push(preset.buildUrl(imageUrl));
  }

  let lastErr: unknown = null;
  for (const url of candidates) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const res = await fetch(url, { method: 'GET', mode: 'cors', signal });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const blob = await res.blob();
      if (blob.size > 500 && (!blob.type || blob.type.startsWith('image/') || blob.type === 'application/octet-stream')) {
        return blob;
      }
      lastErr = new Error(`非有效图片响应 (${blob.type || 'unknown'}, ${blob.size}B)`);
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('图片下载失败');
}
