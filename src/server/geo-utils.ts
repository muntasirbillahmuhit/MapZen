export interface GeoBBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface GeoGeometry {
  type: 'Polygon' | 'MultiPolygon' | string;
  coordinates: unknown;
}

export const BANGLADESH_CENTER = {
  lat: 23.685,
  lng: 90.3563,
  zoom: 6.7,
};

export const BANGLADESH_BOUNDS: GeoBBox = {
  minLng: 87.95,
  minLat: 20.45,
  maxLng: 92.75,
  maxLat: 26.75,
};

export function isWithinBangladesh(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BANGLADESH_BOUNDS.minLat &&
    lat <= BANGLADESH_BOUNDS.maxLat &&
    lng >= BANGLADESH_BOUNDS.minLng &&
    lng <= BANGLADESH_BOUNDS.maxLng
  );
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function collectRings(geometry: GeoGeometry): number[][][] {
  if (!geometry || !geometry.coordinates) return [];
  if (geometry.type === 'Polygon') {
    return geometry.coordinates as number[][][];
  }
  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    return polys.flat();
  }
  return [];
}

function ringAreaAndCentroid(ring: number[][]): {
  area: number;
  cx: number;
  cy: number;
} {
  let doubleArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    doubleArea += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  const area = doubleArea / 2;
  if (Math.abs(area) < 1e-10) {
    let sx = 0;
    let sy = 0;
    for (const [x, y] of ring) {
      sx += x;
      sy += y;
    }
    const n = ring.length || 1;
    return { area: 0, cx: sx / n, cy: sy / n };
  }
  return {
    area,
    cx: cx / (6 * area),
    cy: cy / (6 * area),
  };
}

export function computeGeometryStats(geometry: GeoGeometry): {
  centerLat: number;
  centerLng: number;
  bbox: GeoBBox;
  approxAreaSqKm: number;
} {
  const rings = collectRings(geometry);
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  let bestArea = -1;
  let bestCx = BANGLADESH_CENTER.lng;
  let bestCy = BANGLADESH_CENTER.lat;

  const polygons =
    geometry.type === 'MultiPolygon'
      ? (geometry.coordinates as number[][][][])
      : geometry.type === 'Polygon'
      ? [geometry.coordinates as number[][][]]
      : [];

  let totalAreaDeg2 = 0;

  for (const poly of polygons) {
    const outer = poly[0];
    if (!outer || outer.length === 0) continue;
    for (const [lng, lat] of outer) {
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    }
    const stats = ringAreaAndCentroid(outer);
    const absArea = Math.abs(stats.area);
    totalAreaDeg2 += absArea;
    if (absArea > bestArea) {
      bestArea = absArea;
      bestCx = stats.cx;
      bestCy = stats.cy;
    }
  }

  if (!Number.isFinite(minLng)) {
    for (const ring of rings) {
      for (const [lng, lat] of ring) {
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      }
    }
  }

  const centerLat = Number((Number.isFinite(bestCy) ? bestCy : (minLat + maxLat) / 2).toFixed(6));
  const centerLng = Number((Number.isFinite(bestCx) ? bestCx : (minLng + maxLng) / 2).toFixed(6));
  // Rough spherical conversion at ~23.7 deg N: 1 deg lat ~ 110.75 km, 1 deg lng ~ 101.9 km
  const approxAreaSqKm = Number((totalAreaDeg2 * 110.75 * 101.9).toFixed(1));

  return {
    centerLat,
    centerLng,
    bbox: {
      minLng: Number(minLng.toFixed(5)),
      minLat: Number(minLat.toFixed(5)),
      maxLng: Number(maxLng.toFixed(5)),
      maxLat: Number(maxLat.toFixed(5)),
    },
    approxAreaSqKm,
  };
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInGeometry(lng: number, lat: number, geometry: GeoGeometry): boolean {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][];
    if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
    for (let i = 1; i < rings.length; i++) {
      if (pointInRing(lng, lat, rings[i])) return false;
    }
    return true;
  }
  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    for (const rings of polys) {
      if (!rings.length) continue;
      if (pointInRing(lng, lat, rings[0])) {
        let inHole = false;
        for (let i = 1; i < rings.length; i++) {
          if (pointInRing(lng, lat, rings[i])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) return true;
      }
    }
  }
  return false;
}
