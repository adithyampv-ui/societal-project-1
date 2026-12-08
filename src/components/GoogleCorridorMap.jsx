import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map,
  Pin,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import Supercluster from 'supercluster';
import { Maximize2, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api, formatInr, formatNumber, formatStageLabel } from '../services/api.ts';
import { MapView } from './MapView.tsx';
import { SimulatedBadge } from './SimulatedBadge.tsx';

export const STAGE_COLORS = {
  IDENTIFIED: '#64748B',
  SECTION_4_NOTICE: '#D97706',
  SECTION_11_PRELIM: '#EA580C',
  SURVEY_COMPLETED: '#2563EB',
  AWARD_DECLARED: '#7C3AED',
  COMPENSATION_PAID: '#15803D',
  POSSESSION_TAKEN: '#065F46',
};

const MAP_TYPES = [
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'roadmap', label: 'Roadmap' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'terrain', label: 'Terrain' },
];

const DEFAULT_CENTER = { lat: 13.0, lng: 77.33 };
const VIEWPORT_CULL_THRESHOLD = 500;

function degreesPerPixel(zoomLevel) {
  return 360 / (Math.pow(2, zoomLevel) * 256);
}

function useMapViewport(padding = 80) {
  const map = useMap();
  const [bbox, setBbox] = useState([-180, -90, 180, 90]);
  const [zoom, setZoom] = useState(10);

  useEffect(() => {
    if (!map) return;

    const syncViewport = () => {
      const bounds = map.getBounds();
      const currentZoom = map.getZoom();
      if (!bounds || typeof currentZoom !== 'number') return;

      const sw = bounds.getSouthWest();
      const ne = bounds.getNorthEast();
      const paddingDeg = degreesPerPixel(currentZoom) * padding;

      const n = Math.min(90, ne.lat() + paddingDeg);
      const s = Math.max(-90, sw.lat() - paddingDeg);
      const w = sw.lng() - paddingDeg;
      const e = ne.lng() + paddingDeg;

      setBbox([w, s, e, n]);
      setZoom(currentZoom);
    };

    syncViewport();
    const listener = map.addListener('idle', syncViewport);
    return () => listener.remove();
  }, [map, padding]);

  return { bbox, zoom };
}

function toLatLngPaths(coordinates) {
  if (!Array.isArray(coordinates)) return [];
  return coordinates
    .filter((ring) => Array.isArray(ring) && ring.length >= 3)
    .map((ring) =>
      ring
        .filter((pt) => Array.isArray(pt) && pt.length >= 2)
        .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) })),
    )
    .filter((ring) => ring.length >= 3);
}

function isPointInBbox(lat, lng, bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return true;
  const [west, south, east, north] = bbox;
  if (lat < south || lat > north) return false;
  if (west <= east) {
    return lng >= west && lng <= east;
  }
  return lng >= west || lng <= east;
}

const MemoizedAlignmentPolyline = memo(function MemoizedAlignmentPolyline({ alignment }) {
  const map = useMap();
  const polyRef = useRef(null);

  const path = useMemo(() => {
    const coords = alignment?.geometry?.coordinates;
    if (!Array.isArray(coords)) return [];
    return coords
      .filter((c) => Array.isArray(c) && c.length >= 2)
      .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }));
  }, [alignment]);

  useEffect(() => {
    if (!map || !window.google?.maps || path.length < 2) return;

    const polyline = new window.google.maps.Polyline({
      map,
      path,
      geodesic: true,
      strokeColor: '#0F172A',
      strokeOpacity: 0,
      strokeWeight: 4,
      icons: [
        {
          icon: {
            path: 'M 0,-1 0,1',
            strokeOpacity: 0.9,
            strokeColor: '#0F172A',
            scale: 3.5,
          },
          offset: '0',
          repeat: '14px',
        },
      ],
      clickable: false,
      zIndex: 1,
    });
    polyRef.current = polyline;

    return () => {
      polyline.setMap(null);
      polyRef.current = null;
    };
  }, [map, path]);

  return null;
});

