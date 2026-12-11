import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Code2, FolderTree, Layers, ShieldCheck, X } from 'lucide-react';
import { CoverGallery } from './components/CoverGallery';
import { CoverLightbox } from './components/CoverLightbox';
import { GitHubSyncView } from './components/GitHubSyncView';
import { HistoryView } from './components/HistoryView';
import { HtmlImportModal, type HtmlImportMode } from './components/HtmlImportModal';
import { IssueSelector } from './components/IssueSelector';
import { ProxySettingsView } from './components/ProxySettingsView';
import { SeriesInputBar } from './components/SeriesInputBar';
import { TopBar, type ActiveTab } from './components/TopBar';
import type {
  ComicIssue,
  CoverVariant,
  DownloadHistoryRecord,
  GitHubSyncConfig,
  ProxyConfig,
  SeriesInfo,
  ZipProgress,
} from './types/comic';
import {
  enrichVariantFromSubpageHtml,
  parseIssueHtml,
  parseSeriesAjaxFragment,
  parseSeriesHtml,
} from './utils/locgParser';
import {
  AntiBotBlockedError,
  fetchPageHtml,
  sleepWithJitter,
} from './utils/networkClient';
import {
  ensureUniqueFilenames,
  parseComicUrlInfo,
  sanitizeFileName,
} from './utils/sanitizer';
import {
  DEFAULT_SERIES_PRESETS,
  loadGitHubSyncConfig,
  loadHistory,
  loadProxyConfig,
  mergeHistoryRecords,
  pullHistoryFromGitHub,
  pushHistoryToGitHub,
  saveGitHubSyncConfig,
  saveHistory,
  saveProxyConfig,
} from './utils/storage';
import { packageCoversAsZip } from './utils/zipPackager';

interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('workbench');

  // Persisted configurations & history
  const [history, setHistory] = useState<DownloadHistoryRecord[]>(() => loadHistory());
  const [proxyConfig, setProxyConfig] = useState<ProxyConfig>(() => loadProxyConfig());
  const [githubSyncConfig, setGithubSyncConfig] = useState<GitHubSyncConfig>(() =>
    loadGitHubSyncConfig()
  );

  // Workbench state
  const [seriesUrl, setSeriesUrl] = useState(DEFAULT_SERIES_PRESETS[0].url);
  const [isLoadingSeries, setIsLoadingSeries] = useState(false);
  const [isLoadingRemaining, setIsLoadingRemaining] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [lastFetchedVia, setLastFetchedVia] = useState<string | null>(null);
  const [series, setSeries] = useState<SeriesInfo | null>(null);

  // Issue analysis queue state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState({
    completed: 0,
    total: 0,
    currentIssueLabel: '',
  });
  const pauseRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Extracted cover variants
  const [variants, setVariants] = useState<CoverVariant[]>([]);
  const [lightboxVariantKey, setLightboxVariantKey] = useState<string | null>(null);

  // HTML Import modal state
  const [htmlModalState, setHtmlModalState] = useState<{
    isOpen: boolean;
    mode: HtmlImportMode;
    targetUrl: string;
    targetIssue: ComicIssue | null;
  }>({
    isOpen: false,
    mode: 'series',
    targetUrl: DEFAULT_SERIES_PRESETS[0].url,
    targetIssue: null,
  });

  // ZIP packaging state
  const [zipProgress, setZipProgress] = useState<ZipProgress>({
    phase: 'idle',
    completed: 0,
    total: 0,
    currentFile: '',
    failedItems: [],
  });

  // Toast notification
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 5000);
  }, []);

  // Persist history & sync flags
  const historyKeySet = useMemo(() => new Set(history.map((r) => r.uniqueKey)), [history]);
  const archivedCountsByComicId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of history) {
      counts[r.comicId] = (counts[r.comicId] || 0) + 1;
    }
    return counts;
  }, [history]);

  useEffect(() => {
    saveHistory(history);
    // Keep variants' alreadyDownloaded flag in sync with history changes
    setVariants((prev) =>
      prev.map((v) => {
        const inHistory = historyKeySet.has(v.uniqueKey);
        if (inHistory === v.alreadyDownloaded) return v;
        return {
          ...v,
          alreadyDownloaded: inHistory,
          checkedForDownload: inHistory ? false : v.checkedForDownload,
        };
      })
    );
  }, [history, historyKeySet]);

  useEffect(() => {
    saveProxyConfig(proxyConfig);
  }, [proxyConfig]);

  useEffect(() => {
    saveGitHubSyncConfig(githubSyncConfig);
  }, [githubSyncConfig]);

  // Optional initial pull from GitHub on startup
  useEffect(() => {
    if (githubSyncConfig.enabled && githubSyncConfig.token.trim()) {
      pullHistoryFromGitHub(githubSyncConfig)
        .then((remote) => {
          if (remote.length > 0) {
            setHistory((prev) => mergeHistoryRecords(prev, remote));
          }
        })
        .catch(() => {
          // Silent on startup; user can inspect inside GitHub Sync tab
        });
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyHistoryFlags = useCallback(
    (incoming: CoverVariant[]): CoverVariant[] =>
      incoming.map((v) => {
        const downloaded = historyKeySet.has(v.uniqueKey);
        return {
          ...v,
          alreadyDownloaded: downloaded,
          checkedForDownload: !downloaded,
        };
      }),
    [historyKeySet]
  );

  const mergeVariantsForComic = useCallback(
    (comicId: string, parsedVariants: CoverVariant[]) => {
      const flagged = applyHistoryFlags(parsedVariants);
      setVariants((prev) => {
        const others = prev.filter((v) => v.comicId !== comicId);
        return ensureUniqueFilenames([...others, ...flagged]);
      });
    },
    [applyHistoryFlags]
  );

  const fetchRemainingSeriesIssues = useCallback(
    async (baseSeries: SeriesInfo): Promise<{ updated: SeriesInfo; added: number; via?: string }> => {
      const targetId =
        baseSeries.paginationMeta?.seriesId ||
        (baseSeries.seriesId !== 'unknown' ? baseSeries.seriesId : '');
      if (!targetId) {
        return { updated: baseSeries, added: 0 };
      }

      const view = baseSeries.paginationMeta?.view || 'thumbs';
      const list = baseSeries.paginationMeta?.list || 'series';
      const mergedMap = new Map<string, ComicIssue>(
        baseSeries.issues.map((i) => [i.comicId, i])
      );
      let totalAdded = 0;
      let lastVia: string | undefined;
      let offset = 0;

      for (let page = 0; page < 12; page++) {
        if (baseSeries.expectedTotal && mergedMap.size >= baseSeries.expectedTotal) {
          break;
        }
        if (page > 0) {
          await sleepWithJitter(proxyConfig.minDelayMs, proxyConfig.maxDelayMs);
        }
        const ajaxUrl = `https://leagueofcomicgeeks.com/comic/get_comics?list=${encodeURIComponent(
          list
        )}&list_option=${encodeURIComponent(list)}&series_id=${encodeURIComponent(
          targetId
        )}&view=${encodeURIComponent(view)}&format[]=1&format[]=6&offset=${offset}`;

        const res = await fetchPageHtml(ajaxUrl, proxyConfig);
        lastVia = res.via;
        const pageIssues = parseSeriesAjaxFragment(
          res.html,
          baseSeries.seriesUrl,
          baseSeries.seriesName
        );
        if (pageIssues.length === 0) break;

        let addedInPage = 0;
        for (const item of pageIssues) {
          if (!mergedMap.has(item.comicId)) {
            mergedMap.set(item.comicId, item);
            addedInPage++;
            totalAdded++;
          }
        }
        offset += 145;
        if (addedInPage === 0 && page > 0) break;
      }

      const sortedIssues = Array.from(mergedMap.values()).sort((a, b) => {
        if (b.numericOrder !== a.numericOrder) return b.numericOrder - a.numericOrder;
        return b.comicId.localeCompare(a.comicId);
      });

      return {
        updated: {
          ...baseSeries,
          issues: sortedIssues,
        },
        added: totalAdded,
        via: lastVia,
      };
    },
    [proxyConfig]
  );

  // Step 1: Fetch series list (or direct issue if user pasted a /comic/... URL)
  const handleFetchSeries = async () => {
    const trimmedUrl = seriesUrl.trim();
    if (!trimmedUrl) return;

    setIsLoadingSeries(true);
    setSeriesError(null);

    try {
      const { html, via } = await fetchPageHtml(trimmedUrl, proxyConfig);
      setLastFetchedVia(via);

      const directComic = parseComicUrlInfo(trimmedUrl);
      if (directComic && !trimmedUrl.includes('/comics/series/')) {
        // User entered a direct issue URL
        const parsedVariants = parseIssueHtml(html, trimmedUrl);
        const first = parsedVariants[0];
        const sName = first?.seriesName || 'Comic Series';
        const iNum = first?.issueNumber || '1';
        setSeries({
          seriesId: directComic.comicId,
          seriesName: sName,
          seriesUrl: trimmedUrl,
          fetchedAt: new Date().toISOString(),
          issues: [
            {
              comicId: directComic.comicId,
              issueNumber: iNum,
              numericOrder: parseFloat(iNum) || 0,
              displayTitle: `${sName} #${iNum}`,
              issueUrl: trimmedUrl.split('?')[0],
              releaseDate: '',
              thumbUrl: first?.thumbUrl || '',
              selected: true,
              parseStatus: 'done',
              variantCount: parsedVariants.length,
            },
          ],
        });
        mergeVariantsForComic(directComic.comicId, parsedVariants);
        showToast('success', `已直接解析单期封面，共发现 ${parsedVariants.length} 张封面`);
        return;
      }

      let parsedSeries = parseSeriesHtml(html, trimmedUrl);
      if (parsedSeries.issues.length === 0) {
        setSeriesError(
          '页面加载成功但未能识别到期刊条目，可能是网站改版或返回了简版页面；请尝试通过「粘贴/导入源码」导入完整网页 HTML。'
        );
      } else {
        if (parsedSeries.expectedTotal && parsedSeries.issues.length < parsedSeries.expectedTotal) {
          try {
            const paginated = await fetchRemainingSeriesIssues(parsedSeries);
            parsedSeries = paginated.updated;
            if (paginated.via) setLastFetchedVia(paginated.via);
          } catch {
            // Keep partial issues and let user trigger retry or full HTML import
          }
        }
        setSeries(parsedSeries);
        setVariants([]);
        showToast(
          'success',
          `已从「${parsedSeries.seriesName}」读取 ${parsedSeries.issues.length} 期期刊`
        );
      }
    } catch (err) {
      setSeriesError(
        err instanceof Error
          ? err.message
          : '读取失败，可能遭遇 Cloudflare 拦截或代理限流，请切换 Worker 或导入网页源码。'
      );
    } finally {
      setIsLoadingSeries(false);
    }
  };

  const handleLoadRemainingViaProxy = async () => {
    if (!series || isLoadingRemaining) return;
    setIsLoadingRemaining(true);
    try {
      const { updated, added, via } = await fetchRemainingSeriesIssues(series);
      setSeries(updated);
      if (via) setLastFetchedVia(via);
      if (added > 0) {
        showToast('success', `已通过代理补全 ${added} 期，当前共 ${updated.issues.length} 期期刊`);
      } else {
        showToast('info', '未能从接口拉取到更多新期号，建议使用「导入完整网页源码」直接导入。');
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? `代理补全受限（${err.message}），请使用右侧「导入完整网页源码」。`
          : '代理补全失败，请使用「导入完整网页源码」。'
      );
    } finally {
      setIsLoadingRemaining(false);
    }
  };

  // Manual HTML source import handler (Series or Issue/Variant)
  const handleHtmlImportSubmit = (
    mode: HtmlImportMode,
    html: string,
    url: string,
    mergeWithExisting: boolean
  ) => {
    if (mode === 'series') {
      const parsedSeries = parseSeriesHtml(html, url);
      if (parsedSeries.issues.length === 0) {
        showToast('error', '未能从该 HTML 中识别到期刊列表，请确认复制的是完整的系列页面源代码。');
        return;
      }

      if (mergeWithExisting && series) {
        const mergedMap = new Map<string, ComicIssue>();
        for (const oldItem of series.issues) {
          mergedMap.set(oldItem.comicId, oldItem);
        }
        let addedCount = 0;
        for (const newItem of parsedSeries.issues) {
          const prev = mergedMap.get(newItem.comicId);
          if (!prev) {
            mergedMap.set(newItem.comicId, newItem);
            addedCount++;
          } else if (newItem.embeddedVariants?.length) {
            const existingVars = prev.embeddedVariants || [];
            const varMap = new Map(existingVars.map((v) => [v.uniqueKey, v]));
            for (const v of newItem.embeddedVariants) {
              varMap.set(v.uniqueKey, v);
            }
            mergedMap.set(newItem.comicId, {
              ...prev,
              displayTitle: newItem.displayTitle || prev.displayTitle,
              releaseDate: newItem.releaseDate || prev.releaseDate,
              thumbUrl: newItem.thumbUrl || prev.thumbUrl,
              embeddedVariants: Array.from(varMap.values()),
            });
          }
        }
        const mergedIssues = Array.from(mergedMap.values()).sort((a, b) => {
          if (b.numericOrder !== a.numericOrder) return b.numericOrder - a.numericOrder;
          return b.comicId.localeCompare(a.comicId);
        });
        setSeries({
          ...series,
          expectedTotal: parsedSeries.expectedTotal ?? series.expectedTotal,
          issues: mergedIssues,
        });
        setSeriesError(null);
        setLastFetchedVia('手动源码追加');
        showToast('success', `已追加合并 ${addedCount} 期，当前共 ${mergedIssues.length} 期期刊`);
        return;
      }

      setSeries(parsedSeries);
      setSeriesError(null);
      setVariants([]);
      setLastFetchedVia('手动源码导入');
      showToast('success', `已离线解析「${parsedSeries.seriesName}」，共 ${parsedSeries.issues.length} 期`);
      return;
    }

    // Issue / Variant page HTML import
    const targetIssue = htmlModalState.targetIssue;
    const parsedVariants = parseIssueHtml(
      html,
      url || targetIssue?.issueUrl || '',
      series?.seriesName || 'Transformers',
      targetIssue?.issueNumber || '1'
    );

    if (parsedVariants.length === 0) {
      showToast('error', '未能从该源码中提取到封面信息，请检查是否为正确的单期或变体页 HTML。');
      return;
    }

    const resolvedComicId = parsedVariants[0].comicId;
    mergeVariantsForComic(resolvedComicId, parsedVariants);

    if (series) {
      setSeries((prev) =>
        prev
          ? {
              ...prev,
              issues: prev.issues.map((item) =>
                item.comicId === resolvedComicId || (targetIssue && item.comicId === targetIssue.comicId)
                  ? {
                      ...item,
                      parseStatus: 'done',
                      variantCount: parsedVariants.length,
                      errorMessage: undefined,
                    }
                  : item
              ),
            }
          : prev
      );
    }

    showToast('success', `已手动解析并加入 ${parsedVariants.length} 张封面`);
  };

  // Issue selection handlers
  const handleToggleIssue = (comicId: string) => {
    setSeries((prev) =>
      prev
        ? {
            ...prev,
            issues: prev.issues.map((i) =>
              i.comicId === comicId ? { ...i, selected: !i.selected } : i
            ),
          }
        : prev
    );
  };

  const handleBulkSelectIssues = (ids: string[], selected: boolean) => {
    const idSet = new Set(ids);
    setSeries((prev) =>
      prev
        ? {
            ...prev,
            issues: prev.issues.map((i) =>
              idSet.has(i.comicId) ? { ...i, selected } : i
            ),
          }
        : prev
    );
  };

  // Step 2 -> 3: Run anti-bot throttled analysis queue for selected issues
  const handleStartAnalyze = async () => {
    if (!series) return;
    const targets = series.issues.filter((i) => i.selected);
    if (targets.length === 0) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    pauseRef.current = false;
    setIsPaused(false);
    setIsAnalyzing(true);
    setAnalyzeProgress({
      completed: 0,
      total: targets.length,
      currentIssueLabel: `准备队列（防爬虫间隔 ${proxyConfig.minDelayMs}–${proxyConfig.maxDelayMs}ms）...`,
    });

    // Mark selected issues as queued and uncheck previously parsed issues outside this batch
    const targetIdSet = new Set(targets.map((t) => t.comicId));
    setVariants((prev) =>
      prev.map((v) =>
        targetIdSet.has(v.comicId) ? v : { ...v, checkedForDownload: false }
      )
    );
    setSeries((prev) =>
      prev
        ? {
            ...prev,
            issues: prev.issues.map((i) =>
              targetIdSet.has(i.comicId) ? { ...i, parseStatus: 'queued', errorMessage: undefined } : i
            ),
          }
        : prev
    );

    let completedCount = 0;
    let fallbackCacheCount = 0;
    let failedCount = 0;
    let skipPublicPoolNetwork = false;
    const hasCustomWorker =
      proxyConfig.mode === 'worker' && proxyConfig.workerUrl.trim().length > 0;

    try {
      for (let idx = 0; idx < targets.length; idx++) {
        const issue = targets[idx];

        // Wait while paused
        while (pauseRef.current && !controller.signal.aborted) {
          await new Promise((r) => window.setTimeout(r, 250));
        }
        if (controller.signal.aborted) break;

        setSeries((prev) =>
          prev
            ? {
                ...prev,
                issues: prev.issues.map((i) =>
                  i.comicId === issue.comicId ? { ...i, parseStatus: 'fetching' } : i
                ),
              }
            : prev
        );

        setAnalyzeProgress({
          completed: completedCount,
          total: targets.length,
          currentIssueLabel: `正在读取 ${issue.displayTitle} (${idx + 1}/${targets.length})`,
        });

        try {
          let extracted: CoverVariant[] | null = null;
          let resolvedSource: 'network' | 'series_cache' = 'network';

          if (!hasCustomWorker && (skipPublicPoolNetwork || issue.embeddedVariants?.length) && issue.embeddedVariants?.length) {
            extracted = issue.embeddedVariants;
            resolvedSource = 'series_cache';
            fallbackCacheCount++;
          } else {
            try {
              if (idx > 0 && !skipPublicPoolNetwork) {
                await sleepWithJitter(
                  proxyConfig.minDelayMs,
                  proxyConfig.maxDelayMs,
                  controller.signal
                );
              }

              const { html, via } = await fetchPageHtml(
                issue.issueUrl,
                proxyConfig,
                controller.signal
              );
              setLastFetchedVia(via);

              extracted = parseIssueHtml(
                html,
                issue.issueUrl,
                series.seriesName,
                issue.issueNumber
              );

              // Optional deep fetch for ?variant= subpages to verify exact title & large image
              if (proxyConfig.deepFetchVariants) {
                const subVariants = extracted.filter((v) => v.variantId !== null);
                for (let vIdx = 0; vIdx < subVariants.length; vIdx++) {
                  while (pauseRef.current && !controller.signal.aborted) {
                    await new Promise((r) => window.setTimeout(r, 250));
                  }
                  if (controller.signal.aborted) break;

                  const sub = subVariants[vIdx];
                  setAnalyzeProgress({
                    completed: completedCount,
                    total: targets.length,
                    currentIssueLabel: `校验 ${issue.displayTitle} 变体 (${vIdx + 1}/${subVariants.length})`,
                  });
                  try {
                    await sleepWithJitter(
                      proxyConfig.minDelayMs,
                      proxyConfig.maxDelayMs,
                      controller.signal
                    );
                    const subRes = await fetchPageHtml(sub.pageUrl, proxyConfig, controller.signal);
                    const enriched = enrichVariantFromSubpageHtml(sub, subRes.html);
                    extracted = extracted.map((item) =>
                      item.uniqueKey === enriched.uniqueKey ? enriched : item
                    );
                  } catch (subErr) {
                    if ((subErr as Error).name === 'AbortError') throw subErr;
                    // Keep issue-page extracted metadata if subpage fails
                  }
                }
              }
            } catch (netErr) {
              if ((netErr as Error).name === 'AbortError') throw netErr;
              if (!hasCustomWorker && netErr instanceof AntiBotBlockedError) {
                skipPublicPoolNetwork = true;
              }
              if (issue.embeddedVariants && issue.embeddedVariants.length > 0) {
                extracted = issue.embeddedVariants;
                resolvedSource = 'series_cache';
                fallbackCacheCount++;
              } else {
                throw netErr;
              }
            }
          }

          mergeVariantsForComic(issue.comicId, extracted);

          setSeries((prev) =>
            prev
              ? {
                  ...prev,
                  issues: prev.issues.map((i) =>
                    i.comicId === issue.comicId
                      ? {
                          ...i,
                          parseStatus: 'done',
                          parsedSource: resolvedSource,
                          variantCount: extracted.length,
                          errorMessage: undefined,
                        }
                      : i
                  ),
                }
              : prev
          );
        } catch (err) {
          if ((err as Error).name === 'AbortError') break;

          failedCount++;
          const isBlocked = err instanceof AntiBotBlockedError;
          setSeries((prev) =>
            prev
              ? {
                  ...prev,
                  issues: prev.issues.map((i) =>
                    i.comicId === issue.comicId
                      ? {
                          ...i,
                          parseStatus: isBlocked ? 'blocked' : 'error',
                          errorMessage: err instanceof Error ? err.message : '抓取失败',
                        }
                      : i
                  ),
                }
              : prev
          );
        }

        completedCount++;
        setAnalyzeProgress((prev) => ({ ...prev, completed: completedCount }));
      }

      if (fallbackCacheCount > 0 && failedCount === 0) {
        showToast(
          'success',
          `已从导入的系列源码中直接提取出 ${fallbackCacheCount} 期封面与变体（打包队列已仅保留本次解析期号）`
        );
      } else if (completedCount > 0 && failedCount === 0) {
        showToast(
          'success',
          `已完成 ${completedCount} 期解析，打包队列已仅勾选本次解析期号的未下载封面`
        );
      } else if (failedCount > 0) {
        showToast(
          'error',
          `有 ${failedCount} 期未能自动抓取（目标站 Cloudflare 防护拦截了公共代理），请配置自建 Worker 或点卡片「贴入源码」`
        );
      }
    } finally {
      setIsAnalyzing(false);
      setIsPaused(false);
      abortControllerRef.current = null;
    }
  };

  const handlePauseResume = () => {
    pauseRef.current = !pauseRef.current;
    setIsPaused(pauseRef.current);
  };

  const handleCancelAnalyze = () => {
    abortControllerRef.current?.abort();
    setIsAnalyzing(false);
    setIsPaused(false);
  };

  // Cover gallery mutations
  const handleToggleVariant = (uniqueKey: string) => {
    setVariants((prev) =>
      prev.map((v) =>
        v.uniqueKey === uniqueKey ? { ...v, checkedForDownload: !v.checkedForDownload } : v
      )
    );
  };

  const handleBulkCheckVariants = (keys: string[], checked: boolean) => {
    const keySet = new Set(keys);
    setVariants((prev) =>
      prev.map((v) => (keySet.has(v.uniqueKey) ? { ...v, checkedForDownload: checked } : v))
    );
  };

  const handleUpdateFileName = (uniqueKey: string, newName: string) => {
    const cleaned = sanitizeFileName(newName);
    if (!cleaned) return;
    setVariants((prev) =>
      ensureUniqueFilenames(
        prev.map((v) => (v.uniqueKey === uniqueKey ? { ...v, fileName: cleaned } : v))
      )
    );
  };

  // Step 4: Package selected covers into structured ZIP & record history
  const readyVariants = useMemo(
    () => variants.filter((v) => v.checkedForDownload),
    [variants]
  );

  const selectedIssueIds = useMemo(
    () => (series ? series.issues.filter((i) => i.selected).map((i) => i.comicId) : []),
    [series]
  );

  const handleStartZip = async () => {
    if (readyVariants.length === 0) return;
    setActiveTab('workbench');

    try {
      const result = await packageCoversAsZip(
        readyVariants,
        series?.seriesName || readyVariants[0].seriesName,
        proxyConfig,
        setZipProgress
      );

      if (result.historyEntries.length > 0) {
        const nextHistory = mergeHistoryRecords(history, result.historyEntries);
        setHistory(nextHistory);

        if (
          githubSyncConfig.enabled &&
          githubSyncConfig.autoPushAfterZip &&
          githubSyncConfig.token.trim()
        ) {
          pushHistoryToGitHub(githubSyncConfig, nextHistory)
            .then((res) => {
              setGithubSyncConfig((prev) => ({
                ...prev,
                ...(res.createdGistId ? { gistId: res.createdGistId } : {}),
                lastSyncedAt: res.syncedAt,
              }));
              showToast(
                'success',
                `ZIP 下载完成，并已将 ${result.historyEntries.length} 条新记录同步至 GitHub`
              );
            })
            .catch((err) => {
              showToast(
                'info',
                `ZIP 已下载并记录到本地，但 GitHub 自动同步失败：${
                  err instanceof Error ? err.message : '网络错误'
                }`
              );
            });
        } else {
          showToast(
            'success',
            `已成功打包 ${result.succeededVariants.length} 张封面并记录到增量去重档案`
          );
        }
      }
    } catch (err) {
      setZipProgress({
        phase: 'error',
        completed: 0,
        total: readyVariants.length,
        currentFile: err instanceof Error ? err.message : '打包失败',
        failedItems: [],
      });
    }
  };

  const activeLightboxVariant = useMemo(
    () => variants.find((v) => v.uniqueKey === lightboxVariantKey) || null,
    [variants, lightboxVariantKey]
  );

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        readyToZipCount={readyVariants.length}
        isZipping={
          zipProgress.phase === 'fetching_images' || zipProgress.phase === 'compressing'
        }
        onTriggerZip={handleStartZip}
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-8">
        {activeTab === 'workbench' && (
          <>
            <SeriesInputBar
              seriesUrl={seriesUrl}
              onSeriesUrlChange={setSeriesUrl}
              presets={DEFAULT_SERIES_PRESETS}
              proxyConfig={proxyConfig}
              isLoadingSeries={isLoadingSeries}
              seriesError={seriesError}
              lastFetchedVia={lastFetchedVia}
              onFetchSeries={handleFetchSeries}
              onOpenHtmlImport={() =>
                setHtmlModalState({
                  isOpen: true,
                  mode: 'series',
                  targetUrl: seriesUrl,
                  targetIssue: null,
                })
              }
              onOpenProxySettings={() => setActiveTab('proxy')}
            />

            {!series && !isLoadingSeries && (
              <section className="grid grid-cols-1 gap-4 rounded-xl border border-white/[0.08] bg-[#12141C] p-6 md:grid-cols-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-amber-400">
                    <Layers className="h-4 w-4" />
                    <span className="text-xs font-semibold">1. 按需筛选期数</span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    先加载系列期刊列表，自由勾选目标期号或区间后，再启动限速分析，避免盲目全量抓取。
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-amber-400">
                    <FolderTree className="h-4 w-4" />
                    <span className="text-xs font-semibold">2. 完整变体与目录命名</span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    覆盖主封面、Open Order、Incentive 与 Retailer Exclusives，自动按 <code className="font-mono text-zinc-300">Transformers/#39/</code> 目录打包命名。
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-amber-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span className="text-xs font-semibold">3. 防爬虫兜底与增量去重</span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    若遇 Cloudflare 验证可立即切换自带的 Worker 或<button type="button" onClick={() => setHtmlModalState({ isOpen: true, mode: 'issue', targetUrl: 'https://leagueofcomicgeeks.com/comic/5776090/transformers-39', targetIssue: null })} className="mx-1 text-amber-400 underline underline-offset-2">直接导入单期源码</button>；已下载封面自动跳过。
                  </p>
                </div>
              </section>
            )}

            {series && (
              <IssueSelector
                series={series}
                deepFetchVariants={proxyConfig.deepFetchVariants}
                onToggleDeepFetch={(enabled) =>
                  setProxyConfig((prev) => ({ ...prev, deepFetchVariants: enabled }))
                }
                onToggleIssue={handleToggleIssue}
                onBulkSelect={handleBulkSelectIssues}
                onStartAnalyze={handleStartAnalyze}
                isAnalyzing={isAnalyzing}
                isPaused={isPaused}
                onPauseResume={handlePauseResume}
                onCancelAnalyze={handleCancelAnalyze}
                analyzeProgress={analyzeProgress}
                onImportIssueHtml={(issue) =>
                  setHtmlModalState({
                    isOpen: true,
                    mode: 'issue',
                    targetUrl: issue.issueUrl,
                    targetIssue: issue,
                  })
                }
                onOpenSeriesHtmlImport={() =>
                  setHtmlModalState({
                    isOpen: true,
                    mode: 'series',
                    targetUrl: series.seriesUrl || seriesUrl,
                    targetIssue: null,
                  })
                }
                onLoadRemainingViaProxy={handleLoadRemainingViaProxy}
                isLoadingRemaining={isLoadingRemaining}
                archivedCountsByComicId={archivedCountsByComicId}
              />
            )}

            <CoverGallery
              variants={variants}
              selectedIssueIds={selectedIssueIds}
              onToggleVariant={handleToggleVariant}
              onBulkCheckVariants={handleBulkCheckVariants}
              onUpdateFileName={handleUpdateFileName}
              onOpenLightbox={(v) => setLightboxVariantKey(v.uniqueKey)}
              onStartZip={handleStartZip}
              zipProgress={zipProgress}
            />
          </>
        )}

        {activeTab === 'history' && (
          <HistoryView
            records={history}
            onRemoveRecord={(key) =>
              setHistory((prev) => prev.filter((r) => r.uniqueKey !== key))
            }
            onClearAll={() => setHistory([])}
            onImportRecords={(incoming) =>
              setHistory((prev) => mergeHistoryRecords(prev, incoming))
            }
          />
        )}

        {activeTab === 'proxy' && (
          <ProxySettingsView config={proxyConfig} onChangeConfig={setProxyConfig} />
        )}

        {activeTab === 'github' && (
          <GitHubSyncView
            config={githubSyncConfig}
            onChangeConfig={setGithubSyncConfig}
            localHistory={history}
            onMergedHistory={(remote) =>
              setHistory((prev) => mergeHistoryRecords(prev, remote))
            }
          />
        )}
      </main>

      {/* Modals */}
      <CoverLightbox
        variant={activeLightboxVariant}
        onClose={() => setLightboxVariantKey(null)}
        onToggleCheck={handleToggleVariant}
        onUpdateFileName={handleUpdateFileName}
      />

      <HtmlImportModal
        isOpen={htmlModalState.isOpen}
        initialMode={htmlModalState.mode}
        targetUrl={htmlModalState.targetUrl}
        targetIssueLabel={htmlModalState.targetIssue?.displayTitle}
        hasExistingSeries={series !== null}
        onClose={() => setHtmlModalState((prev) => ({ ...prev, isOpen: false }))}
        onSubmitHtml={handleHtmlImportSubmit}
      />

      {/* Non-intrusive Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-xl border border-white/[0.12] bg-[#1A1D28] px-4 py-3 text-xs text-zinc-100 shadow-lg">
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <Code2 className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span className="leading-relaxed">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="关闭通知"
            className="ml-1 shrink-0 text-zinc-500 hover:text-zinc-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
