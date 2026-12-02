export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: number[][];
}

export interface GeoValidationResult {
  valid: boolean;
  error?: string;
}

export function isValidCoordinatePair(coord: unknown): coord is [number, number] {
  if (!Array.isArray(coord) || coord.length < 2) return false;
  const [lng, lat] = coord;
  if (typeof lng !== 'number' || typeof lat !== 'number') return false;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  if (lng < -180 || lng > 180) return false;
  if (lat < -90 || lat > 90) return false;
  return true;
}

export function validatePolygonGeoJson(geo: unknown): GeoValidationResult {
  if (!geo || typeof geo !== 'object') {
    return { valid: false, error: 'Geometry must be a GeoJSON object' };
  }
  const obj = geo as Record<string, unknown>;
  if (obj.type !== 'Polygon') {
    return { valid: false, error: 'Geometry type must be Polygon' };
  }
  if (!Array.isArray(obj.coordinates) || obj.coordinates.length === 0) {
    return { valid: false, error: 'Polygon must have at least one linear ring' };
  }

  for (let rIdx = 0; rIdx < obj.coordinates.length; rIdx++) {
    const ring = obj.coordinates[rIdx];
    if (!Array.isArray(ring) || ring.length < 4) {
      return { valid: false, error: `Polygon ring ${rIdx} must have at least 4 positions` };
    }
    for (let pIdx = 0; pIdx < ring.length; pIdx++) {
      if (!isValidCoordinatePair(ring[pIdx])) {
        return {
          valid: false,
          error: `Invalid coordinate at ring ${rIdx}, position ${pIdx}: longitude [-180,180], latitude [-90,90]`,
        };
      }
    }
    const first = ring[0] as number[];
    const last = ring[ring.length - 1] as number[];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      return { valid: false, error: `Polygon ring ${rIdx} is not closed (first and last positions must match)` };
    }
  }

  return { valid: true };
}

export function validateLineStringGeoJson(geo: unknown): GeoValidationResult {
  if (!geo || typeof geo !== 'object') {
    return { valid: false, error: 'Alignment geometry must be a GeoJSON object' };
  }
  const obj = geo as Record<string, unknown>;
  if (obj.type !== 'LineString') {
    return { valid: false, error: 'Alignment geometry type must be LineString' };
  }
  if (!Array.isArray(obj.coordinates) || obj.coordinates.length < 2) {
    return { valid: false, error: 'LineString must have at least 2 positions' };
  }
  for (let i = 0; i < obj.coordinates.length; i++) {
    if (!isValidCoordinatePair(obj.coordinates[i])) {
      return { valid: false, error: `Invalid coordinate at position ${i}` };
    }
  }
  return { valid: true };
}

export function parseBbox(bboxParam: string | undefined): [number, number, number, number] | null {
  if (!bboxParam) return null;
  const parts = bboxParam.split(',').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLng < -180 || maxLng > 180 || minLat < -90 || maxLat > 90 || minLng > maxLng || minLat > maxLat) {
    return null;
  }
  return [minLng, minLat, maxLng, maxLat];
}
