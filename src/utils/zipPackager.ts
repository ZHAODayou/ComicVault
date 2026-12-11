import JSZip from 'jszip';
import type { CoverVariant, DownloadHistoryRecord, ProxyConfig, ZipProgress } from '../types/comic';
import { fetchImageBlob, sleepWithJitter } from './networkClient';
import { getImageExtension, sanitizeFileName } from './sanitizer';

export interface PackageResult {
  zipFileName: string;
  succeededVariants: CoverVariant[];
  failedItems: Array<{ fileName: string; imageUrl: string; reason: string }>;
  historyEntries: DownloadHistoryRecord[];
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Package selected CoverVariants into a structured ZIP archive (e.g. Transformers/#39/Transformers #39.jpg).
 */
export async function packageCoversAsZip(
  variants: CoverVariant[],
  seriesName: string,
  proxyConfig: ProxyConfig,
  onProgress: (progress: ZipProgress) => void,
  signal?: AbortSignal
): Promise<PackageResult> {
  const zip = new JSZip();
  const total = variants.length;
  const succeededVariants: CoverVariant[] = [];
  const failedItems: Array<{ fileName: string; imageUrl: string; reason: string }> = [];
  const manifest: Array<{
    uniqueKey: string;
    category: string;
    zipPath: string;
    sourcePage: string;
    imageUrl: string;
  }> = [];

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const item = variants[i];
    const ext = getImageExtension(item.imageUrl);
    const cleanName = sanitizeFileName(item.fileName) || `cover-${i + 1}`;
    const zipEntryPath = `${item.folderPath}/${cleanName}.${ext}`;

    onProgress({
      phase: 'fetching_images',
      completed: i,
      total,
      currentFile: zipEntryPath,
      failedItems: [...failedItems],
    });

    try {
      const blob = await fetchImageBlob(item.imageUrl, proxyConfig, signal);
      zip.file(zipEntryPath, blob);
      succeededVariants.push(item);
      manifest.push({
        uniqueKey: item.uniqueKey,
        category: item.categoryLabel,
        zipPath: zipEntryPath,
        sourcePage: item.pageUrl,
        imageUrl: item.imageUrl,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        throw err;
      }
      failedItems.push({
        fileName: zipEntryPath,
        imageUrl: item.imageUrl,
        reason: err instanceof Error ? err.message : '未知网络错误',
      });
    }

    // Light courtesy delay between image downloads
    if (i < total - 1) {
      await sleepWithJitter(150, 350, signal);
    }
  }

  zip.file(
    'archive-manifest.json',
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        seriesName,
        totalIncluded: succeededVariants.length,
        totalFailed: failedItems.length,
        items: manifest,
        failedItems,
      },
      null,
      2
    )
  );

  onProgress({
    phase: 'compressing',
    completed: total,
    total,
    currentFile: '正在生成 ZIP 压缩包...',
    failedItems: [...failedItems],
  });

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE', // Images are already JPEG/WEBP; STORE is instant and lossless
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeSeries = sanitizeFileName(seriesName).replace(/\s+/g, '_') || 'ComicVault';
  const zipFileName = `${safeSeries}_Covers_${dateStamp}.zip`;

  triggerBlobDownload(zipBlob, zipFileName);

  const nowIso = new Date().toISOString();
  const historyEntries: DownloadHistoryRecord[] = succeededVariants.map((v) => ({
    uniqueKey: v.uniqueKey,
    comicId: v.comicId,
    variantId: v.variantId,
    seriesName: v.seriesName,
    issueNumber: v.issueNumber,
    category: v.category,
    coverTitle: v.fileName,
    folderPath: v.folderPath,
    imageUrl: v.imageUrl,
    pageUrl: v.pageUrl,
    downloadedAt: nowIso,
  }));

  onProgress({
    phase: 'done',
    completed: total,
    total,
    currentFile: zipFileName,
    failedItems,
  });

  return {
    zipFileName,
    succeededVariants,
    failedItems,
    historyEntries,
  };
}