const MemoizedPlotPolygon = memo(function MemoizedPlotPolygon({
  feature,
  isSelected,
  isHighlighted,
  onSelect,
}) {
  const map = useMap();
  const polygonRef = useRef(null);
  const props = feature.properties;

  const paths = useMemo(
    () => toLatLngPaths(feature.geometry?.coordinates),
    [feature.geometry],
  );

  const fillColor = STAGE_COLORS[props.acquisitionStage] || '#1D4ED8';
  const strokeColor = isHighlighted ? '#FACC15' : isSelected ? '#0F172A' : fillColor;
  const strokeWeight = isHighlighted ? 4 : isSelected ? 3 : 2;
  const fillOpacity = isHighlighted ? 0.58 : isSelected ? 0.48 : 0.34;
  const zIndex = isHighlighted ? 20 : isSelected ? 15 : 5;

  useEffect(() => {
    if (!map || !window.google?.maps || paths.length === 0) return;

    const polygon = new window.google.maps.Polygon({
      map,
      paths,
      strokeColor,
      strokeOpacity: 0.95,
      strokeWeight,
      fillColor,
      fillOpacity,
      clickable: true,
      zIndex,
    });
    polygonRef.current = polygon;

    const clickListener = polygon.addListener('click', () => {
      onSelect(feature);
    });

    return () => {
      clickListener.remove();
      polygon.setMap(null);
      polygonRef.current = null;
    };
    // Intentionally keep styling reactive via setOptions below to avoid recreating polygons on stage/highlight updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, paths]);

  useEffect(() => {
    if (!polygonRef.current) return;
    polygonRef.current.setOptions({
      strokeColor,
      strokeWeight,
      fillColor,
      fillOpacity,
      zIndex,
    });
  }, [strokeColor, strokeWeight, fillColor, fillOpacity, zIndex]);

  return null;
});

function CorridorMapContent({
  features,
  alignments,
  showAlignments,
  showPolygons,
  showClusters,
  selectedPlotId,
  highlightedIds,
  fitTrigger,
  panTarget,
  onSelectPlot,
  onClearSelection,
}) {
  const map = useMap();
  const { bbox, zoom } = useMapViewport(80);
  const lastFitTriggerRef = useRef(-1);

  // Fit bounds on initial data load, filter change, or explicit Fit Bounds trigger (never on incremental SSE updates)
  useEffect(() => {
    if (!map || !window.google?.maps) return;
    if (fitTrigger === lastFitTriggerRef.current) return;

    const hasGeometry = features.length > 0 || alignments.length > 0;
    if (!hasGeometry) return;

    const bounds = new window.google.maps.LatLngBounds();
    let pointCount = 0;

    for (const f of features) {
      const p = f.properties;
      if (typeof p.latitude === 'number' && typeof p.longitude === 'number') {
        bounds.extend({ lat: p.latitude, lng: p.longitude });
        pointCount += 1;
      }
    }

    for (const al of alignments) {
      for (const coord of al.geometry?.coordinates || []) {
        if (Array.isArray(coord) && coord.length >= 2) {
          bounds.extend({ lat: Number(coord[1]), lng: Number(coord[0]) });
          pointCount += 1;
        }
      }
    }

    if (pointCount > 0) {
      lastFitTriggerRef.current = fitTrigger;
      map.fitBounds(bounds, 48);
      window.google.maps.event.addListenerOnce(map, 'idle', () => {
        const z = map.getZoom();
        if (typeof z === 'number' && z > 15) {
          map.setZoom(15);
        }
      });
    }
  }, [map, features, alignments, fitTrigger]);

  // Smooth pan & zoom when searching for a specific plot
  useEffect(() => {
    if (!map || !panTarget) return;
    map.panTo({ lat: panTarget.lat, lng: panTarget.lng });
    const currentZoom = map.getZoom() || 10;
    if (currentZoom < 15) {
      map.setZoom(15);
    }
  }, [map, panTarget]);

  // Performance optimization: cull polygons to current viewport bounds when dataset exceeds 500 parcels
  const visibleFeatures = useMemo(() => {
    if (features.length <= VIEWPORT_CULL_THRESHOLD) return features;
    return features.filter((f) => {
      const p = f.properties;
      return isPointInBbox(p.latitude, p.longitude, bbox) || p.id === selectedPlotId;
    });
  }, [features, bbox, selectedPlotId]);

  const featureById = useMemo(() => {
    const lookup = {};
    for (const f of features) {
      lookup[f.properties.id] = f;
    }
    return lookup;
  }, [features]);

  const pointGeoJson = useMemo(() => {
    return features
      .filter((f) => typeof f.properties.latitude === 'number' && typeof f.properties.longitude === 'number')
      .map((f) => ({
        type: 'Feature',
        id: f.properties.id,
        properties: {
          plotId: f.properties.id,
          plotCode: f.properties.plotCode,
          acquisitionStage: f.properties.acquisitionStage,
          hasPolygon: Boolean(f.geometry?.coordinates?.[0]?.length >= 3),
        },
        geometry: {
          type: 'Point',
          coordinates: [f.properties.longitude, f.properties.latitude],
        },
      }));
  }, [features]);

  const clusterer = useMemo(() => {
    const instance = new Supercluster({
      radius: 55,
      maxZoom: 14,
    });
    instance.load(pointGeoJson);
    return instance;
  }, [pointGeoJson]);

  const clusters = useMemo(() => {
    if (!showClusters) {
      return pointGeoJson.filter((pt) =>
        features.length <= VIEWPORT_CULL_THRESHOLD
          ? true
          : isPointInBbox(pt.geometry.coordinates[1], pt.geometry.coordinates[0], bbox),
      );
    }
    return clusterer.getClusters(bbox, Math.round(zoom));
  }, [clusterer, bbox, zoom, showClusters, pointGeoJson, features.length]);

  const selectedFeature = selectedPlotId ? featureById[selectedPlotId] || null : null;

  const handleClusterClick = useCallback(
    (clusterId, lat, lng) => {
      if (!map) return;
      const expansionZoom = Math.min(clusterer.getClusterExpansionZoom(clusterId), 16);
      map.panTo({ lat, lng });
      map.setZoom(expansionZoom);
    },
    [map, clusterer],
  );

  return (
    <>
      {showAlignments &&
        alignments.map((al) => <MemoizedAlignmentPolyline key={al.id} alignment={al} />)}

      {showPolygons &&
        visibleFeatures.map((feat) => {
          const id = feat.properties.id;
          return (
            <MemoizedPlotPolygon
              key={id}
              feature={feat}
              isSelected={selectedPlotId === id}
              isHighlighted={Boolean(highlightedIds[id])}
              onSelect={onSelectPlot}
            />
          );
        })}

      {clusters.map((item) => {
        const [lng, lat] = item.geometry.coordinates;
        const props = item.properties || {};
        if (props.cluster) {
          const count = props.point_count || 0;
          const sizePx = count >= 100 ? 42 : count >= 10 ? 36 : 30;
          return (
            <AdvancedMarker
              key={`cluster-${props.cluster_id}`}
              position={{ lat, lng }}
              onClick={() => handleClusterClick(props.cluster_id, lat, lng)}
              title={`${count} parcels in cluster — click to zoom`}
              zIndex={30}
            >
              <div
                style={{
                  width: sizePx,
                  height: sizePx,
                  borderRadius: '9999px',
                  backgroundColor: '#0F172A',
                  color: '#FFFFFF',
                  border: '2px solid #FFFFFF',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {props.point_count_abbreviated}
              </div>
            </AdvancedMarker>
          );
        }

        const feat = featureById[props.plotId];
        if (!feat) return null;
        const fp = feat.properties;
        const color = STAGE_COLORS[fp.acquisitionStage] || '#1D4ED8';
        const isSelected = selectedPlotId === fp.id;
        const isHighlighted = Boolean(highlightedIds[fp.id]);

        return (
          <AdvancedMarker
            key={`marker-${fp.id}`}
            position={{ lat, lng }}
            onClick={() => onSelectPlot(feat)}
            title={`${fp.plotCode} · ${fp.village}`}
            zIndex={isHighlighted ? 40 : isSelected ? 35 : 10}
          >
            <Pin
              background={color}
              borderColor={isHighlighted ? '#FACC15' : isSelected ? '#0F172A' : '#FFFFFF'}
              glyphColor="#FFFFFF"
              scale={isHighlighted ? 1.2 : isSelected ? 1.1 : 0.9}
            />
          </AdvancedMarker>
        );
      })}

      {selectedFeature && (
        <InfoWindow
          position={{
            lat: selectedFeature.properties.latitude,
            lng: selectedFeature.properties.longitude,
          }}
          maxWidth={290}
          onCloseClick={onClearSelection}
        >
          <div className="min-w-[220px] text-xs leading-relaxed text-slate-800 space-y-1 p-0.5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
              <span className="font-bold text-sm text-slate-900 font-mono-tabular">
                {selectedFeature.properties.plotCode}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                {selectedFeature.properties.village}
              </span>
            </div>
            <div>
              <span className="font-semibold">Owners:</span>{' '}
              <span className="font-mono-tabular">
                {selectedFeature.properties.ownerCount ?? 1}
              </span>
            </div>
            <div>
              <span className="font-semibold">Area:</span>{' '}
              <span className="font-mono-tabular">
                {formatNumber(selectedFeature.properties.areaSqm)} sqm
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold">Stage:</span>
              <span
                className="inline-block w-2 h-2 rounded-xs shrink-0"
                style={{
                  backgroundColor:
                    STAGE_COLORS[selectedFeature.properties.acquisitionStage] || '#1D4ED8',
                }}
              />
              <span>{formatStageLabel(selectedFeature.properties.acquisitionStage)}</span>
            </div>
            <div>
              <span className="font-semibold">Survey Status:</span>{' '}
              <span>{selectedFeature.properties.surveyStatus}</span>
            </div>
            <div>
              <span className="font-semibold">Compensation:</span>{' '}
              <span>{selectedFeature.properties.compensationStatus}</span>{' '}
              <span className="font-mono-tabular text-slate-600">
                ({formatInr(selectedFeature.properties.compensationAmountInr)})
              </span>
            </div>
            <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between">
              <Link
                to={`/plots?search=${encodeURIComponent(selectedFeature.properties.plotCode)}`}
                className="font-semibold text-blue-700 hover:text-blue-900 underline"
              >
                View details
              </Link>
              <span className="text-[10px] font-mono-tabular text-slate-500">
                {selectedFeature.properties.projectCode}
              </span>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function GoogleMapCanvas({
  apiKey,
  projects,
  heightClass,
  refreshTick,
  mapTypeId,
  features,
  alignments,
  showAlignments,
  showPolygons,
  showClusters,
  selectedPlotId,
  highlightedIds,
  fitTrigger,
  panTarget,
  onSelectPlot,
  onClearSelection,
  onMapTypeChange,
}) {
  const loadingStatus = useApiLoadingStatus();

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="space-y-3">
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-xs"
        >
          Google Maps could not be initialized ({loadingStatus}). Showing the fallback OpenStreetMap
          view so GIS parcels remain accessible.
        </div>
        <MapView projects={projects} heightClass={heightClass} refreshTick={refreshTick} />
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClass}`}>
      {loadingStatus !== APILoadingStatus.LOADED && (
        <div className="absolute inset-0 z-10 bg-slate-100/80 flex items-center justify-center text-xs font-medium text-slate-600">
          Loading Google Maps GIS layers...
        </div>
      )}
      <Map
        mapId="DEMO_MAP_ID"
        defaultCenter={DEFAULT_CENTER}
        defaultZoom={10}
        mapTypeId={mapTypeId}
        onMapTypeIdChanged={(ev) => {
          const next = ev?.map?.getMapTypeId?.() ?? ev?.detail?.mapTypeId;
          if (typeof next === 'string' && next !== mapTypeId) {
            onMapTypeChange(next);
          }
        }}
        zoomControl
        fullscreenControl
        mapTypeControl
        streetViewControl={false}
        gestureHandling="greedy"
        onClick={onClearSelection}
        style={{ width: '100%', height: '100%' }}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      >
        <CorridorMapContent
          features={features}
          alignments={alignments}
          showAlignments={showAlignments}
          showPolygons={showPolygons}
          showClusters={showClusters}
          selectedPlotId={selectedPlotId}
          highlightedIds={highlightedIds}
          fitTrigger={fitTrigger}
          panTarget={panTarget}
          onSelectPlot={onSelectPlot}
          onClearSelection={onClearSelection}
        />
      </Map>
    </div>
  );
}

/**
 * @param {{ projects?: Array<import('../types/portal.ts').Project>; heightClass?: string; refreshTick?: number }} props
 */
export function GoogleCorridorMap({
  projects = [],
  heightClass = 'h-[620px]',
  refreshTick = 0,
}) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_KEY || '').trim();
  const { streamStatus, lastEvent } = useAuth();

  const [geo, setGeo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);

  const [projectId, setProjectId] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [surveyFilter, setSurveyFilter] = useState('');
  const [showAlignments, setShowAlignments] = useState(true);
  const [showPolygons, setShowPolygons] = useState(true);
  const [showClusters, setShowClusters] = useState(true);
  const [mapTypeId, setMapTypeId] = useState('hybrid');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlotId, setSelectedPlotId] = useState(null);
  const [highlightedIds, setHighlightedIds] = useState({});
  const [fitTrigger, setFitTrigger] = useState(0);
  const [panTarget, setPanTarget] = useState(null);

  const highlightTimersRef = useRef({});

  const triggerHighlight = useCallback((plotId) => {
    if (!plotId) return;
    setHighlightedIds((prev) => ({ ...prev, [plotId]: true }));
    if (highlightTimersRef.current[plotId]) {
      window.clearTimeout(highlightTimersRef.current[plotId]);
    }
    highlightTimersRef.current[plotId] = window.setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = { ...prev };
        delete next[plotId];
        return next;
      });
      delete highlightTimersRef.current[plotId];
    }, 3500);
  }, []);

  useEffect(() => {
    const timers = highlightTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const fetchGeo = useCallback(
    async ({ silent = false, refit = false } = {}) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (projectId) params.set('projectId', projectId);
        if (stageFilter) params.set('status', stageFilter);
        if (surveyFilter) params.set('surveyStatus', surveyFilter);
        const res = await api.get(`/geo/plots?${params.toString()}`);
        setGeo(res.data);
        setLastUpdatedAt(new Date().toISOString());
        if (refit) {
          setFitTrigger((c) => c + 1);
        }
      } catch {
        setError('Unable to load geospatial plot layers.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [projectId, stageFilter, surveyFilter],
  );

  // Initial load & filter changes refit bounds; manual refresh keeps viewport if user panned, or refreshes cleanly
  useEffect(() => {
    if (!apiKey) return;
    void fetchGeo({ silent: false, refit: true });
  }, [apiKey, fetchGeo]);

  useEffect(() => {
    if (!apiKey || refreshTick === 0) return;
    void fetchGeo({ silent: false, refit: false });
  }, [apiKey, refreshTick, fetchGeo]);

  // Debounced incremental live SSE updates without resetting zoom or position
  const lastProcessedEventIdRef = useRef(null);
  useEffect(() => {
    if (!apiKey || !lastEvent || lastEvent.id === lastProcessedEventIdRef.current) return;
    lastProcessedEventIdRef.current = lastEvent.id;

    const timer = window.setTimeout(() => {
      const eventPlotId = lastEvent.plotId || lastEvent.data?.plotId;
      const eventPlotCode = lastEvent.data?.plotCode;

      if (lastEvent.type === 'sync.completed') {
        void fetchGeo({ silent: true, refit: false });
        return;
      }

      if (
        lastEvent.type === 'plot.stage_changed' ||
        lastEvent.type === 'survey.submitted' ||
        lastEvent.type === 'survey.approved' ||
        lastEvent.type === 'survey.returned' ||
        lastEvent.type === 'compensation.status_changed'
      ) {
        let matchedId = null;

        setGeo((prev) => {
          if (!prev?.features) return prev;
          let changed = false;
          const nextFeatures = prev.features.map((feat) => {
            const matches =
              (eventPlotId && feat.properties.id === eventPlotId) ||
              (eventPlotCode && feat.properties.plotCode === eventPlotCode);
            if (!matches) return feat;

            matchedId = feat.properties.id;
            changed = true;
            const nextProps = { ...feat.properties };

            if (lastEvent.type === 'plot.stage_changed' && lastEvent.data?.toStage) {
              nextProps.acquisitionStage = String(lastEvent.data.toStage);
            } else if (
              (lastEvent.type === 'survey.submitted' ||
                lastEvent.type === 'survey.approved' ||
                lastEvent.type === 'survey.returned') &&
              lastEvent.data?.status
            ) {
              nextProps.surveyStatus = String(lastEvent.data.status);
            } else if (
              lastEvent.type === 'compensation.status_changed' &&
              lastEvent.data?.status
            ) {
              const compStatus = String(lastEvent.data.status);
              nextProps.compensationStatus = compStatus;
              if (compStatus === 'DISBURSED') {
                nextProps.acquisitionStage = 'COMPENSATION_PAID';
              }
            }

            return { ...feat, properties: nextProps };
          });

          return changed ? { ...prev, features: nextFeatures } : prev;
        });

        setLastUpdatedAt(lastEvent.timestamp || new Date().toISOString());
        if (matchedId || eventPlotId) {
          triggerHighlight(matchedId || eventPlotId);
        }
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [apiKey, lastEvent, fetchGeo, triggerHighlight]);

  const features = useMemo(() => geo?.features ?? [], [geo]);
  const alignments = useMemo(() => geo?.alignments ?? [], [geo]);
  const isSimulated = Boolean(
    geo?.metadata?.isSimulated || features.some((f) => f.properties.isSimulated),
  );

  // Fallback gracefully if VITE_GOOGLE_MAPS_KEY is missing
  if (!apiKey) {
    return (
      <div className="space-y-3">
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2"
        >
          <div>
            <span className="font-semibold">Google Maps API key is not configured:</span> set{' '}
            <code className="font-mono-tabular bg-amber-100 px-1 py-0.5 rounded">
              VITE_GOOGLE_MAPS_KEY
            </code>{' '}
            in your environment to enable Google Maps Satellite/Hybrid corridor layers. Falling back
            to OpenStreetMap (Leaflet) so parcels remain accessible.
          </div>
        </div>
        <MapView projects={projects} heightClass={heightClass} refreshTick={refreshTick} />
      </div>
    );
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSelectedPlotId(null);
      return;
    }
    const found = features.find((f) => f.properties.plotCode.toLowerCase().includes(q));
    if (found) {
      const p = found.properties;
      setSelectedPlotId(p.id);
      triggerHighlight(p.id);
      setPanTarget({ lat: p.latitude, lng: p.longitude, seq: Date.now() });
    }
  }

  const streamLabel =
    streamStatus === 'connected'
      ? 'Connected'
      : streamStatus === 'reconnecting'
        ? 'Reconnecting'
        : 'Disconnected';

  const streamDotClass =
    streamStatus === 'connected'
      ? 'bg-emerald-600'
      : streamStatus === 'reconnecting'
        ? 'bg-amber-500'
        : 'bg-slate-400';

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Top GIS Controls & Live Stream Toolbar */}
      <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-slate-50/70">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter map by project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter map by acquisition stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
            >
              <option value="">All Stages</option>
              {Object.keys(STAGE_COLORS).map((s) => (
                <option key={s} value={s}>
                  {formatStageLabel(s)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter map by survey status"
              value={surveyFilter}
              onChange={(e) => setSurveyFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
            >
              <option value="">All Survey Statuses</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="APPROVED">Approved</option>
              <option value="RETURNED">Returned</option>
            </select>

            <div
              className="inline-flex rounded-md border border-slate-300 bg-white overflow-hidden"
              role="group"
              aria-label="Google Maps view type"
            >
              {MAP_TYPES.map((mt) => (
                <button
                  key={mt.id}
                  type="button"
                  onClick={() => setMapTypeId(mt.id)}
                  className={`px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    mapTypeId === mt.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {mt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isSimulated && <SimulatedBadge isSimulated />}
            <span
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 whitespace-nowrap"
              title="Real-time Server-Sent Events connection"
            >
              <span className={`w-2 h-2 rounded-full ${streamDotClass}`} />
              <span>Live Stream: {streamLabel}</span>
            </span>
            {lastUpdatedAt && (
              <span className="font-mono-tabular text-slate-500 whitespace-nowrap">
                Last updated: {new Date(lastUpdatedAt).toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => void fetchGeo({ silent: false, refit: false })}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showAlignments}
                onChange={(e) => setShowAlignments(e.target.checked)}
              />
              Alignments
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showPolygons}
                onChange={(e) => setShowPolygons(e.target.checked)}
              />
              Parcel Polygons
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showClusters}
                onChange={(e) => setShowClusters(e.target.checked)}
              />
              Cluster Markers
            </label>
          </div>

          <div className="flex items-center gap-2">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find Plot (PLT-101)"
                aria-label="Search by plot ID"
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white w-48 font-mono-tabular"
              />
              <button
                type="submit"
                aria-label="Locate plot on map"
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                Find
              </button>
            </form>
            <button
              type="button"
              onClick={() => setFitTrigger((c) => c + 1)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Fit Bounds
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border-b border-red-200">{error}</div>
      )}

      {/* Map Canvas (kept clean of overlays so Google branding/attribution remain unobstructed) */}
      <div className="relative">
        {loading && (
          <div className="absolute inset-0 z-10 bg-slate-100/75 flex items-center justify-center text-xs font-medium text-slate-600 pointer-events-none">
            Loading cadastral GIS layers...
          </div>
        )}
        <APIProvider apiKey={apiKey} libraries={['marker']}>
          <GoogleMapCanvas
            apiKey={apiKey}
            projects={projects}
            heightClass={heightClass}
            refreshTick={refreshTick}
            mapTypeId={mapTypeId}
            features={features}
            alignments={alignments}
            showAlignments={showAlignments}
            showPolygons={showPolygons}
            showClusters={showClusters}
            selectedPlotId={selectedPlotId}
            highlightedIds={highlightedIds}
            fitTrigger={fitTrigger}
            panTarget={panTarget}
            onSelectPlot={(feat) => setSelectedPlotId(feat.properties.id)}
            onClearSelection={() => setSelectedPlotId(null)}
            onMapTypeChange={setMapTypeId}
          />
        </APIProvider>
      </div>

      {/* Stage Legend & Count Footer */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          {Object.entries(STAGE_COLORS).map(([stage, color]) => (
            <span key={stage} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs inline-block"
                style={{ backgroundColor: color }}
              />
              <span>{formatStageLabel(stage)}</span>
            </span>
          ))}
        </div>
        <span className="font-mono-tabular text-slate-500">
          {features.length} parcels displayed
        </span>
      </div>
    </div>
  );
}
