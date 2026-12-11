import type { ComicIssue, CoverCategory, CoverVariant, SeriesInfo } from '../types/comic';
import {
  buildFolderPath,
  CATEGORY_LABELS,
  ensureUniqueFilenames,
  normalizeLocgUrl,
  parseComicUrlInfo,
  parseSeriesUrlInfo,
  sanitizeFileName,
  titleCaseSlug,
  upgradeToLargeCoverUrl,
} from './sanitizer';

function cleanText(raw: string | null | undefined): string {
  return (raw || '').replace(/\s+/g, ' ').trim();
}

function decodeQuotedPrintableUtf8(qpBody: string): string {
  // Remove quoted-printable soft line breaks
  const joined = qpBody.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    const ch = joined[i];
    if (ch === '=' && i + 2 < joined.length && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = joined.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else {
        const encoded = new TextEncoder().encode(ch);
        for (const b of encoded) bytes.push(b);
      }
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
}

/**
 * Normalizes raw HTML pasted or uploaded by users:
 * 1. Decodes Blink MHTML files (e.g., Chrome "Save page as" on view-source: pages)
 * 2. Unwraps Chrome/Edge `view-source:` syntax-highlighted table DOM (`td.line-content`) back into real HTML
 */
export function unwrapSourceHtml(rawInput: string): {
  html: string;
  fromViewSource: boolean;
  snapshotUrl?: string;
} {
  let content = rawInput || '';
  let fromViewSource = false;
  let snapshotUrl: string | undefined;

  // 1. Detect MHTML envelope
  if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(content.slice(0, 4000)) || /^From:\s*<Saved by Blink>/i.test(content)) {
    const locMatch = content.slice(0, 4000).match(/^(?:Snapshot-Content-Location|Content-Location):\s*(\S+)/im);
    if (locMatch) {
      snapshotUrl = locMatch[1].trim();
    }

    const htmlPartIdx = content.search(/Content-Type:\s*text\/html/i);
    if (htmlPartIdx !== -1) {
      const afterHeader = content.slice(htmlPartIdx);
      const bodyMatch = afterHeader.match(/\r?\n\r?\n([\s\S]*)/);
      if (bodyMatch) {
        let partBody = bodyMatch[1];
        const boundaryMatch = content.slice(0, 2000).match(/boundary="([^"]+)"/i);
        if (boundaryMatch?.[1]) {
          const endIdx = partBody.indexOf(`--${boundaryMatch[1]}`);
          if (endIdx !== -1) {
            partBody = partBody.slice(0, endIdx);
          }
        }
        content = decodeQuotedPrintableUtf8(partBody);
      }
    }
  }

  // 2. Detect Chrome/Edge view-source: DOM wrapper (<div class="source-container">...<td class="line-content">)
  if (
    content.includes('class="source-container"') &&
    content.includes('class="line-content"')
  ) {
    fromViewSource = true;
    const wrapperDoc = new DOMParser().parseFromString(content, 'text/html');
    const lineCells = wrapperDoc.querySelectorAll('td.line-content');
    if (lineCells.length > 0) {
      const lines: string[] = [];
      lineCells.forEach((cell) => {
        lines.push(cell.textContent || '');
      });
      content = lines.join('\n');
    }
  }

  return { html: content, fromViewSource, snapshotUrl };
}

