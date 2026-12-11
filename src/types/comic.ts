export type CoverCategory =
  | 'main'
  | 'open_order'
  | 'incentive'
  | 'retailer_exclusive'
  | 'reprint'
  | 'event_exclusive'
  | 'miscellaneous'
  | 'blind_bag';

export type IssueParseStatus =
  | 'idle'
  | 'queued'
  | 'fetching'
  | 'done'
  | 'blocked'
  | 'error';

export type ProxyMode = 'worker' | 'public_pool';

export interface SeriesPreset {
  id: string;
  name: string;
  url: string;
  publisher?: string;
}

export interface ComicIssue {
  comicId: string;
  issueNumber: string;
  numericOrder: number;
  displayTitle: string;
  issueUrl: string;
  releaseDate: string;
  thumbUrl: string;
  selected: boolean;
  parseStatus: IssueParseStatus;
  errorMessage?: string;
  variantCount?: number;
  embeddedVariants?: CoverVariant[];
  parsedSource?: 'network' | 'series_cache' | 'manual_html';
}

export interface SeriesInfo {
  seriesId: string;
  seriesName: string;
  seriesUrl: string;
  fetchedAt: string;
  expectedTotal?: number;
  importedFromViewSource?: boolean;
  paginationMeta?: {
    seriesId: string;
    nextOffset: number;
    view: string;
    list: string;
  };
  issues: ComicIssue[];
}

export interface CoverVariant {
  uniqueKey: string; // e.g., "5776090:main" or "5776090:8822364"
  comicId: string;
  variantId: string | null;
  issueNumber: string;
  seriesName: string;
  category: CoverCategory;
  categoryLabel: string;
  rawTitle: string;
  fileName: string; // Editable filename without extension
  folderPath: string; // e.g., "Transformers/#39"
  pageUrl: string;
  imageUrl: string;
  thumbUrl: string;
  alreadyDownloaded: boolean;
  checkedForDownload: boolean;
  deepFetched: boolean;
}

export interface DownloadHistoryRecord {
  uniqueKey: string;
  comicId: string;
  variantId: string | null;
  seriesName: string;
  issueNumber: string;
  category: CoverCategory;
  coverTitle: string;
  folderPath: string;
  imageUrl: string;
  pageUrl: string;
  downloadedAt: string;
}

export interface ProxyConfig {
  mode: ProxyMode;
  workerUrl: string;
  publicProxyIndex: number;
  minDelayMs: number;
  maxDelayMs: number;
  deepFetchVariants: boolean;
}

export type GitHubSyncTarget = 'repo' | 'gist';

export interface GitHubSyncConfig {
  enabled: boolean;
  target: GitHubSyncTarget;
  token: string;
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  gistId: string;
  autoPushAfterZip: boolean;
  lastSyncedAt?: string;
}

export interface ZipProgress {
  phase: 'idle' | 'fetching_images' | 'compressing' | 'done' | 'error';
  completed: number;
  total: number;
  currentFile: string;
  failedItems: Array<{ fileName: string; imageUrl: string; reason: string }>;
}
