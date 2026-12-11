import type { CoverCategory, CoverVariant } from '../types/comic';

export const LOCG_BASE_URL = 'https://leagueofcomicgeeks.com';

export const CATEGORY_LABELS: Record<CoverCategory, string> = {
  main: '主封面',
  open_order: 'Open Order',
  incentive: 'Incentive',
  retailer_exclusive: 'Retailer Exclusives',
  reprint: 'Reprints',
  event_exclusive: 'Event Exclusives',
  miscellaneous: 'Miscellaneous Covers',
  blind_bag: 'Blind Bag Outcomes',
};

/**
 * Sanitize a file or folder name segment while keeping #, spaces, Unicode letters (e.g. Björn).
 */
export function sanitizeFileName(input: string): string {
  return input
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .replace(/\.+$/, '')
    .trim();
}

/**
 * Normalize issue folder name, e.g. "39" -> "#39", "#39" -> "#39", "Annual 1" -> "#Annual 1"
 */
export function formatIssueFolder(issueNumber: string): string {
  const cleaned = sanitizeFileName(issueNumber);
  if (!cleaned) return '#0';
  return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
}

/**
 * Build standard folder path: e.g. "Transformers/#39"
 */
export function buildFolderPath(seriesName: string, issueNumber: string): string {
  const cleanSeries = sanitizeFileName(seriesName) || 'Comics';
  const cleanIssue = formatIssueFolder(issueNumber);
  return `${cleanSeries}/${cleanIssue}`;
}

/**
 * Normalize a relative or protocol-relative URL against leagueofcomicgeeks.com.
 */
export function normalizeLocgUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${LOCG_BASE_URL}${trimmed}`;
  }
  return `${LOCG_BASE_URL}/${trimmed}`;
}

/**
 * Upgrade thumbnail/medium S3 cover URLs to the large cover image URL.
 * Example:
 *  - https://s3.amazonaws.com/comicgeeks/comics/covers/medium-5776090.jpg -> large-5776090.jpg
 *  - https://s3.amazonaws.com/comicgeeks/comics/covers/small-8822364.jpg -> large-8822364.jpg
 */
export function upgradeToLargeCoverUrl(rawUrl: string, fallbackId?: string): string {
  const normalized = normalizeLocgUrl(rawUrl);
  if (normalized) {
    // Strip trailing query cache buster only on S3 cover URLs if needed, keep extension
    const upgraded = normalized.replace(
      /(\/comics\/covers\/)(?:small|medium|thumb|icon)-(\d+\.(?:jpg|jpeg|png|webp))/i,
      '$1large-$2'
    );
    return upgraded;
  }
  if (fallbackId) {
    return `https://s3.amazonaws.com/comicgeeks/comics/covers/large-${fallbackId}.jpg`;
  }
  return '';
}

/**
 * Extract file extension from a cover image URL. Defaults to "jpg".
 */
export function getImageExtension(imageUrl: string): string {
  try {
    const pathname = new URL(imageUrl).pathname.toLowerCase();
    const match = pathname.match(/\.(jpg|jpeg|png|webp)$/i);
    if (match) {
      return match[1] === 'jpeg' ? 'jpg' : match[1];
    }
  } catch {
    const match = imageUrl.toLowerCase().match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
    if (match) {
      return match[1] === 'jpeg' ? 'jpg' : match[1];
    }
  }
  return 'jpg';
}

/**
 * Extract seriesId and slug from a League of Comic Geeks series URL.
 */
export function parseSeriesUrlInfo(url: string): { seriesId: string; slug: string; cleanUrl: string } | null {
  try {
    const normalized = normalizeLocgUrl(url);
    const parsed = new URL(normalized);
    if (!parsed.hostname.includes('leagueofcomicgeeks.com')) return null;
    const match = parsed.pathname.match(/\/comics\/series\/(\d+)(?:\/([^/?#]+))?/i);
    if (!match) return null;
    return {
      seriesId: match[1],
      slug: match[2] || 'series',
      cleanUrl: `${LOCG_BASE_URL}/comics/series/${match[1]}${match[2] ? `/${match[2]}` : ''}`,
    };
  } catch {
    return null;
  }
}

/**
 * Extract comicId and optional variantId from a League of Comic Geeks comic URL.
 */
export function parseComicUrlInfo(url: string): {
  comicId: string;
  variantId: string | null;
  slug: string;
  baseIssueUrl: string;
} | null {
  try {
    const normalized = normalizeLocgUrl(url);
    const parsed = new URL(normalized);
    const match = parsed.pathname.match(/\/comic\/(\d+)(?:\/([^/?#]+))?/i);
    if (!match) return null;
    const variantId = parsed.searchParams.get('variant');
    return {
      comicId: match[1],
      variantId: variantId ? variantId.trim() : null,
      slug: match[2] || '',
      baseIssueUrl: `${LOCG_BASE_URL}/comic/${match[1]}${match[2] ? `/${match[2]}` : ''}`,
    };
  } catch {
    return null;
  }
}

/**
 * Convert slug like "transformers" or "ultimate-spider-man" to Title Case.
 */
export function titleCaseSlug(slug: string): string {
  if (!slug) return 'Unknown Series';
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Detect Cloudflare / anti-bot challenge HTML responses.
 */
export function isCloudflareChallenge(html: string): boolean {
  const snippet = html.slice(0, 8000).toLowerCase();
  const markers = [
    'just a moment...',
    'cf-browser-verification',
    'attention required! | cloudflare',
    'enable javascript and cookies to continue',
    '_cf_chl_opt',
    'challenge-platform',
    'cf-turnstile',
  ];
  return markers.some((m) => snippet.includes(m));
}

/**
 * Ensure no two variants inside the same folder share an identical sanitized fileName.
 */
export function ensureUniqueFilenames(variants: CoverVariant[]): CoverVariant[] {
  const seen = new Map<string, number>();
  return variants.map((variant) => {
    const cleanBase = sanitizeFileName(variant.fileName) || `${variant.seriesName} ${formatIssueFolder(variant.issueNumber)}`;
    const folderKey = `${variant.folderPath}::${cleanBase.toLowerCase()}`;
    const count = seen.get(folderKey) || 0;
    seen.set(folderKey, count + 1);

    if (count === 0) {
      return { ...variant, fileName: cleanBase };
    }
    const suffix = variant.variantId ? ` (${variant.variantId})` : ` (${count + 1})`;
    return {
      ...variant,
      fileName: sanitizeFileName(`${cleanBase}${suffix}`),
    };
  });
}