function extractIssueNumberFromText(text: string, slug?: string): { issueNumber: string; numericOrder: number } {
  // Prefer explicit "#39" or "#39A" or "#100"
  const hashMatch = text.match(/#\s*([0-9]+(?:\.[0-9]+)?[A-Za-z]?)/);
  if (hashMatch) {
    const numPart = parseFloat(hashMatch[1]) || 0;
    return { issueNumber: hashMatch[1], numericOrder: numPart };
  }
  // Fallback to "Issue 39"
  const issueWordMatch = text.match(/\bissue\s+([0-9]+(?:\.[0-9]+)?)/i);
  if (issueWordMatch) {
    const numPart = parseFloat(issueWordMatch[1]) || 0;
    return { issueNumber: issueWordMatch[1], numericOrder: numPart };
  }
  // Fallback to slug trailing "-39"
  if (slug) {
    const slugMatch = slug.match(/-(\d+(?:\.\d+)?)$/);
    if (slugMatch) {
      return { issueNumber: slugMatch[1], numericOrder: parseFloat(slugMatch[1]) || 0 };
    }
  }
  return { issueNumber: '0', numericOrder: 0 };
}

function extractImageFromElement(el: Element | null, fallbackComicId?: string): { thumbUrl: string; largeUrl: string } {
  if (!el) {
    const largeUrl = fallbackComicId
      ? `https://s3.amazonaws.com/comicgeeks/comics/covers/large-${fallbackComicId}.jpg`
      : '';
    return { thumbUrl: largeUrl, largeUrl };
  }

  const img = el.tagName === 'IMG' ? (el as HTMLImageElement) : el.querySelector('img');
  let rawSrc = '';

  if (img) {
    const candidates = [
      img.getAttribute('data-src'),
      img.getAttribute('data-original'),
      img.getAttribute('data-lazy'),
      img.getAttribute('src'),
    ];
    for (const c of candidates) {
      if (c && !c.startsWith('data:image')) {
        rawSrc = c;
        break;
      }
    }
  }

  if (!rawSrc) {
    // Check background-image inline style
    const styled = el.matches('[style*="background"]')
      ? el
      : el.querySelector('[style*="background"]');
    const styleAttr = styled?.getAttribute('style') || '';
    const bgMatch = styleAttr.match(/url\(['"]?([^'")]+)['"]?\)/i);
    if (bgMatch) {
      rawSrc = bgMatch[1];
    }
  }

  const thumbUrl = normalizeLocgUrl(rawSrc);
  const largeUrl = upgradeToLargeCoverUrl(rawSrc, fallbackComicId);
  return { thumbUrl: thumbUrl || largeUrl, largeUrl };
}

/**
 * Parse a League of Comic Geeks Series HTML page into SeriesInfo + ComicIssue[].
 */
export function parseSeriesHtml(rawHtml: string, sourceUrl = ''): SeriesInfo {
  const { html, fromViewSource, snapshotUrl } = unwrapSourceHtml(rawHtml);
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const effectiveSourceUrl = sourceUrl || snapshotUrl || '';
  const canonicalHref =
    doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ||
    doc.querySelector('meta[property="og:url"]')?.getAttribute('content') ||
    effectiveSourceUrl;

  const urlInfo = parseSeriesUrlInfo(canonicalHref || effectiveSourceUrl);
  const seriesBlockEl = doc.querySelector('#comic-list-block');
  const blockSeriesId = seriesBlockEl?.getAttribute('data-series-id') || '';
  const seriesId = urlInfo?.seriesId || blockSeriesId || 'unknown';
  const cleanUrl = urlInfo?.cleanUrl || normalizeLocgUrl(effectiveSourceUrl);

  // Extract Series Name
  const h1Text = cleanText(doc.querySelector('h1')?.textContent);
  const ogTitle = cleanText(doc.querySelector('meta[property="og:title"]')?.getAttribute('content'));
  const docTitle = cleanText(doc.querySelector('title')?.textContent);

  let seriesName = h1Text || ogTitle || docTitle || '';
  seriesName = seriesName
    .replace(/\s*\|\s*League of Comic Geeks.*$/i, '')
    .replace(/\s*Comics\s*-\s*Series.*$/i, '')
    .replace(/\s*\(\d{4}\s*[-–].*?\)\s*$/g, '')
    .trim();

  if (!seriesName && urlInfo?.slug) {
    seriesName = titleCaseSlug(urlInfo.slug);
  }
  if (!seriesName) {
    seriesName = 'Comic Series';
  }

  // Collect unique base issues (ignore ?variant= links when listing series issues)
  const issueMap = new Map<string, ComicIssue>();

  const upsertIssueFromElement = (node: Element, anchorHint?: HTMLAnchorElement) => {
    // Skip hidden collapsed variant sub-items inside series list
    const liContainer = node.closest('li.issue') || (node.matches('li.issue') ? node : null);
    if (liContainer) {
      if (liContainer.classList.contains('variant-collapsed')) return;
      const parentAttr = liContainer.getAttribute('data-parent');
      if (parentAttr && parentAttr !== '0') return;
    }

    let mainAnchor: HTMLAnchorElement | undefined = anchorHint;
    if (!mainAnchor) {
      const anchors = Array.from(node.querySelectorAll('a[href*="/comic/"]')) as HTMLAnchorElement[];
      if (anchors.length === 0 && node.tagName === 'A') {
        anchors.push(node as HTMLAnchorElement);
      }
      // Prefer non-variant main issue anchor
      mainAnchor =
        anchors.find((a) => {
          const href = a.getAttribute('href') || '';
          return /\/comic\/\d+/i.test(href) && !href.includes('variant=');
        }) || anchors[0];
    }

    if (!mainAnchor) return;

    const href = mainAnchor.getAttribute('href') || '';
    const comicInfo = parseComicUrlInfo(href);
    if (!comicInfo) return;

    // Skip if this card is strictly a variant sub-entry
    if (comicInfo.variantId) return;

    // Only read metadata from `node` if `node` doesn't contain other distinct comicIds
    const nodeAnchors = Array.from(node.querySelectorAll('a[href*="/comic/"]'));
    const distinctIdsInNode = new Set<string>();
    for (const a of nodeAnchors) {
      const info = parseComicUrlInfo(a.getAttribute('href') || '');
      if (info) distinctIdsInNode.add(info.comicId);
    }
    const metaScope = distinctIdsInNode.size <= 1 ? node : mainAnchor;

    const titleCandidate =
      cleanText(metaScope.querySelector('.title a, .title, .comic-title, .name, h3, h4, strong')?.textContent) ||
      cleanText(mainAnchor.getAttribute('title')) ||
      cleanText(mainAnchor.querySelector('img')?.getAttribute('alt')) ||
      cleanText(mainAnchor.textContent);

    const { issueNumber, numericOrder } = extractIssueNumberFromText(
      titleCandidate || comicInfo.slug,
      comicInfo.slug
    );

    const releaseDate =
      cleanText(metaScope.querySelector('.date, .release-date, .comic-release-date, time')?.textContent) ||
      '';

    const { thumbUrl, largeUrl } = extractImageFromElement(metaScope, comicInfo.comicId);

    const displayTitle =
      titleCandidate && titleCandidate.length > 1
        ? titleCandidate
        : `${seriesName} #${issueNumber}`;

    const existing = issueMap.get(comicInfo.comicId);
    if (!existing) {
      issueMap.set(comicInfo.comicId, {
        comicId: comicInfo.comicId,
        issueNumber,
        numericOrder,
        displayTitle,
        issueUrl: comicInfo.baseIssueUrl,
        releaseDate,
        thumbUrl: thumbUrl || largeUrl,
        selected: false,
        parseStatus: 'idle',
      });
    } else if (
      (!existing.releaseDate && releaseDate) ||
      (existing.displayTitle.startsWith('#') && displayTitle.length > existing.displayTitle.length) ||
      (!comicInfo.variantId && existing.displayTitle === `${seriesName} #${issueNumber}` && displayTitle.length > existing.displayTitle.length)
    ) {
      issueMap.set(comicInfo.comicId, {
        ...existing,
        displayTitle: displayTitle.length > existing.displayTitle.length ? displayTitle : existing.displayTitle,
        releaseDate: existing.releaseDate || releaseDate,
        thumbUrl: existing.thumbUrl || thumbUrl || largeUrl,
      });
    }
  };

  // Pre-extract embedded collapsed variants (<li class="issue variant-collapsed" data-parent="<comicId>">)
  const embeddedVariantsByParent = new Map<string, CoverVariant[]>();
  const hasVariantsFilterSelected =
    doc.querySelector('#filter-options-formats-list-series li.filter-options-formats.selected[data-id="2"]') !== null;

  doc.querySelectorAll('li.issue.variant-collapsed, li.issue[data-parent]:not([data-parent="0"])').forEach((vNode) => {
    const parentId = vNode.getAttribute('data-parent') || '';
    const vAnchor = vNode.querySelector('a[href*="/comic/"]') as HTMLAnchorElement | null;
    if (!vAnchor) return;
    const vInfo = parseComicUrlInfo(vAnchor.getAttribute('href') || '');
    if (!vInfo?.variantId) return;

    const targetComicId = parentId && parentId !== '0' ? parentId : vInfo.comicId;
    const rawTitle =
      cleanText(vNode.querySelector('.title a, .title')?.textContent) ||
      cleanText(vAnchor.getAttribute('title')) ||
      cleanText(vNode.querySelector('img')?.getAttribute('alt')) ||
      `Variant ${vInfo.variantId}`;

    const { issueNumber } = extractIssueNumberFromText(rawTitle, vInfo.slug);
    const resolvedIssueNumber = issueNumber !== '0' ? issueNumber : '1';
    const cleanSeries = sanitizeFileName(seriesName) || 'Comics';
    const basePrefix = `${cleanSeries} #${resolvedIssueNumber}`;
    const folderPath = buildFolderPath(cleanSeries, resolvedIssueNumber);
    const category = classifyEmbeddedVariant(rawTitle, basePrefix);
    const imgData = extractImageFromElement(vNode, vInfo.variantId);
    const largeUrl = upgradeToLargeCoverUrl(imgData.largeUrl, vInfo.variantId);

    const list = embeddedVariantsByParent.get(targetComicId) || [];
    const uniqueKey = `${targetComicId}:${vInfo.variantId}`;
    if (!list.some((item) => item.uniqueKey === uniqueKey)) {
      list.push({
        uniqueKey,
        comicId: targetComicId,
        variantId: vInfo.variantId,
        issueNumber: resolvedIssueNumber,
        seriesName: cleanSeries,
        category,
        categoryLabel: CATEGORY_LABELS[category],
        rawTitle,
        fileName: formatCoverTitle(rawTitle, basePrefix, false),
        folderPath,
        pageUrl: `${vInfo.baseIssueUrl}?variant=${vInfo.variantId}`,
        imageUrl: largeUrl,
        thumbUrl: imgData.thumbUrl || largeUrl,
        alreadyDownloaded: false,
        checkedForDownload: true,
        deepFetched: false,
      });
      embeddedVariantsByParent.set(targetComicId, list);
    }
  });

  // Pass 1: Standard LoCG list containers
  const itemSelectors = [
    '.comic-list-thumbs li',
    '#comic-list-issues li',
    '.comic-list li',
    '.series-comic',
    '.comic-item',
    '.comic-list-item',
    'li[data-comic-id]',
    'div[data-comic-id]',
    'tr[data-comic-id]',
  ];

  for (const sel of itemSelectors) {
    doc.querySelectorAll(sel).forEach((el) => upsertIssueFromElement(el));
  }

  // Pass 2: ALWAYS scan all /comic/<id> anchors across the main document (skipping site header/nav/footer)
  doc.querySelectorAll('a[href*="/comic/"]').forEach((anchor) => {
    if (anchor.closest('header, nav, footer')) return;
    const href = anchor.getAttribute('href') || '';
    if (!/\/comic\/\d+/i.test(href)) return;

    const parentCard =
      anchor.closest('li, tr, article, .card, .comic, .comic-item, .series-comic, [class*="col-"], .col, .media') ||
      anchor.parentElement ||
      anchor;
    upsertIssueFromElement(parentCard, anchor as HTMLAnchorElement);
  });

  // Pass 3: Raw HTML / inline JSON script fallback for /comic/<id>/<slug>
  const rawComicRegex = /(?:\\?\/)comic(?:\\?\/)(\d+)(?:\\?\/)([a-z0-9_-]+)/gi;
  let regexMatch: RegExpExecArray | null;
  while ((regexMatch = rawComicRegex.exec(html)) !== null) {
    const comicId = regexMatch[1];
    const slug = regexMatch[2];
    if (!comicId || issueMap.has(comicId)) continue;

    const { issueNumber, numericOrder } = extractIssueNumberFromText(slug, slug);
    const displayTitle = `${seriesName} ${issueNumber !== '0' ? `#${issueNumber}` : titleCaseSlug(slug)}`;
    issueMap.set(comicId, {
      comicId,
      issueNumber,
      numericOrder,
      displayTitle,
      issueUrl: `https://leagueofcomicgeeks.com/comic/${comicId}/${slug}`,
      releaseDate: '',
      thumbUrl: `https://s3.amazonaws.com/comicgeeks/comics/covers/large-${comicId}.jpg`,
      selected: false,
      parseStatus: 'idle',
    });
  }

  // Attach embeddedVariants (Main Cover + pre-extracted variants) when variants were included in series HTML
  const cleanSeriesNameForEmbed = sanitizeFileName(seriesName) || 'Comics';
  const hasVariantsInSeriesHtml = hasVariantsFilterSelected || embeddedVariantsByParent.size > 0;
  for (const [comicId, issue] of issueMap.entries()) {
    const subVariants = embeddedVariantsByParent.get(comicId) || [];
    if (subVariants.length > 0 || hasVariantsInSeriesHtml) {
      const basePrefix = `${cleanSeriesNameForEmbed} #${issue.issueNumber}`;
      const mainLarge = upgradeToLargeCoverUrl(issue.thumbUrl, comicId);
      const mainCover: CoverVariant = {
        uniqueKey: `${comicId}:main`,
        comicId,
        variantId: null,
        issueNumber: issue.issueNumber,
        seriesName: cleanSeriesNameForEmbed,
        category: 'main',
        categoryLabel: CATEGORY_LABELS.main,
        rawTitle: basePrefix,
        fileName: formatCoverTitle(basePrefix, basePrefix, true),
        folderPath: buildFolderPath(cleanSeriesNameForEmbed, issue.issueNumber),
        pageUrl: issue.issueUrl,
        imageUrl: mainLarge,
        thumbUrl: issue.thumbUrl || mainLarge,
        alreadyDownloaded: false,
        checkedForDownload: true,
        deepFetched: false,
      };
      issue.embeddedVariants = ensureUniqueFilenames([mainCover, ...subVariants]);
    }
  }

  // Detect expected total issue count from LoCG format filter badges or page text
  let expectedTotal: number | undefined;
  const regularBadgeText = cleanText(
    doc.querySelector('#filter-options-formats-list-series li.filter-options-formats[data-id="1"] .badge')?.textContent
  );
  const annualBadgeText = cleanText(
    doc.querySelector('#filter-options-formats-list-series li.filter-options-formats.selected[data-id="6"] .badge')?.textContent
  );
  const regularCount = regularBadgeText ? parseInt(regularBadgeText.replace(/,/g, ''), 10) : NaN;
  const annualCount = annualBadgeText ? parseInt(annualBadgeText.replace(/,/g, ''), 10) : 0;

  if (!Number.isNaN(regularCount) && regularCount > 0) {
    expectedTotal = regularCount + (Number.isNaN(annualCount) ? 0 : annualCount);
  } else {
    const bodyText = cleanText(doc.body?.textContent);
    const totalMatch =
      bodyText.match(/\bshowing\s+\d+\s*[-–]\s*\d+\s+of\s+(\d+)\b/i) ||
      bodyText.match(/\b(\d+)\s+issues?\b/i) ||
      bodyText.match(/\b(\d+)\s+comics?\b/i);
    if (totalMatch) {
      const parsedNum = parseInt(totalMatch[1], 10);
      if (parsedNum > issueMap.size && parsedNum < 5000) {
        expectedTotal = parsedNum;
      }
    }
  }

  // Extract AJAX pagination metadata if present
  const offsetAttr = seriesBlockEl?.getAttribute('data-list-offset');
  const nextOffset = offsetAttr ? parseInt(offsetAttr, 10) : NaN;
  const paginationMeta =
    seriesBlockEl && (blockSeriesId || seriesId !== 'unknown') && !Number.isNaN(nextOffset)
      ? {
          seriesId: blockSeriesId || seriesId,
          nextOffset,
          view: seriesBlockEl.getAttribute('data-view') || 'thumbs',
          list: seriesBlockEl.getAttribute('data-list') || 'series',
        }
      : undefined;

  // Sort descending by issue number (newest first), keeping stability
  const issues = Array.from(issueMap.values()).sort((a, b) => {
    if (b.numericOrder !== a.numericOrder) {
      return b.numericOrder - a.numericOrder;
    }
    return b.comicId.localeCompare(a.comicId);
  });

  return {
    seriesId,
    seriesName,
    seriesUrl: cleanUrl,
    fetchedAt: new Date().toISOString(),
    expectedTotal,
    importedFromViewSource: fromViewSource,
    paginationMeta,
    issues,
  };
}

function classifyHeadingCategory(headingText: string): CoverCategory | null {
  const lower = headingText.toLowerCase();
  if (lower.includes('blind bag') || lower.includes('blind box')) return 'blind_bag';
  if (lower.includes('reprint') || lower.includes('printing') || lower.includes('facsimile') || lower.includes('misprint')) {
    return 'reprint';
  }
  if (lower.includes('event exclusive') || lower.includes('convention')) return 'event_exclusive';
  if (lower.includes('miscellaneous') || lower.includes('misc cover')) return 'miscellaneous';
  if (lower.includes('open order')) return 'open_order';
  if (lower.includes('incentive') || lower.includes('ratio')) return 'incentive';
  if (lower.includes('retailer') || lower.includes('exclusive') || lower.includes('store')) {
    return 'retailer_exclusive';
  }
  if (lower.includes('variant') || lower.includes('alternate cover')) return 'open_order';
  return null;
}

function classifyByTitleHeuristics(rawTitle: string, basePrefix = ''): CoverCategory {
  const lower = rawTitle.toLowerCase();
  if (/\b(blind\s*bag|blind\s*box)\b/i.test(lower)) return 'blind_bag';
  if (/\b(reprint|facsimile|misprint)\b|\b(?:2nd|3rd|4th|5th|6th|7th|8th|9th|\d+th)\s+printing\b/i.test(lower)) {
    return 'reprint';
  }
  if (/\b1:\d+\b|incentive|ratio/i.test(lower)) return 'incentive';
  if (
    /\b(sdcc|nycc|c2e2|eccc|wondercon|megacon|fan\s*expo|comic[\s-]*con|convention|event\s*exclusive)\b/i.test(lower)
  ) {
    return 'event_exclusive';
  }
  if (/\b(miscellaneous|misc\.?\s*cover|ashcan|membership\s*box)\b/i.test(lower)) {
    return 'miscellaneous';
  }

  const suffix =
    basePrefix && rawTitle.slice(0, basePrefix.length).toLowerCase() === basePrefix.toLowerCase()
      ? rawTitle.slice(basePrefix.length).trim()
      : rawTitle;
  const suffixLower = suffix.toLowerCase();

  if (/^cover\s+[b-z]\b/i.test(suffix) && !/exclusive|virgin|retailer/.test(suffixLower)) {
    return 'open_order';
  }
  if (/exclusive|virgin|comics|collectibles|books|den|mint|shop|store/.test(suffixLower) || (basePrefix && !/^cover\b/i.test(suffix))) {
    return 'retailer_exclusive';
  }
  return 'open_order';
}

function inferCategoryFromContext(el: Element, fallbackTitle: string): CoverCategory {
  // Walk backwards or check ancestor section headings
  let current: Element | null = el;
  for (let depth = 0; depth < 6 && current; depth++) {
    // Check explicit data attributes or class names
    const cls = (current.className || '').toString().toLowerCase();
    const id = (current.id || '').toLowerCase();
    const combined = `${cls} ${id}`;
    if (combined.includes('blind-bag') || combined.includes('blind_bag')) return 'blind_bag';
    if (combined.includes('reprint')) return 'reprint';
    if (combined.includes('event-exclusive') || combined.includes('event_exclusive')) return 'event_exclusive';
    if (combined.includes('misc')) return 'miscellaneous';
    if (combined.includes('retailer') || combined.includes('exclusive')) return 'retailer_exclusive';
    if (combined.includes('incentive')) return 'incentive';
    if (combined.includes('open-order') || combined.includes('open_order')) return 'open_order';

    // Check preceding sibling headings or header inside container
    const heading = current.querySelector('h2, h3, h4, .section-title, .header');
    if (heading) {
      const cat = classifyHeadingCategory(heading.textContent || '');
      if (cat) return cat;
    }

    let prev = current.previousElementSibling;
    let steps = 0;
    while (prev && steps < 4) {
      if (/^H[1-5]$/.test(prev.tagName) || prev.classList.contains('section-header') || prev.querySelector('h2, h3, h4')) {
        const cat = classifyHeadingCategory(prev.textContent || '');
        if (cat) return cat;
      }
      prev = prev.previousElementSibling;
      steps++;
    }
    current = current.parentElement;
  }

  return classifyByTitleHeuristics(fallbackTitle);
}

function classifyEmbeddedVariant(rawTitle: string, basePrefix: string): CoverCategory {
  return classifyByTitleHeuristics(rawTitle, basePrefix);
}

/**
 * Clean a raw page title / variant title for League of Comic Geeks.
 */
function formatCoverTitle(rawTitle: string, basePrefix: string, isMain: boolean): string {
  const cleaned = rawTitle
    .replace(/\s*\|\s*League of Comic Geeks.*$/i, '')
    .replace(/\s*Cover\s*Art\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (isMain) {
    return sanitizeFileName(basePrefix);
  }
  if (!cleaned) {
    return sanitizeFileName(basePrefix);
  }
  // If variant text doesn't already include the series+issue prefix, prepend it cleanly
  const normalizedBase = basePrefix.toLowerCase();
  if (cleaned.toLowerCase().startsWith(normalizedBase)) {
    return sanitizeFileName(cleaned);
  }
  // Sometimes LoCG titles are like "Transformers #39 Cover B ..." or just "616 Comics Björn Barends..."
  if (cleaned.startsWith('#')) {
    return sanitizeFileName(`${basePrefix.split('#')[0].trim()} ${cleaned}`);
  }
  return sanitizeFileName(`${basePrefix} ${cleaned}`);
}

/**
 * Parse a single Issue Page (or a ?variant= page) HTML into CoverVariant[].
 * Extracts Main Cover, Open Order Covers, Incentive Covers, and Retailer Exclusives.
 */
export function parseIssueHtml(
  rawHtml: string,
  sourceUrl: string,
  fallbackSeriesName = 'Transformers',
  fallbackIssueNumber = '1'
): CoverVariant[] {
  const { html, snapshotUrl } = unwrapSourceHtml(rawHtml);
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const effectiveUrl = sourceUrl || snapshotUrl || '';
  const canonicalUrl =
    doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ||
    doc.querySelector('meta[property="og:url"]')?.getAttribute('content') ||
    effectiveUrl;

  const urlInfo = parseComicUrlInfo(effectiveUrl) || parseComicUrlInfo(canonicalUrl);
  const comicId = urlInfo?.comicId || 'unknown';

  // Extract Series Name & Issue Number from breadcrumbs / h1 / og:title
  const breadcrumbSeries = cleanText(
    doc.querySelector('a[href*="/comics/series/"]')?.textContent
  );
  const h1Text = cleanText(doc.querySelector('h1')?.textContent);
  const ogTitle = cleanText(doc.querySelector('meta[property="og:title"]')?.getAttribute('content'));

  const seriesName =
    sanitizeFileName(breadcrumbSeries) ||
    sanitizeFileName(fallbackSeriesName) ||
    'Comics';

  const { issueNumber } = extractIssueNumberFromText(
    h1Text || ogTitle || fallbackIssueNumber,
    urlInfo?.slug
  );
  const resolvedIssueNumber =
    issueNumber !== '0' ? issueNumber : fallbackIssueNumber.replace(/^#/, '');

  const basePrefix = `${seriesName} #${resolvedIssueNumber}`;
  const folderPath = buildFolderPath(seriesName, resolvedIssueNumber);

  // If the HTML itself is specifically a ?variant=<id> page (Single Variant Inspection)
  const pageVariantId = urlInfo?.variantId;
  const variantsMap = new Map<string, CoverVariant>();

  if (pageVariantId) {
    const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
    const coverImgEl =
      doc.querySelector('.cover-art img, .comic-cover-art img, #comic-cover img, .comic-details img') ||
      doc.querySelector('img[src*="comicgeeks/comics/covers"]');
    const { thumbUrl, largeUrl } = extractImageFromElement(coverImgEl, pageVariantId);
    const resolvedLarge = upgradeToLargeCoverUrl(ogImage || largeUrl, pageVariantId);

    const rawVariantTitle = h1Text || ogTitle || doc.title || basePrefix;
    const category = inferCategoryFromContext(doc.body, rawVariantTitle);

    const uniqueKey = `${comicId}:${pageVariantId}`;
    variantsMap.set(uniqueKey, {
      uniqueKey,
      comicId,
      variantId: pageVariantId,
      issueNumber: resolvedIssueNumber,
      seriesName,
      category,
      categoryLabel: CATEGORY_LABELS[category],
      rawTitle: rawVariantTitle,
      fileName: formatCoverTitle(rawVariantTitle, basePrefix, false),
      folderPath,
      pageUrl: `${urlInfo?.baseIssueUrl || sourceUrl.split('?')[0]}?variant=${pageVariantId}`,
      imageUrl: resolvedLarge,
      thumbUrl: thumbUrl || resolvedLarge,
      alreadyDownloaded: false,
      checkedForDownload: true,
      deepFetched: true,
    });

    return ensureUniqueFilenames(Array.from(variantsMap.values()));
  }

  // Otherwise, this is the Main Issue Page:
  // 1) Extract Main Cover
  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
  const mainCoverEl =
    doc.querySelector('.cover-art, .comic-cover-art, #comic-cover, .comic-cover') ||
    doc.querySelector('img[src*="covers/large-"], img[src*="covers/medium-"]');
  const mainImg = extractImageFromElement(mainCoverEl, comicId);
  const mainLargeUrl = upgradeToLargeCoverUrl(
    mainImg.largeUrl || ogImage,
    comicId
  );

  const mainKey = `${comicId}:main`;
  const baseIssueUrl = urlInfo?.baseIssueUrl || normalizeLocgUrl(sourceUrl.split('?')[0]);

  variantsMap.set(mainKey, {
    uniqueKey: mainKey,
    comicId,
    variantId: null,
    issueNumber: resolvedIssueNumber,
    seriesName,
    category: 'main',
    categoryLabel: CATEGORY_LABELS.main,
    rawTitle: basePrefix,
    fileName: formatCoverTitle(basePrefix, basePrefix, true),
    folderPath,
    pageUrl: baseIssueUrl,
    imageUrl: mainLargeUrl,
    thumbUrl: mainImg.thumbUrl || mainLargeUrl,
    alreadyDownloaded: false,
    checkedForDownload: true,
    deepFetched: true,
  });

  // 2) Scan all variant cover links (?variant=...) across Open Order / Incentive / Retailer Exclusives
  // Walk headings + containers in DOM order so section headings propagate cleanly
  let activeSectionCategory: CoverCategory | null = null;
  const walkRoot = doc.body || doc.documentElement;
  const walker = walkRoot ? doc.createTreeWalker(walkRoot, NodeFilter.SHOW_ELEMENT) : null;
  let node = walker ? (walker.nextNode() as Element | null) : null;

  while (node) {
    if (/^H[1-5]$/.test(node.tagName) || node.classList.contains('section-header') || node.classList.contains('header')) {
      const detected = classifyHeadingCategory(cleanText(node.textContent));
      if (detected) {
        activeSectionCategory = detected;
      }
    }

    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (href.includes('variant=')) {
        const vInfo = parseComicUrlInfo(href);
        if (vInfo?.variantId) {
          const vId = vInfo.variantId;
          const vKey = `${comicId}:${vId}`;
          const card = node.closest('li, .variant-item, .cover-item, .comic-item, .col, article, div') || node;

          // Extract image
          const imgData = extractImageFromElement(card, vId);
          // Also check if anchor href or data-cover points directly to large image
          const dataLarge =
            card.getAttribute('data-cover-large') ||
            node.getAttribute('data-cover-large') ||
            card.querySelector('a[href*="covers/large-"]')?.getAttribute('href') ||
            '';
          const resolvedLarge = upgradeToLargeCoverUrl(dataLarge || imgData.largeUrl, vId);

          // Extract variant title from card metadata, alt, title attribute, or text
          const cardTitleEl = card.querySelector(
            '.variant-title, .cover-title, .title, .comic-title, .name, .details, p, span'
          );
          const rawVariantTitle =
            cleanText(node.getAttribute('title')) ||
            cleanText(card.querySelector('img')?.getAttribute('alt')) ||
            cleanText(cardTitleEl?.textContent) ||
            cleanText(node.textContent) ||
            `Variant ${vId}`;

          const category =
            activeSectionCategory || inferCategoryFromContext(card, rawVariantTitle);

          const existing = variantsMap.get(vKey);
          // Prefer entry that has richer title text and real image URL
          if (
            !existing ||
            (rawVariantTitle.length > existing.rawTitle.length && !rawVariantTitle.startsWith('Variant '))
          ) {
            variantsMap.set(vKey, {
              uniqueKey: vKey,
              comicId,
              variantId: vId,
              issueNumber: resolvedIssueNumber,
              seriesName,
              category,
              categoryLabel: CATEGORY_LABELS[category],
              rawTitle: rawVariantTitle,
              fileName: formatCoverTitle(rawVariantTitle, basePrefix, false),
              folderPath,
              pageUrl: `${baseIssueUrl}?variant=${vId}`,
              imageUrl: resolvedLarge,
              thumbUrl: imgData.thumbUrl || resolvedLarge,
              alreadyDownloaded: false,
              checkedForDownload: true,
              deepFetched: false,
            });
          }
        }
      }
    }
    node = walker ? (walker.nextNode() as Element | null) : null;
  }

  return ensureUniqueFilenames(Array.from(variantsMap.values()));
}

/**
 * Parse a specific ?variant= subpage HTML and merge its exact title + large image URL
 * into an existing CoverVariant.
 */
export function enrichVariantFromSubpageHtml(variant: CoverVariant, rawHtml: string): CoverVariant {
  const { html } = unwrapSourceHtml(rawHtml);
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const h1Text = cleanText(doc.querySelector('h1')?.textContent);
  const ogTitle = cleanText(doc.querySelector('meta[property="og:title"]')?.getAttribute('content'));
  const docTitle = cleanText(doc.querySelector('title')?.textContent);

  const rawTitle = h1Text || ogTitle || docTitle || variant.rawTitle;
  const basePrefix = `${variant.seriesName} #${variant.issueNumber}`;
  const fileName = formatCoverTitle(rawTitle, basePrefix, false);

  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
  const coverImgEl =
    doc.querySelector('.cover-art img, .comic-cover-art img, #comic-cover img, .comic-details img') ||
    doc.querySelector('img[src*="comicgeeks/comics/covers"]');
  const imgData = extractImageFromElement(coverImgEl, variant.variantId || variant.comicId);

  const resolvedLarge = upgradeToLargeCoverUrl(
    ogImage || imgData.largeUrl || variant.imageUrl,
    variant.variantId || variant.comicId
  );

  return {
    ...variant,
    rawTitle,
    fileName,
    imageUrl: resolvedLarge,
    thumbUrl: imgData.thumbUrl || resolvedLarge,
    deepFetched: true,
  };
}

/**
 * Parse a /comic/get_comics AJAX response (either JSON `{ list: "<li>...</li>" }` or raw HTML fragment)
 * into ComicIssue[] items using parseSeriesHtml.
 */
export function parseSeriesAjaxFragment(
  rawPayload: string,
  seriesUrl: string,
  seriesName: string
): ComicIssue[] {
  let fragmentHtml = rawPayload;
  const trimmed = rawPayload.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { list?: string; html?: string; data?: string };
      fragmentHtml = parsed.list || parsed.html || parsed.data || '';
    } catch {
      // Fallback to treating as HTML
    }
  }
  if (!fragmentHtml || fragmentHtml.trim().length < 20) {
    return [];
  }
  const wrapped = `<!doctype html><html><head><title>${seriesName}</title></head><body><h1>${seriesName}</h1><ul id="comic-list-issues">${fragmentHtml}</ul></body></html>`;
  return parseSeriesHtml(wrapped, seriesUrl).issues;
}
