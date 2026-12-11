import { useMemo, useState } from 'react';
import { FileText, MapPin, PlusCircle, Trash2, Upload } from 'lucide-react';
import { api, formatInr, formatNumber } from '../services/api.ts';
import type { Plot, PlotDocumentMeta, Project } from '../types/portal.ts';
import {
  estimatePlotValueClient,
  getTaluksForDistrict,
  getVillageCoords,
  getVillagesForTaluk,
  LOCATION_HIERARCHY,
} from '../utils/plotWorkflow.ts';
import { LocationPickerMap } from './LocationPickerMap.tsx';

const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg']);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function AddLandPlotPanel({
  projects,
  onCreated,
}: {
  projects: Project[];
  onCreated: (plot: Plot) => void | Promise<void>;
}) {
  const initialDistrict = LOCATION_HIERARCHY[0].district;
  const initialTaluk = LOCATION_HIERARCHY[0].taluks[0].name;
  const initialVillage = LOCATION_HIERARCHY[0].taluks[0].villages[0];

  const [isOpen, setIsOpen] = useState(true);
  const [district, setDistrict] = useState(initialDistrict);
  const [taluk, setTaluk] = useState(initialTaluk);
  const [village, setVillage] = useState(initialVillage.name);
  const [projectId, setProjectId] = useState('');
  const [surveyNumber, setSurveyNumber] = useState('');
  const [areaAcres, setAreaAcres] = useState('2.5');
  const [landType, setLandType] = useState<'AGRICULTURAL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'FOREST' | 'BARREN'>(
    'AGRICULTURAL',
  );
  const [ownershipSharePct, setOwnershipSharePct] = useState('100');
  const [annualCropRevenueInr, setAnnualCropRevenueInr] = useState('180000');
  const [latitude, setLatitude] = useState(initialVillage.lat);
  const [longitude, setLongitude] = useState(initialVillage.lng);
  const [documents, setDocuments] = useState<PlotDocumentMeta[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const talukOptions = useMemo(() => getTaluksForDistrict(district), [district]);
  const villageOptions = useMemo(() => getVillagesForTaluk(district, taluk), [district, taluk]);

  const estimate = useMemo(
    () =>
      estimatePlotValueClient({
        areaAcres: Number(areaAcres) || 0,
        landType,
        ownershipSharePct: Number(ownershipSharePct) || 100,
        annualCropRevenueInr: Number(annualCropRevenueInr) || 0,
      }),
    [areaAcres, landType, ownershipSharePct, annualCropRevenueInr],
  );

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
      if (nextDocs.length >= 5) {
        setFormError('Maximum 5 supporting documents can be attached per parcel.');
        break;
      }
      const lower = f.name.toLowerCase();
      const mime = f.type || (lower.endsWith('.pdf') ? 'application/pdf' : lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'image/jpeg' : '');
      if (!ALLOWED_MIME.has(mime)) {
        setFormError(`${f.name} is not supported. Upload PDF or JPG files only.`);
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        setFormError(`${f.name} exceeds the 5 MB per-file limit.`);
        continue;
      }
      try {
        const contentBase64 = await readBase64(f);
        nextDocs.push({
          name: f.name,
          mimeType: mime,
          sizeBytes: Math.max(1, f.size),
          docType: 'RTC_PAHANI',
          category: 'RTC / Title Deed',
          uploadedAt: new Date().toISOString(),
          contentBase64,
        });
      } catch {
        setFormError(`Unable to read ${f.name}.`);
      }
    }
    setDocuments(nextDocs);
    e.target.value = '';
  }

  function handleRemoveDoc(idx: number) {
    setDocuments((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsedAcres = Number(areaAcres);
    const parsedShare = Number(ownershipSharePct);
    const parsedCrop = Number(annualCropRevenueInr || 0);

    if (!surveyNumber.trim()) {
      setFormError('Survey number is required.');
      return;
    }
    if (!Number.isFinite(parsedAcres) || parsedAcres <= 0) {
      setFormError('Area in acres must be greater than zero.');
      return;
    }
    if (!Number.isFinite(parsedShare) || parsedShare < 1 || parsedShare > 100) {
      setFormError('Ownership percentage must be between 1 and 100.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/plots', {
        district,
        taluk,
        village,
        ...(projectId ? { projectId } : {}),
        surveyNumber: surveyNumber.trim(),
        areaAcres: parsedAcres,
        landType,
        ownershipSharePct: parsedShare,
        annualCropRevenueInr: Math.max(0, parsedCrop),
        latitude,
        longitude,
        documents,
      });

      setSurveyNumber('');
      setDocuments([]);
      await onCreated(res.data.plot);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Unable to submit land plot. Please check the fields and try again.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-blue-700" />
            Add Land Plot
          </h2>
          <p className="text-xs text-slate-500">
            Register a parcel with location coordinates, ownership share, crop revenue, and supporting RTC/title documents
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white hover:bg-slate-100 text-slate-700"
        >
          {isOpen ? 'Collapse Form' : 'Expand Form'}
        </button>
      </div>

      {isOpen && (
        <form onSubmit={handleSubmit} className="p-5 space-y-5 text-xs" data-testid="add-land-plot-form">
          {formError && (
            <div role="alert" className="border border-red-200 bg-red-50 text-red-800 px-3 py-2.5 rounded-md">
              {formError}
            </div>
          )}

          {/* Cascading District > Taluk > Village + Corridor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label htmlFor="plot-district" className="block font-medium text-slate-700 mb-1">
                District
              </label>
              <select
                id="plot-district"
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
              <label htmlFor="plot-taluk" className="block font-medium text-slate-700 mb-1">
                Taluk
              </label>
              <select
                id="plot-taluk"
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
              <label htmlFor="plot-village" className="block font-medium text-slate-700 mb-1">
                Village
              </label>
              <select
                id="plot-village"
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
              <label htmlFor="plot-project" className="block font-medium text-slate-700 mb-1">
                Acquisition Corridor (Optional)
              </label>
              <select
                id="plot-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="">Auto-match by District</option>
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.code} · {proj.district}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Parcel & Valuation Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div>
              <label htmlFor="plot-survey-no" className="block font-medium text-slate-700 mb-1">
                Survey Number
              </label>
              <input
                id="plot-survey-no"
                type="text"
                required
                placeholder="e.g. 148/2A"
                value={surveyNumber}
                onChange={(e) => setSurveyNumber(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>

            <div>
              <label htmlFor="plot-area-acres" className="block font-medium text-slate-700 mb-1">
                Area (Acres)
              </label>
              <input
                id="plot-area-acres"
                type="number"
                step="0.05"
                min="0.05"
                max="500"
                required
                value={areaAcres}
                onChange={(e) => setAreaAcres(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>

            <div>
              <label htmlFor="plot-land-use" className="block font-medium text-slate-700 mb-1">
                Land Use
              </label>
              <select
                id="plot-land-use"
                value={landType}
                onChange={(e) =>
                  setLandType(
                    e.target.value as 'AGRICULTURAL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'FOREST' | 'BARREN',
                  )
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="AGRICULTURAL">Agricultural</option>
                <option value="RESIDENTIAL">Residential</option>
                <option value="COMMERCIAL">Commercial</option>
                <option value="FOREST">Forest</option>
                <option value="BARREN">Barren / Non-Crop</option>
              </select>
            </div>

            <div>
              <label htmlFor="plot-ownership-pct" className="block font-medium text-slate-700 mb-1">
                Ownership (%)
              </label>
              <input
                id="plot-ownership-pct"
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
              <label htmlFor="plot-crop-rev" className="block font-medium text-slate-700 mb-1">
                Annual Crop Revenue (INR)
              </label>
              <input
                id="plot-crop-rev"
                type="number"
                min="0"
                step="1000"
                value={annualCropRevenueInr}
                onChange={(e) => setAnnualCropRevenueInr(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          {/* Live Estimation Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div>
              <p className="text-[11px] text-slate-500">Converted Area</p>
              <p className="font-mono-tabular font-semibold text-slate-900 text-sm">
                {formatNumber(estimate.areaSqm)} sqm
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Estimated Land Value</p>
              <p className="font-mono-tabular font-semibold text-slate-900 text-sm">
                {formatInr(estimate.marketValueInr)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Expected Compensation ({ownershipSharePct || 100}% share)</p>
              <p className="font-mono-tabular font-semibold text-emerald-700 text-sm">
                {formatInr(estimate.ownerCompensationInr)}
              </p>
            </div>
          </div>

          {/* Document Upload + Interactive Location Picker */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div>
                <label htmlFor="plot-documents" className="block font-medium text-slate-700 mb-1">
                  Upload Land Documents (RTC / Pahani / Title Deed / EC)
                </label>
                <label
                  htmlFor="plot-documents"
                  className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-lg p-5 bg-slate-50 hover:bg-slate-100/70 cursor-pointer text-center"
                >
                  <Upload className="w-5 h-5 text-blue-700 mb-1.5" />
                  <span className="font-medium text-slate-800">Click to attach PDF or JPG files</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">Up to 5 files (max 5 MB each)</span>
                  <input
                    id="plot-documents"
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg"
                    onChange={(e) => void handleFilesSelected(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              {documents.length > 0 && (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md bg-white">
                  {documents.map((doc, idx) => (
                    <li key={`${doc.name}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate font-medium text-slate-800">{doc.name}</span>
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

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="plot-lat" className="block font-medium text-slate-700 mb-1">
                    Latitude
                  </label>
                  <input
                    id="plot-lat"
                    type="number"
                    step="0.000001"
                    required
                    value={latitude}
                    onChange={(e) => setLatitude(Number(e.target.value))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="plot-lng" className="block font-medium text-slate-700 mb-1">
                    Longitude
                  </label>
                  <input
                    id="plot-lng"
                    type="number"
                    step="0.000001"
                    required
                    value={longitude}
                    onChange={(e) => setLongitude(Number(e.target.value))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block font-medium text-slate-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-700" />
                Pick Parcel Location on Map
              </span>
              <LocationPickerMap
                latitude={latitude}
                longitude={longitude}
                areaAcres={Number(areaAcres) || 1}
                onPick={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-blue-700 text-white font-medium rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Submitting Plot...' : 'Submit Land Plot'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
