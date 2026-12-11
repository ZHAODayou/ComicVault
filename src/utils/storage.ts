import type {
  DownloadHistoryRecord,
  GitHubSyncConfig,
  ProxyConfig,
  SeriesPreset,
} from '../types/comic';

const HISTORY_STORAGE_KEY = 'comicvault_download_history_v1';
const PROXY_CONFIG_KEY = 'comicvault_proxy_config_v1';
const GITHUB_SYNC_KEY = 'comicvault_github_sync_v1';
const PRESETS_KEY = 'comicvault_series_presets_v1';

export const DEFAULT_SERIES_PRESETS: SeriesPreset[] = [
  {
    id: '168170',
    name: 'Transformers (Skybound / Image)',
    url: 'https://leagueofcomicgeeks.com/comics/series/168170/transformers',
    publisher: 'Image Comics',
  },
  {
    id: '170336',
    name: 'Ultimate Spider-Man (2024)',
    url: 'https://leagueofcomicgeeks.com/comics/series/170336/ultimate-spider-man',
    publisher: 'Marvel Comics',
  },
  {
    id: '179923',
    name: 'Absolute Batman',
    url: 'https://leagueofcomicgeeks.com/comics/series/179923/absolute-batman',
    publisher: 'DC Comics',
  },
];

export const DEFAULT_PROXY_CONFIG: ProxyConfig = {
  mode: 'public_pool',
  workerUrl: '',
  publicProxyIndex: 0,
  minDelayMs: 1100,
  maxDelayMs: 2000,
  deepFetchVariants: false,
};

export const DEFAULT_GITHUB_SYNC_CONFIG: GitHubSyncConfig = {
  enabled: false,
  target: 'repo',
  token: '',
  owner: '',
  repo: '',
  branch: 'main',
  filePath: 'data/download-history.json',
  gistId: '',
  autoPushAfterZip: true,
};

export function loadHistory(): DownloadHistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && typeof r === 'object' && typeof r.uniqueKey === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveHistory(records: DownloadHistoryRecord[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota / restricted iframe storage errors
  }
}

export function mergeHistoryRecords(
  existing: DownloadHistoryRecord[],
  incoming: DownloadHistoryRecord[]
): DownloadHistoryRecord[] {
  const map = new Map<string, DownloadHistoryRecord>();
  for (const rec of existing) {
    if (rec && typeof rec === 'object' && typeof rec.uniqueKey === 'string' && rec.uniqueKey) {
      map.set(rec.uniqueKey, rec);
    }
  }
  for (const rec of incoming) {
    if (rec && typeof rec === 'object' && typeof rec.uniqueKey === 'string' && rec.uniqueKey) {
      map.set(rec.uniqueKey, rec);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (new Date(b.downloadedAt).getTime() || 0) - (new Date(a.downloadedAt).getTime() || 0)
  );
}

export function loadProxyConfig(): ProxyConfig {
  try {
    const raw = localStorage.getItem(PROXY_CONFIG_KEY);
    if (!raw) return DEFAULT_PROXY_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PROXY_CONFIG;
    return {
      mode: parsed.mode === 'worker' ? 'worker' : 'public_pool',
      workerUrl: typeof parsed.workerUrl === 'string' ? parsed.workerUrl : '',
      publicProxyIndex:
        typeof parsed.publicProxyIndex === 'number' && Number.isFinite(parsed.publicProxyIndex)
          ? Math.max(0, Math.floor(parsed.publicProxyIndex))
          : DEFAULT_PROXY_CONFIG.publicProxyIndex,
      minDelayMs:
        typeof parsed.minDelayMs === 'number' && Number.isFinite(parsed.minDelayMs)
          ? parsed.minDelayMs
          : DEFAULT_PROXY_CONFIG.minDelayMs,
      maxDelayMs:
        typeof parsed.maxDelayMs === 'number' && Number.isFinite(parsed.maxDelayMs)
          ? parsed.maxDelayMs
          : DEFAULT_PROXY_CONFIG.maxDelayMs,
      deepFetchVariants: Boolean(parsed.deepFetchVariants),
    };
  } catch {
    return DEFAULT_PROXY_CONFIG;
  }
}

export function saveProxyConfig(config: ProxyConfig): void {
  try {
    localStorage.setItem(PROXY_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore restricted storage errors
  }
}

export function loadGitHubSyncConfig(): GitHubSyncConfig {
  try {
    const raw = localStorage.getItem(GITHUB_SYNC_KEY);
    if (!raw) return DEFAULT_GITHUB_SYNC_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_GITHUB_SYNC_CONFIG;
    return {
      enabled: Boolean(parsed.enabled),
      target: parsed.target === 'gist' ? 'gist' : 'repo',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      owner: typeof parsed.owner === 'string' ? parsed.owner : '',
      repo: typeof parsed.repo === 'string' ? parsed.repo : '',
      branch: typeof parsed.branch === 'string' && parsed.branch ? parsed.branch : DEFAULT_GITHUB_SYNC_CONFIG.branch,
      filePath:
        typeof parsed.filePath === 'string' && parsed.filePath
          ? parsed.filePath
          : DEFAULT_GITHUB_SYNC_CONFIG.filePath,
      gistId: typeof parsed.gistId === 'string' ? parsed.gistId : '',
      autoPushAfterZip:
        typeof parsed.autoPushAfterZip === 'boolean'
          ? parsed.autoPushAfterZip
          : DEFAULT_GITHUB_SYNC_CONFIG.autoPushAfterZip,
      ...(typeof parsed.lastSyncedAt === 'string' ? { lastSyncedAt: parsed.lastSyncedAt } : {}),
    };
  } catch {
    return DEFAULT_GITHUB_SYNC_CONFIG;
  }
}

export function saveGitHubSyncConfig(config: GitHubSyncConfig): void {
  try {
    localStorage.setItem(GITHUB_SYNC_KEY, JSON.stringify(config));
  } catch {
    // Ignore restricted storage errors
  }
}

export function loadSeriesPresets(): SeriesPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return DEFAULT_SERIES_PRESETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SERIES_PRESETS;
  } catch {
    return DEFAULT_SERIES_PRESETS;
  }
}

