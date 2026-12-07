import type { BBox, OfflineRegionItem } from '../types/map';

const DB_NAME = 'bangladesh-maps-offline';
const STORE_NAME = 'regions';
const CACHE_NAME = 'bd-maps-offline-geo-v1';

export interface DownloadedRegionRecord {
  slug: string;
  nameEn: string;
  nameBn: string;
  bbox: BBox;
  tileCount: number;
  bytesStored: number;
  downloadedAt: string;
  placesSnapshot: unknown[];
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slug' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listDownloadedRegions(): Promise<DownloadedRegionRecord[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result as DownloadedRegionRecord[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteDownloadedRegion(slug: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(slug);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function downloadOfflineRegion(
  region: OfflineRegionItem,
  onProgress: (pct: number) => void,
  signal?: AbortSignal
): Promise<DownloadedRegionRecord> {
  const centerLat = (region.bboxJson.minLat + region.bboxJson.maxLat) / 2;
  const centerLng = (region.bboxJson.minLng + region.bboxJson.maxLng) / 2;
  const cache = await caches.open(CACHE_NAME);

  let bytesStored = 0;
  let itemCount = 0;

  // 1. Fetch & cache regional places metadata
  const placesUrl = `/api/v1/places/nearby?lat=${centerLat}&lng=${centerLng}&category=all&radiusKm=80`;
  const placesRes = await fetch(placesUrl, { signal });
  const placesData = placesRes.ok ? await placesRes.json() : { places: [] };
  if (placesRes.ok) {
    const placesJson = JSON.stringify(placesData);
    bytesStored += placesJson.length;
    itemCount += Array.isArray(placesData.places) ? placesData.places.length : 1;
    await cache.put(
      placesUrl,
      new Response(placesJson, { headers: { 'Content-Type': 'application/json' } })
    );
  }
  onProgress(35);

  if (signal?.aborted) {
    throw new DOMException('Download paused', 'AbortError');
  }

  // 2. Cache division & district administrative GeoJSON boundaries and categories
  const geoUrls = [
    '/api/v1/geography/divisions/geojson',
    '/api/v1/geography/districts/geojson',
    '/api/v1/geography/categories',
  ];

  for (let i = 0; i < geoUrls.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Download paused', 'AbortError');
    }
    const url = geoUrls[i];
    try {
      const res = await fetch(url, { signal });
      if (res.ok) {
        const text = await res.text();
        bytesStored += text.length;
        itemCount += 1;
        await cache.put(
          url,
          new Response(text, { headers: { 'Content-Type': 'application/json' } })
        );
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
    }
    onProgress(35 + Math.round(((i + 1) / geoUrls.length) * 65));
  }

  const record: DownloadedRegionRecord = {
    slug: region.slug,
    nameEn: region.nameEn,
    nameBn: region.nameBn,
    bbox: region.bboxJson,
    tileCount: itemCount,
    bytesStored,
    downloadedAt: new Date().toISOString(),
    placesSnapshot: placesData.places || [],
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return record;
}

export async function estimateStorageUsage(): Promise<{ usedMb: number; quotaMb: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const est = await navigator.storage.estimate();
  return {
    usedMb: Number(((est.usage || 0) / (1024 * 1024)).toFixed(2)),
    quotaMb: Number(((est.quota || 0) / (1024 * 1024)).toFixed(0)),
  };
}
