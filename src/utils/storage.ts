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
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(records: DownloadHistoryRecord[]): void {
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
}

export function mergeHistoryRecords(
  existing: DownloadHistoryRecord[],
  incoming: DownloadHistoryRecord[]
): DownloadHistoryRecord[] {
  const map = new Map<string, DownloadHistoryRecord>();
  for (const rec of existing) {
    map.set(rec.uniqueKey, rec);
  }
  for (const rec of incoming) {
    if (rec && rec.uniqueKey) {
      map.set(rec.uniqueKey, rec);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.downloadedAt).getTime() - new Date(a.downloadedAt).getTime()
  );
}

export function loadProxyConfig(): ProxyConfig {
  try {
    const raw = localStorage.getItem(PROXY_CONFIG_KEY);
    if (!raw) return DEFAULT_PROXY_CONFIG;
    return { ...DEFAULT_PROXY_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PROXY_CONFIG;
  }
}

export function saveProxyConfig(config: ProxyConfig): void {
  localStorage.setItem(PROXY_CONFIG_KEY, JSON.stringify(config));
}

export function loadGitHubSyncConfig(): GitHubSyncConfig {
  try {
    const raw = localStorage.getItem(GITHUB_SYNC_KEY);
    if (!raw) return DEFAULT_GITHUB_SYNC_CONFIG;
    return { ...DEFAULT_GITHUB_SYNC_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_GITHUB_SYNC_CONFIG;
  }
}

export function saveGitHubSyncConfig(config: GitHubSyncConfig): void {
  localStorage.setItem(GITHUB_SYNC_KEY, JSON.stringify(config));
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
  localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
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

/**
 * Pull download history JSON from GitHub Repository Contents API or GitHub Gist.
 */
export async function pullHistoryFromGitHub(
  config: GitHubSyncConfig
): Promise<DownloadHistoryRecord[]> {
  if (config.target === 'gist') {
    if (!config.gistId.trim()) {
      throw new Error('请填写 GitHub Gist ID');
    }
    const res = await fetch(`https://api.github.com/gists/${config.gistId.trim()}`, {
      headers: githubHeaders(config.token),
    });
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
): Promise<{ syncedAt: string; count: number }> {
  if (!config.token.trim()) {
    throw new Error('写入 GitHub 需要提供 Personal Access Token（PAT）');
  }

  const serialized = JSON.stringify(records, null, 2);

  if (config.target === 'gist') {
    if (!config.gistId.trim()) {
      throw new Error('请填写 GitHub Gist ID');
    }
    const res = await fetch(`https://api.github.com/gists/${config.gistId.trim()}`, {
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
