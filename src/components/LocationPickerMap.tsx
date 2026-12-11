import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polygon, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { MapPin, PencilRuler, RotateCcw } from 'lucide-react';

const PIN_ICON = L.divIcon({
  className: '',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#1d4ed8;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const VERTEX_ICON = L.divIcon({
  className: '',
  html: `<div style="width:11px;height:11px;border-radius:9999px;background:#ffffff;border:2px solid #1d4ed8;box-shadow:0 1px 3px rgba(15,23,42,0.4);"></div>`,
  iconSize: [11, 11],
  iconAnchor: [5, 5],
});

export interface GeoPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

function buildSquareFromPoint(lat: number, lng: number, areaAcres: number): GeoPolygon {
  const areaSqm = Math.max(400, (Number(areaAcres) || 1) * 4046.8564);
  const metersHalf = Math.max(25, Math.min(250, Math.sqrt(areaSqm) * 0.5));
  const dLat = metersHalf / 111_320;
  const dLng = metersHalf / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const ring = [
    [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
    [Number((lng + dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
    [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
    [Number((lng - dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
    [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
  ];
  return { type: 'Polygon', coordinates: [ring] };
}

function MapPickerController({
  latitude,
  longitude,
  drawMode,
  onMapClick,
}: {
  latitude: number;
  longitude: number;
  drawMode: 'PIN' | 'POLYGON';
  onMapClick: (lat: number, lng: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (drawMode === 'PIN') {
      map.setView([latitude, longitude], Math.max(map.getZoom(), 13), { animate: true });
    }
  }, [map, latitude, longitude, drawMode]);

  useMapEvents({
    click(e) {
      onMapClick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });

  return null;
}

export function LocationPickerMap({
  latitude,
  longitude,
  areaAcres,
  initialGeometry,
  onPick,
  onGeometryChange,
}: {
  latitude: number;
  longitude: number;
  areaAcres: number;
  initialGeometry?: GeoPolygon | null;
  onPick: (lat: number, lng: number) => void;
  onGeometryChange?: (polygon: GeoPolygon) => void;
}) {
  const [drawMode, setDrawMode] = useState<'PIN' | 'POLYGON'>('PIN');
  const [vertices, setVertices] = useState<[number, number][]>(() => {
    const coords = initialGeometry?.coordinates?.[0];
    if (Array.isArray(coords) && coords.length >= 4) {
      const unique = coords.slice(0, -1).map(([lng, lat]) => [lat, lng] as [number, number]);
      return unique;
    }
    return [];
  });

  const autoPolygon = useMemo(() => buildSquareFromPoint(latitude, longitude, areaAcres), [latitude, longitude, areaAcres]);

  const polygonLatLngs = useMemo<[number, number][]>(() => {
    if (vertices.length >= 3) {
      return vertices;
    }
    const ring = autoPolygon.coordinates[0].slice(0, -1);
    return ring.map(([lng, lat]) => [lat, lng]);
  }, [vertices, autoPolygon]);

  function handleMapClick(lat: number, lng: number) {
    if (drawMode === 'PIN') {
      setVertices([]);
      onPick(lat, lng);
      onGeometryChange?.(buildSquareFromPoint(lat, lng, areaAcres));
      return;
    }

    const nextVertices: [number, number][] = [...vertices, [lat, lng]];
    setVertices(nextVertices);

    if (nextVertices.length >= 3) {
      const avgLat = Number(
        (nextVertices.reduce((s, v) => s + v[0], 0) / nextVertices.length).toFixed(6),
      );
      const avgLng = Number(
        (nextVertices.reduce((s, v) => s + v[1], 0) / nextVertices.length).toFixed(6),
      );
      onPick(avgLat, avgLng);
      const ring = [
        ...nextVertices.map(([vLat, vLng]) => [vLng, vLat]),
        [nextVertices[0][1], nextVertices[0][0]],
      ];
      onGeometryChange?.({ type: 'Polygon', coordinates: [ring] });
    } else {
      onPick(lat, lng);
    }
  }

  function handleClearPolygon() {
    setVertices([]);
    onGeometryChange?.(buildSquareFromPoint(latitude, longitude, areaAcres));
  }

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
      <div className="px-3 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDrawMode('PIN')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-medium ${
              drawMode === 'PIN'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-3 h-3" />
            Drop Pin
          </button>
          <button
            type="button"
            onClick={() => setDrawMode('POLYGON')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-medium ${
              drawMode === 'POLYGON'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <PencilRuler className="w-3 h-3" />
            Draw Boundary ({vertices.length} pts)
          </button>
          {vertices.length > 0 && (
            <button
              type="button"
              onClick={handleClearPolygon}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 text-slate-600 hover:bg-slate-100"
            >
              <RotateCcw className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>
        <span className="font-mono-tabular text-slate-600" data-testid="picked-coords">
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
      </div>
      <div className="h-60 w-full relative" data-testid="location-picker-map">
        <MapContainer center={[latitude, longitude]} zoom={13} className="h-full w-full" scrollWheelZoom>
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {polygonLatLngs.length >= 3 && (
            <Polygon
              positions={polygonLatLngs}
              pathOptions={{ color: '#1d4ed8', weight: 2, fillColor: '#3b82f6', fillOpacity: 0.25 }}
            />
          )}
          {drawMode === 'POLYGON' && vertices.length === 2 && (
            <Polyline positions={vertices} pathOptions={{ color: '#1d4ed8', weight: 2, dashArray: '4 4' }} />
          )}
          {vertices.map(([vLat, vLng], idx) => (
            <Marker key={`${vLat}-${vLng}-${idx}`} position={[vLat, vLng]} icon={VERTEX_ICON} />
          ))}
          <Marker position={[latitude, longitude]} icon={PIN_ICON} />
          <MapPickerController
            latitude={latitude}
            longitude={longitude}
            drawMode={drawMode}
            onMapClick={handleMapClick}
          />
        </MapContainer>
      </div>
      <div className="px-3 py-1.5 bg-white border-t border-slate-200 text-[11px] text-slate-500">
        {drawMode === 'PIN'
          ? 'Click anywhere on the map to place the parcel pin. A tentative parcel polygon is calculated from your area.'
          : 'Click 3 or more corners on the map to draw your exact parcel boundary.'}
      </div>
    </div>
  );
}
