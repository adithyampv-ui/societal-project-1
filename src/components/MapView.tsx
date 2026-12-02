import { useCallback, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { GeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import { Maximize2, Search } from 'lucide-react';
import { api, formatInr, formatNumber, formatStageLabel } from '../services/api.ts';
import type { GeoFeatureCollection, Project } from '../types/portal.ts';

const STAGE_COLORS: Record<string, string> = {
  IDENTIFIED: '#64748B',
  SECTION_4_NOTICE: '#D97706',
  SECTION_11_PRELIM: '#EA580C',
  SURVEY_COMPLETED: '#2563EB',
  AWARD_DECLARED: '#7C3AED',
  COMPENSATION_PAID: '#15803D',
  POSSESSION_TAKEN: '#065F46',
};

function ClusterAndFitController({
  features,
  alignments,
  fitTrigger,
  selectedPlotCode,
}: {
  features: GeoFeatureCollection['features'];
  alignments: GeoFeatureCollection['alignments'];
  fitTrigger: number;
  selectedPlotCode: string | null;
}) {
  const map = useMap();

  // Fit bounds when features load or user clicks Fit-to-Bounds
  useEffect(() => {
    const coords: [number, number][] = [];
    for (const f of features) {
      coords.push([f.properties.latitude, f.properties.longitude]);
    }
    for (const a of alignments) {
      for (const c of a.geometry.coordinates) {
        coords.push([c[1], c[0]]);
      }
    }
    if (coords.length > 0) {
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [map, features, alignments, fitTrigger]);

  // Fly to searched plot
  useEffect(() => {
    if (!selectedPlotCode) return;
    const match = features.find((f) => f.properties.plotCode.toLowerCase() === selectedPlotCode.toLowerCase());
    if (match) {
      map.setView([match.properties.latitude, match.properties.longitude], 15, { animate: true });
    }
  }, [map, features, selectedPlotCode]);

  // MarkerCluster layer for plot centroids
  useEffect(() => {
    const clusterGroup = new MarkerClusterGroup();

    for (const f of features) {
      const p = f.properties;
      const color = STAGE_COLORS[p.acquisitionStage] || '#1D4ED8';
      const marker = L.marker([p.latitude, p.longitude], {
        icon: L.divIcon({
          className: '',
          html: `<div style="width:14px;height:14px;border-radius:9999px;background:${color};border:2px solid #ffffff;box-shadow:0 1px 3px rgba(0,0,0,0.4);"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        }),
      });

      const popupHtml = `
        <div style="min-width:210px;font-family:DM Sans,sans-serif;font-size:12px;line-height:1.45">
          <div style="font-weight:700;font-size:13px;color:#0F172A;margin-bottom:4px">${p.plotCode} · ${p.village}</div>
          <div><strong>Project:</strong> ${p.projectCode}</div>
          <div><strong>Area:</strong> ${formatNumber(p.areaSqm)} sqm</div>
          <div><strong>Stage:</strong> ${formatStageLabel(p.acquisitionStage)}</div>
          <div><strong>Survey:</strong> ${p.surveyStatus}</div>
          <div><strong>Compensation:</strong> ${p.compensationStatus} (${formatInr(p.compensationAmountInr)})</div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      clusterGroup.addLayer(marker as unknown as Parameters<typeof clusterGroup.addLayer>[0]);
    }

    map.addLayer(clusterGroup as unknown as L.Layer);
    return () => {
      map.removeLayer(clusterGroup as unknown as L.Layer);
    };
  }, [map, features]);

  return null;
}

export function MapView({
  projects = [],
  heightClass = 'h-[480px]',
  refreshTick = 0,
}: {
  projects?: Project[];
  heightClass?: string;
  refreshTick?: number;
}) {
  const [geo, setGeo] = useState<GeoFeatureCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [projectId, setProjectId] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [surveyFilter, setSurveyFilter] = useState('');
  const [showAlignments, setShowAlignments] = useState(true);
  const [showPolygons, setShowPolygons] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlotCode, setSelectedPlotCode] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  const fetchGeo = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (projectId) params.set('projectId', projectId);
      if (stageFilter) params.set('status', stageFilter);
      if (surveyFilter) params.set('surveyStatus', surveyFilter);
      const res = await api.get(`/geo/plots?${params.toString()}`);
      setGeo(res.data);
    } catch {
      setError('Unable to load geospatial plot layers.');
    } finally {
      setLoading(false);
    }
  }, [projectId, stageFilter, surveyFilter]);

  useEffect(() => {
    void fetchGeo();
  }, [fetchGeo, refreshTick]);

  const features = useMemo(() => geo?.features ?? [], [geo]);
  const alignments = useMemo(() => geo?.alignments ?? [], [geo]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSelectedPlotCode(null);
      return;
    }
    const found = features.find((f) => f.properties.plotCode.toLowerCase().includes(q.toLowerCase()));
    if (found) {
      setSelectedPlotCode(found.properties.plotCode);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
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

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-2">
            <input
              type="checkbox"
              checked={showAlignments}
              onChange={(e) => setShowAlignments(e.target.checked)}
            />
            Alignments
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-2">
            <input
              type="checkbox"
              checked={showPolygons}
              onChange={(e) => setShowPolygons(e.target.checked)}
            />
            Parcel Polygons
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

      {error && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border-b border-red-200">{error}</div>
      )}

      <div className={`relative w-full ${heightClass}`}>
        {loading && (
          <div className="absolute inset-0 z-10 bg-slate-100/80 flex items-center justify-center text-xs font-medium text-slate-600">
            Loading cadastral GIS layers...
          </div>
        )}
        <MapContainer center={[13.0, 77.33]} zoom={10} className="h-full w-full" scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {showAlignments &&
            alignments.map((al) => (
              <GeoJSON
                key={`align-${al.id}-${refreshTick}`}
                data={al as unknown as GeoJSON.GeoJsonObject}
                style={{ color: '#0F172A', weight: 4, dashArray: '8 6' }}
              />
            ))}

          {showPolygons &&
            features.map((feat) => {
              const p = feat.properties;
              const fillColor = STAGE_COLORS[p.acquisitionStage] || '#1D4ED8';
              return (
                <GeoJSON
                  key={`poly-${feat.id}-${p.acquisitionStage}-${refreshTick}`}
                  data={feat as unknown as GeoJSON.GeoJsonObject}
                  style={{
                    color: selectedPlotCode === p.plotCode ? '#0F172A' : fillColor,
                    weight: selectedPlotCode === p.plotCode ? 3 : 2,
                    fillColor,
                    fillOpacity: 0.35,
                  }}
                  onEachFeature={(_feature, layer) => {
                    layer.bindPopup(
                      `<strong>${p.plotCode}</strong> (${p.village})<br/>Area: ${formatNumber(p.areaSqm)} sqm<br/>Stage: ${formatStageLabel(p.acquisitionStage)}<br/>Survey: ${p.surveyStatus}<br/>Compensation: ${p.compensationStatus}`,
                    );
                  }}
                />
              );
            })}

          <ClusterAndFitController
            features={features}
            alignments={alignments}
            fitTrigger={fitTrigger}
            selectedPlotCode={selectedPlotCode}
          />
        </MapContainer>
      </div>

      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          {Object.entries(STAGE_COLORS).map(([stage, color]) => (
            <span key={stage} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: color }} />
              <span>{formatStageLabel(stage)}</span>
            </span>
          ))}
        </div>
        <span className="font-mono-tabular text-slate-500">{features.length} parcels displayed</span>
      </div>
    </div>
  );
}