export function saveSeriesPresets(presets: SeriesPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore restricted storage errors
  }
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(base64: string): string {
  const clean = base64.replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function githubHeaders(token: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
  if (token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

export function normalizeGistId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Strip hash/query if user pasted a full gist.github.com URL
  const withoutHash = trimmed.split('#')[0].split('?')[0].replace(/\/+$/, '');
  if (withoutHash.includes('/')) {
    const parts = withoutHash.split('/').filter(Boolean);
    return parts[parts.length - 1] || trimmed;
  }
  return withoutHash;
}

/**
 * Pull download history JSON from GitHub Repository Contents API or GitHub Gist.
 */
export async function pullHistoryFromGitHub(
  config: GitHubSyncConfig
): Promise<DownloadHistoryRecord[]> {
  if (config.target === 'gist') {
    const cleanGistId = normalizeGistId(config.gistId);
    if (!cleanGistId) {
      throw new Error('请填写 GitHub Gist ID（或留空直接点「推送」自动创建新私有 Gist）');
    }
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cleanGistId)}`, {
      headers: githubHeaders(config.token),
    });
    if (res.status === 404) {
      throw new Error(
        '读取 Gist 失败（HTTP 404）：找不到该 Gist，请确认 ID 正确且 Token 拥有 gist 权限（若是私有 Gist，需当前账号的 Token 才可读）'
      );
    }
    if (!res.ok) {
      throw new Error(`读取 Gist 失败（HTTP ${res.status}）`);
    }
    const data = await res.json();
    const files = data.files || {};
    const targetFile =
      files['comicvault-history.json'] ||
      Object.values(files).find((f: unknown) => typeof (f as { content?: string })?.content === 'string');
    if (!targetFile || !(targetFile as { content?: string }).content) {
      return [];
    }
    const parsed = JSON.parse((targetFile as { content: string }).content);
    return Array.isArray(parsed) ? parsed : [];
  }

  // Repository Contents API
  if (!config.owner.trim() || !config.repo.trim()) {
    throw new Error('请填写 GitHub 用户名（Owner）与仓库名（Repo）');
  }
  const cleanPath = config.filePath.trim().replace(/^\/+/, '') || 'data/download-history.json';
  const branch = config.branch.trim() || 'main';
  const url = `https://api.github.com/repos/${config.owner.trim()}/${config.repo.trim()}/contents/${cleanPath}?ref=${encodeURIComponent(branch)}`;

  const res = await fetch(url, {
    headers: githubHeaders(config.token),
  });
  if (res.status === 404) {
    // File does not exist yet in repo
    return [];
  }
  if (!res.ok) {
    throw new Error(`读取 GitHub 仓库档案失败（HTTP ${res.status}）`);
  }
  const data = await res.json();
  if (!data.content) return [];
  const jsonText = base64ToUtf8(data.content);
  const parsed = JSON.parse(jsonText);
  return Array.isArray(parsed) ? parsed : [];
}

/**
 * Push download history JSON back to GitHub Repository or Gist.
 */
export async function pushHistoryToGitHub(
  config: GitHubSyncConfig,
  records: DownloadHistoryRecord[]
): Promise<{ syncedAt: string; count: number; createdGistId?: string }> {
  if (!config.token.trim()) {
    throw new Error('写入 GitHub 需要提供 Personal Access Token（PAT）');
  }

  const serialized = JSON.stringify(records, null, 2);

  if (config.target === 'gist') {
    const cleanGistId = normalizeGistId(config.gistId);

    // Auto-create a new Secret Gist if Gist ID is left empty
    if (!cleanGistId) {
      const createRes = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: githubHeaders(config.token),
        body: JSON.stringify({
          description: 'ComicVault 漫画封面下载去重档案',
          public: false,
          files: {
            'comicvault-history.json': {
              content: serialized,
            },
          },
        }),
      });
      if (!createRes.ok) {
        const errText = await createRes.text();
        throw new Error(
          `自动创建私有 Gist 失败（HTTP ${createRes.status}）：请确认 Token 已勾选 gist 写权限（${errText.slice(0, 100)}）`
        );
      }
      const created = (await createRes.json()) as { id?: string };
      return {
        syncedAt: new Date().toISOString(),
        count: records.length,
        createdGistId: created.id,
      };
    }

    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cleanGistId)}`, {
      method: 'PATCH',
      headers: githubHeaders(config.token),
      body: JSON.stringify({
        files: {
          'comicvault-history.json': {
            content: serialized,
          },
        },
      }),
    });
    if (res.status === 404) {
      throw new Error(
        '提交到 Gist 失败（HTTP 404）：找不到或无权写入该 Gist。请检查：① Token 是否勾选了 gist 写权限（Fine-grained Token 需打开 Account permissions → Gists: Read and write，或改用 Classic Token 勾选 gist）；② Gist ID 是否填成整条网址或其它账号的 Gist（可清空 Gist ID 直接点推送让系统自动新建一个私有 Gist）。'
      );
    }
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`提交到 Gist 失败（HTTP ${res.status}）：${errText.slice(0, 120)}`);
    }
    return { syncedAt: new Date().toISOString(), count: records.length };
  }

  // Repository Contents API (create or update with SHA)
  if (!config.owner.trim() || !config.repo.trim()) {
    throw new Error('请填写 GitHub 用户名（Owner）与仓库名（Repo）');
  }
  const cleanPath = config.filePath.trim().replace(/^\/+/, '') || 'data/download-history.json';
  const branch = config.branch.trim() || 'main';
  const apiUrl = `https://api.github.com/repos/${config.owner.trim()}/${config.repo.trim()}/contents/${cleanPath}`;

  // Fetch existing file SHA if present
  let existingSha: string | undefined;
  const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    headers: githubHeaders(config.token),
  });
  if (checkRes.ok) {
    const checkData = await checkRes.json();
    existingSha = checkData.sha;
  }

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: githubHeaders(config.token),
    body: JSON.stringify({
      message: `chore(archive): sync ${records.length} comic cover records via ComicVault`,
      content: utf8ToBase64(serialized),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`提交到 GitHub 仓库失败（HTTP ${putRes.status}）：${errText.slice(0, 140)}`);
  }

  return { syncedAt: new Date().toISOString(), count: records.length };
}
