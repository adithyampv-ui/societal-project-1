import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Landmark,
  MapPin,
  Save,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppShell } from '../components/AppShell.tsx';
import { LocationPickerMap, type GeoPolygon } from '../components/LocationPickerMap.tsx';
import { api, formatInr, formatNumber } from '../services/api.ts';
import type { AreaUnit, Plot, PlotDocCategory, PlotDocumentMeta, Project } from '../types/portal.ts';
import {
  convertAreaClient,
  estimatePlotValueClient,
  getTaluksForDistrict,
  getVillageCoords,
  getVillagesForTaluk,
  IRRIGATION_SOURCES,
  LOCATION_HIERARCHY,
  SOIL_TYPES,
} from '../utils/plotWorkflow.ts';

const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg']);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const DOC_CATEGORY_LABELS: Array<{ value: PlotDocCategory; label: string }> = [
  { value: 'RTC_PAHANI', label: 'RTC / Pahani' },
  { value: 'SALE_DEED', label: 'Sale Deed' },
  { value: 'TAX_RECEIPT', label: 'Tax Receipt' },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function AddLandPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const editPlotId = searchParams.get('edit');
  const preloadedPlot = (location.state as { editPlot?: Plot } | null)?.editPlot ?? null;

  const initialDistrict = LOCATION_HIERARCHY[0].district;
  const initialTaluk = LOCATION_HIERARCHY[0].taluks[0].name;
  const initialVillage = LOCATION_HIERARCHY[0].taluks[0].villages[0];

  const [projects, setProjects] = useState<Project[]>([]);
  const [editingPlotId, setEditingPlotId] = useState<string | null>(preloadedPlot?.id ?? editPlotId ?? null);

  // Location
  const [district, setDistrict] = useState(preloadedPlot?.district || initialDistrict);
  const [taluk, setTaluk] = useState(preloadedPlot?.taluk || initialTaluk);
  const [village, setVillage] = useState(preloadedPlot?.village || initialVillage.name);
  const [projectId, setProjectId] = useState(preloadedPlot?.projectId || '');
  const [surveyNumber, setSurveyNumber] = useState(preloadedPlot?.surveyNumber || '');
  const [subDivision, setSubDivision] = useState(preloadedPlot?.subDivision || '');

  // Plot Details
  const [areaUnit, setAreaUnit] = useState<AreaUnit>(preloadedPlot?.areaInputUnit || 'ACRES');
  const [areaValue, setAreaValue] = useState(() => {
    if (!preloadedPlot) return '2.5';
    if (preloadedPlot.areaInputUnit === 'GUNTAS' && preloadedPlot.areaGuntas) return String(preloadedPlot.areaGuntas);
    if (preloadedPlot.areaInputUnit === 'SQFT' && preloadedPlot.areaSqm) {
      return String(Math.round(preloadedPlot.areaSqm / 0.09290304));
    }
    return String(preloadedPlot.areaAcres || 2.5);
  });
  const [landType, setLandType] = useState<'AGRICULTURAL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'FOREST' | 'BARREN'>(
    (preloadedPlot?.landType as 'AGRICULTURAL') || 'AGRICULTURAL',
  );
  const [soilType, setSoilType] = useState(preloadedPlot?.soilType || SOIL_TYPES[0]);
  const [irrigationSource, setIrrigationSource] = useState(preloadedPlot?.irrigationSource || IRRIGATION_SOURCES[0]);
  const [currentCrop, setCurrentCrop] = useState(preloadedPlot?.currentCrop || 'Ragi / Sugarcane');
  const [ownershipSharePct, setOwnershipSharePct] = useState(
    String(preloadedPlot?.owners?.[0]?.ownershipSharePct ?? 100),
  );

  // Financial
  const [estimatedMarketValueInr, setEstimatedMarketValueInr] = useState(
    preloadedPlot?.marketValueInr ? String(preloadedPlot.marketValueInr) : '',
  );
  const [annualCropRevenueInr, setAnnualCropRevenueInr] = useState(
    String(preloadedPlot?.annualCropRevenueInr ?? 180000),
  );
  const [hasLoan, setHasLoan] = useState(Boolean(preloadedPlot?.hasLoan));
  const [loanBank, setLoanBank] = useState(preloadedPlot?.loanBank || '');
  const [loanAmountInr, setLoanAmountInr] = useState(preloadedPlot?.loanAmountInr ? String(preloadedPlot.loanAmountInr) : '');
  const [encumbranceNotes, setEncumbranceNotes] = useState(preloadedPlot?.encumbranceNotes || '');

  // Map & Documents
  const [latitude, setLatitude] = useState(preloadedPlot?.latitude ?? initialVillage.lat);
  const [longitude, setLongitude] = useState(preloadedPlot?.longitude ?? initialVillage.lng);
  const [geometryGeoJson, setGeometryGeoJson] = useState<GeoPolygon | null>(preloadedPlot?.geometryGeoJson ?? null);
  const [docCategory, setDocCategory] = useState<PlotDocCategory>('RTC_PAHANI');
  const [documents, setDocuments] = useState<PlotDocumentMeta[]>([]);

  // Feedback
  const [duplicateMatches, setDuplicateMatches] = useState<
    Array<{ id: string; plotCode: string; surveyNumber: string; village: string; statusLabel: string | null }>
  >([]);
  const [submittingMode, setSubmittingMode] = useState<'DRAFT' | 'SUBMIT' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdPlot, setCreatedPlot] = useState<Plot | null>(null);

  const talukOptions = useMemo(() => getTaluksForDistrict(district), [district]);
  const villageOptions = useMemo(() => getVillagesForTaluk(district, taluk), [district, taluk]);

  const convertedArea = useMemo(
    () => convertAreaClient(Number(areaValue) || 0, areaUnit),
    [areaValue, areaUnit],
  );

  const estimate = useMemo(
    () =>
      estimatePlotValueClient({
        areaAcres: convertedArea.areaAcres,
        landType,
        ownershipSharePct: Number(ownershipSharePct) || 100,
        annualCropRevenueInr: Number(annualCropRevenueInr) || 0,
        estimatedMarketValueInr: estimatedMarketValueInr ? Number(estimatedMarketValueInr) : undefined,
      }),
    [convertedArea.areaAcres, landType, ownershipSharePct, annualCropRevenueInr, estimatedMarketValueInr],
  );

  useEffect(() => {
    void api.get('/projects').then((res) => setProjects(res.data.projects || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!editPlotId || preloadedPlot) return;
    void api
      .get(`/plots/${editPlotId}`)
      .then((res) => {
        const p = res.data.plot as Plot;
        if (!p) return;
        setEditingPlotId(p.id);
        if (p.district) setDistrict(p.district);
        setTaluk(p.taluk);
        setVillage(p.village);
        setProjectId(p.projectId);
        setSurveyNumber(p.surveyNumber);
        setSubDivision(p.subDivision || '');
        setAreaUnit(p.areaInputUnit || 'ACRES');
        setAreaValue(String(p.areaAcres || 1));
        setLandType(p.landType as 'AGRICULTURAL');
        if (p.soilType) setSoilType(p.soilType);
        if (p.irrigationSource) setIrrigationSource(p.irrigationSource);
        if (p.currentCrop) setCurrentCrop(p.currentCrop);
        setOwnershipSharePct(String(p.owners?.[0]?.ownershipSharePct ?? 100));
        if (p.marketValueInr) setEstimatedMarketValueInr(String(p.marketValueInr));
        setAnnualCropRevenueInr(String(p.annualCropRevenueInr ?? 0));
        setHasLoan(Boolean(p.hasLoan));
        setLoanBank(p.loanBank || '');
        setLoanAmountInr(p.loanAmountInr ? String(p.loanAmountInr) : '');
        setEncumbranceNotes(p.encumbranceNotes || '');
        setLatitude(p.latitude);
        setLongitude(p.longitude);
        setGeometryGeoJson(p.geometryGeoJson);
      })
      .catch(() => {
        setFormError('Unable to load parcel for editing.');
      });
  }, [editPlotId, preloadedPlot]);

  // Live duplicate survey number warning
  useEffect(() => {
    const trimmedSurvey = surveyNumber.trim();
    if (!village || !trimmedSurvey) {
      setDuplicateMatches([]);
      return;
    }
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ village, surveyNumber: trimmedSurvey });
      if (subDivision.trim()) params.set('subDivision', subDivision.trim());
      if (editingPlotId) params.set('excludePlotId', editingPlotId);
      void api
        .get(`/plots/check-duplicate?${params.toString()}`)
        .then((res) => {
          setDuplicateMatches(res.data?.matches ?? []);
        })
        .catch(() => {});
    }, 350);

    return () => clearTimeout(timer);
  }, [village, surveyNumber, subDivision, editingPlotId]);

  function handleDistrictChange(nextDistrict: string) {
    setDistrict(nextDistrict);
    const nextTaluks = getTaluksForDistrict(nextDistrict);
    const nextTaluk = nextTaluks[0]?.name ?? '';
    const nextVillage = nextTaluks[0]?.villages[0]?.name ?? '';
    setTaluk(nextTaluk);
    setVillage(nextVillage);
    const coords = getVillageCoords(nextDistrict, nextTaluk, nextVillage);
    setLatitude(coords.lat);
    setLongitude(coords.lng);
  }

  function handleTalukChange(nextTaluk: string) {
    setTaluk(nextTaluk);
    const nextVillages = getVillagesForTaluk(district, nextTaluk);
    const nextVillage = nextVillages[0]?.name ?? '';
    setVillage(nextVillage);
    const coords = getVillageCoords(district, nextTaluk, nextVillage);
    setLatitude(coords.lat);
    setLongitude(coords.lng);
  }

  function handleVillageChange(nextVillage: string) {
    setVillage(nextVillage);
    const coords = getVillageCoords(district, taluk, nextVillage);
    setLatitude(coords.lat);
    setLongitude(coords.lng);
  }

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setFormError(null);
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const nextDocs: PlotDocumentMeta[] = [...documents];
    for (const f of files) {
      if (nextDocs.length >= 6) {
        setFormError('Maximum 6 supporting documents can be attached per parcel.');
        break;
      }
      const lower = f.name.toLowerCase();
      const mime = f.type || (lower.endsWith('.pdf') ? 'application/pdf' : lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'image/jpeg' : '');
      if (!ALLOWED_MIME.has(mime)) {
        setFormError(`"${f.name}" is not allowed. Upload PDF or JPG files only.`);
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        setFormError(`"${f.name}" exceeds the 5 MB per-file limit.`);
        continue;
      }
      try {
        const contentBase64 = await readFileAsBase64(f);
        nextDocs.push({
          name: f.name,
          mimeType: mime,
          sizeBytes: Math.max(1, f.size),
          docType: docCategory,
          category: DOC_CATEGORY_LABELS.find((d) => d.value === docCategory)?.label ?? docCategory,
          uploadedAt: new Date().toISOString(),
          contentBase64,
        });
      } catch {
        setFormError(`Could not process "${f.name}".`);
      }
    }
    setDocuments(nextDocs);
    e.target.value = '';
  }

  function handleRemoveDoc(idx: number) {
    setDocuments((prev) => prev.filter((_, i) => i !== idx));
  }

  async function submitParcel(mode: 'DRAFT' | 'SUBMIT') {
    setFormError(null);
    setCreatedPlot(null);

    const parsedArea = Number(areaValue);
    const parsedShare = Number(ownershipSharePct);
    const parsedCrop = Number(annualCropRevenueInr || 0);
    const parsedMarket = estimatedMarketValueInr ? Number(estimatedMarketValueInr) : undefined;
    const parsedLoanAmt = hasLoan && loanAmountInr ? Number(loanAmountInr) : 0;

    if (!district || !taluk || !village) {
      setFormError('Please select District, Taluk, and Village.');
      return;
    }
    if (!surveyNumber.trim()) {
      setFormError('Survey number is required.');
      return;
    }
    if (!Number.isFinite(parsedArea) || parsedArea <= 0) {
      setFormError('Land area must be greater than zero.');
      return;
    }
    if (!Number.isFinite(parsedShare) || parsedShare < 1 || parsedShare > 100) {
      setFormError('Ownership share percentage must be between 1 and 100.');
      return;
    }

    const payload = {
      mode,
      district,
      taluk,
      village,
      ...(projectId ? { projectId } : {}),
      surveyNumber: surveyNumber.trim(),
      subDivision: subDivision.trim(),
      areaValue: parsedArea,
      areaUnit,
      landType,
      soilType,
      irrigationSource,
      currentCrop: currentCrop.trim(),
      ownershipSharePct: parsedShare,
      ...(parsedMarket && parsedMarket > 0 ? { estimatedMarketValueInr: parsedMarket } : {}),
      annualCropRevenueInr: Math.max(0, parsedCrop),
      hasLoan,
      loanBank: hasLoan ? loanBank.trim() : '',
      loanAmountInr: parsedLoanAmt,
      encumbranceNotes: hasLoan ? encumbranceNotes.trim() : '',
      latitude,
      longitude,
      ...(geometryGeoJson ? { geometryGeoJson } : {}),
      documents,
    };

    setSubmittingMode(mode);
    try {
      const res = editingPlotId
        ? await api.patch(`/plots/${editingPlotId}`, payload)
        : await api.post('/plots', payload);
      const saved = res.data.plot as Plot;
      setCreatedPlot(saved);
      if (!editingPlotId && mode === 'SUBMIT') {
        setSurveyNumber('');
        setSubDivision('');
        setDocuments([]);
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Unable to save land parcel. Please verify your entries.';
      setFormError(msg);
    } finally {
      setSubmittingMode(null);
    }
  }

  return (
    <AppShell title={editingPlotId ? 'Edit Land Details' : 'Add Land Details'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {editingPlotId ? 'Update Land Parcel Submission' : 'Register New Land Parcel'}
          </h2>
          <p className="text-xs text-slate-500">
            Provide location, area measurements, valuation, encumbrance info, map boundary, and RTC/deed scans.
          </p>
        </div>
        <Link
          to="/landowner/my-lands"
          className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md hover:bg-slate-50 text-slate-700"
        >
          &larr; Back to My Lands
        </Link>
      </div>

      {createdPlot && (
        <div
          role="status"
          data-testid="add-land-success"
          className="border border-emerald-200 bg-emerald-50 text-emerald-900 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-sm">
                {createdPlot.isDraft ? 'Draft Saved Successfully' : 'Land Parcel Submitted Successfully'} — Plot ID{' '}
                <span className="font-mono-tabular underline">{createdPlot.plotCode}</span>
              </p>
              <p className="text-emerald-800">
                Survey No. {createdPlot.surveyNumber}
                {createdPlot.subDivision ? `/${createdPlot.subDivision}` : ''} · {createdPlot.village},{' '}
                {createdPlot.district} · Status: <strong>{createdPlot.statusLabel}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/landowner/my-lands')}
              className="px-3.5 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
            >
              View in My Lands
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div role="alert" className="border border-red-200 bg-red-50 text-red-800 text-xs px-4 py-3 rounded-lg">
          {formError}
        </div>
      )}

      {duplicateMatches.length > 0 && (
        <div
          role="status"
          data-testid="duplicate-survey-warning"
          className="border border-amber-300 bg-amber-50 text-amber-900 text-xs px-4 py-3 rounded-lg flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Possible Duplicate Survey Number Detected</p>
            <p className="mt-0.5">
              Existing parcel in {village}: {duplicateMatches.map((m) => `${m.plotCode} (Survey ${m.surveyNumber}, ${m.statusLabel})`).join(', ')}. Please confirm sub-division number if this is a split parcel.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitParcel('SUBMIT');
        }}
        className="space-y-6 text-xs"
        data-testid="add-land-details-form"
      >
        {/* 1. Location Section */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <MapPin className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">1. Location & Survey Identifiers</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="al-district" className="block font-medium text-slate-700 mb-1">
                District *
              </label>
              <select
                id="al-district"
                value={district}
                onChange={(e) => handleDistrictChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {LOCATION_HIERARCHY.map((d) => (
                  <option key={d.district} value={d.district}>
                    {d.district}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="al-taluk" className="block font-medium text-slate-700 mb-1">
                Taluk *
              </label>
              <select
                id="al-taluk"
                value={taluk}
                onChange={(e) => handleTalukChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {talukOptions.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="al-village" className="block font-medium text-slate-700 mb-1">
                Village *
              </label>
              <select
                id="al-village"
                value={village}
                onChange={(e) => handleVillageChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {villageOptions.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="al-survey" className="block font-medium text-slate-700 mb-1">
                Survey Number *
              </label>
              <input
                id="al-survey"
                type="text"
                required
                placeholder="e.g. 124/2"
                value={surveyNumber}
                onChange={(e) => setSurveyNumber(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="al-subdiv" className="block font-medium text-slate-700 mb-1">
                Sub-Division Number (Hissa)
              </label>
              <input
                id="al-subdiv"
                type="text"
                placeholder="e.g. B1"
                value={subDivision}
                onChange={(e) => setSubDivision(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="al-corridor" className="block font-medium text-slate-700 mb-1">
                Acquisition Corridor (Optional)
              </label>
              <select
                id="al-corridor"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="">Auto-match by District</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* 2. Plot Details */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <Landmark className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">2. Plot Measurements & Agronomy</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="al-area-val" className="block font-medium text-slate-700 mb-1">
                  Total Area *
                </label>
                <input
                  id="al-area-val"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={areaValue}
                  onChange={(e) => setAreaValue(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="al-area-unit" className="block font-medium text-slate-700 mb-1">
                  Area Unit
                </label>
                <select
                  id="al-area-unit"
                  value={areaUnit}
                  onChange={(e) => setAreaUnit(e.target.value as AreaUnit)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="ACRES">Acres</option>
                  <option value="GUNTAS">Guntas</option>
                  <option value="SQFT">Sq Ft</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="al-land-use" className="block font-medium text-slate-700 mb-1">
                Land Use *
              </label>
              <select
                id="al-land-use"
                value={landType}
                onChange={(e) =>
                  setLandType(e.target.value as 'AGRICULTURAL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'FOREST' | 'BARREN')
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="AGRICULTURAL">Agricultural</option>
                <option value="RESIDENTIAL">Residential</option>
                <option value="COMMERCIAL">Commercial</option>
                <option value="FOREST">Forest</option>
                <option value="BARREN">Barren / Non-Crop</option>
              </select>
            </div>

            <div>
              <label htmlFor="al-share" className="block font-medium text-slate-700 mb-1">
                Ownership Share (%) *
              </label>
              <input
                id="al-share"
                type="number"
                min="1"
                max="100"
                required
                value={ownershipSharePct}
                onChange={(e) => setOwnershipSharePct(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>

            <div>
              <label htmlFor="al-soil" className="block font-medium text-slate-700 mb-1">
                Soil Type
              </label>
              <select
                id="al-soil"
                value={soilType}
                onChange={(e) => setSoilType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {SOIL_TYPES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="al-irrigation" className="block font-medium text-slate-700 mb-1">
                Irrigation Source
              </label>
              <select
                id="al-irrigation"
                value={irrigationSource}
                onChange={(e) => setIrrigationSource(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {IRRIGATION_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="al-crop" className="block font-medium text-slate-700 mb-1">
                Current Crop / Surface Use
              </label>
              <input
                id="al-crop"
                type="text"
                placeholder="e.g. Ragi, Coconut, Mulberry"
                value={currentCrop}
                onChange={(e) => setCurrentCrop(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-2.5 flex flex-wrap gap-6 text-slate-700">
            <span>
              Converted: <strong className="font-mono-tabular">{convertedArea.areaAcres} acres</strong> ·{' '}
              <strong className="font-mono-tabular">{convertedArea.areaGuntas} guntas</strong> ·{' '}
              <strong className="font-mono-tabular">{formatNumber(convertedArea.areaSqm)} sqm</strong>
            </span>
          </div>
        </section>

        {/* 3. Financial & Encumbrance */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-900">3. Valuation, Income & Encumbrances</h3>
            <span className="font-mono-tabular text-emerald-700 font-semibold">
              Est. Compensation Share: {formatInr(estimate.ownerCompensationInr)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="al-market-val" className="block font-medium text-slate-700 mb-1">
                Estimated Market Value (INR) (Leave blank for automatic guidance calculation)
              </label>
              <input
                id="al-market-val"
                type="number"
                min="0"
                step="10000"
                placeholder={String(estimate.marketValueInr)}
                value={estimatedMarketValueInr}
                onChange={(e) => setEstimatedMarketValueInr(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="al-crop-rev" className="block font-medium text-slate-700 mb-1">
                Annual Income / Revenue from Land (INR)
              </label>
              <input
                id="al-crop-rev"
                type="number"
                min="0"
                step="1000"
                value={annualCropRevenueInr}
                onChange={(e) => setAnnualCropRevenueInr(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={hasLoan}
                onChange={(e) => setHasLoan(e.target.checked)}
              />
              Any active agricultural loan, mortgage, or encumbrance on this parcel
            </label>

            {hasLoan && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div>
                  <label htmlFor="al-loan-bank" className="block font-medium text-slate-700 mb-1">
                    Bank / Lender Name
                  </label>
                  <input
                    id="al-loan-bank"
                    type="text"
                    placeholder="e.g. State Bank of India"
                    value={loanBank}
                    onChange={(e) => setLoanBank(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="al-loan-amt" className="block font-medium text-slate-700 mb-1">
                    Outstanding Amount (INR)
                  </label>
                  <input
                    id="al-loan-amt"
                    type="number"
                    min="0"
                    value={loanAmountInr}
                    onChange={(e) => setLoanAmountInr(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="al-loan-notes" className="block font-medium text-slate-700 mb-1">
                    Encumbrance Notes
                  </label>
                  <input
                    id="al-loan-notes"
                    type="text"
                    placeholder="Charge / hypothecation reference"
                    value={encumbranceNotes}
                    onChange={(e) => setEncumbranceNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. Map Boundary & Documents */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">4. Map Location & Boundary</h3>
            <LocationPickerMap
              latitude={latitude}
              longitude={longitude}
              areaAcres={convertedArea.areaAcres}
              initialGeometry={geometryGeoJson}
              onPick={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
              }}
              onGeometryChange={(poly) => setGeometryGeoJson(poly)}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="al-lat" className="block font-medium text-slate-700 mb-1">
                  Latitude
                </label>
                <input
                  id="al-lat"
                  type="number"
                  step="0.000001"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="al-lng" className="block font-medium text-slate-700 mb-1">
                  Longitude
                </label>
                <input
                  id="al-lng"
                  type="number"
                  step="0.000001"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">5. Supporting Land Documents (PDF / JPG, max 5 MB)</h3>
            <div>
              <label htmlFor="al-doc-cat" className="block font-medium text-slate-700 mb-1">
                Document Category
              </label>
              <select
                id="al-doc-cat"
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as PlotDocCategory)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {DOC_CATEGORY_LABELS.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <label
              htmlFor="al-doc-input"
              className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-lg p-5 bg-slate-50 hover:bg-slate-100/70 cursor-pointer text-center"
            >
              <Upload className="w-5 h-5 text-blue-700 mb-1.5" />
              <span className="font-medium text-slate-800">Click to attach RTC/Pahani, Sale Deed, or Tax Receipt</span>
              <span className="text-[11px] text-slate-500 mt-0.5">PDF or JPG only · max 5 MB per file</span>
              <input
                id="al-doc-input"
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg"
                onChange={(e) => void handleFilesSelected(e)}
                className="sr-only"
              />
            </label>

            {documents.length > 0 && (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                {documents.map((doc, idx) => (
                  <li key={`${doc.name}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="truncate font-medium text-slate-800">{doc.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded shrink-0">
                        {doc.category || doc.docType}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono-tabular shrink-0">
                        {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveDoc(idx)}
                      aria-label={`Remove ${doc.name}`}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Submit / Save Draft Controls */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-slate-500">
            Note: Submitted parcels become locked for editing once surveyed or notified. You can raise a grievance for updates thereafter.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={submittingMode !== null}
              onClick={() => void submitParcel('DRAFT')}
              data-testid="save-draft-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 bg-white text-slate-800 font-medium rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {submittingMode === 'DRAFT' ? 'Saving Draft...' : 'Save as Draft'}
            </button>
            <button
              type="submit"
              disabled={submittingMode !== null}
              data-testid="submit-land-btn"
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-700 text-white font-medium rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submittingMode === 'SUBMIT' ? 'Submitting...' : editingPlotId ? 'Update & Submit' : 'Submit Land Parcel'}
            </button>
          </div>
        </div>
      </form>
    </AppShell>
  );
}
