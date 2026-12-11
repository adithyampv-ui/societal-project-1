export type AreaUnit = 'ACRES' | 'GUNTAS' | 'SQFT';

export interface PlotValuationInput {
  areaAcres?: number;
  areaValue?: number;
  areaUnit?: AreaUnit;
  landType: string;
  ownershipSharePct: number;
  annualCropRevenueInr?: number;
  estimatedMarketValueInr?: number;
}

export interface PlotValuationResult {
  areaAcres: number;
  areaSqm: number;
  areaGuntas: number;
  marketValueInr: number;
  compensationAmountInr: number;
  ownerCompensationInr: number;
}

const RATE_PER_ACRE_INR: Record<string, number> = {
  AGRICULTURAL: 2_400_000,
  RESIDENTIAL: 5_200_000,
  COMMERCIAL: 8_600_000,
  FOREST: 1_900_000,
  BARREN: 1_200_000,
};

export function convertAreaToStandard(value: number, unit: AreaUnit = 'ACRES') {
  const safeVal = Math.max(0.0001, Number(value) || 0.01);
  if (unit === 'GUNTAS') {
    const acres = safeVal / 40;
    const sqm = Math.round(acres * 4046.8564224);
    const guntas = Math.max(1, Math.round(safeVal));
    return { areaAcres: Number(acres.toFixed(4)), areaSqm: Math.max(1, sqm), areaGuntas: guntas };
  }
  if (unit === 'SQFT') {
    const sqm = Math.round(safeVal * 0.09290304);
    const acres = sqm / 4046.8564224;
    const guntas = Math.max(1, Math.round(acres * 40));
    return { areaAcres: Number(Math.max(0.01, acres).toFixed(4)), areaSqm: Math.max(1, sqm), areaGuntas: guntas };
  }
  const sqm = Math.round(safeVal * 4046.8564224);
  const guntas = Math.max(1, Math.round(safeVal * 40));
  return { areaAcres: Number(safeVal.toFixed(4)), areaSqm: Math.max(1, sqm), areaGuntas: guntas };
}

export function computePlotValuation({
  areaAcres,
  areaValue,
  areaUnit = 'ACRES',
  landType,
  ownershipSharePct,
  annualCropRevenueInr = 0,
  estimatedMarketValueInr,
}: PlotValuationInput): PlotValuationResult {
  const std =
    areaValue !== undefined && areaValue > 0
      ? convertAreaToStandard(areaValue, areaUnit)
      : convertAreaToStandard(areaAcres ?? 0.01, 'ACRES');

  const safeShare = Math.min(100, Math.max(1, Number(ownershipSharePct) || 100));
  const safeCrop = Math.max(0, Number(annualCropRevenueInr) || 0);

  const ratePerAcre = RATE_PER_ACRE_INR[landType] ?? RATE_PER_ACRE_INR.AGRICULTURAL;
  const baseMarketValue = Math.round(std.areaAcres * ratePerAcre);
  const cropCapitalizedBonus = Math.round(safeCrop * 2.5);
  const marketValueInr =
    estimatedMarketValueInr && estimatedMarketValueInr > 0
      ? Math.round(estimatedMarketValueInr)
      : baseMarketValue + cropCapitalizedBonus;

  // RFCTLARR solatium + multiplier composite factor (1.85x)
  const compensationAmountInr = Math.round(marketValueInr * 1.85);
  const ownerCompensationInr = Math.round(compensationAmountInr * (safeShare / 100));

  return {
    areaAcres: Number(std.areaAcres.toFixed(2)),
    areaSqm: std.areaSqm,
    areaGuntas: std.areaGuntas,
    marketValueInr,
    compensationAmountInr,
    ownerCompensationInr,
  };
}

export function buildPolygonFromPoint(latitude: number, longitude: number, areaSqm = 4047) {
  const safeLat = Math.max(-85, Math.min(85, latitude));
  const safeLng = Math.max(-179, Math.min(179, longitude));

  // Scale half-side visually based on sqrt(areaSqm), clamped to clear parcel footprint
  const metersHalfSide = Math.max(25, Math.min(250, Math.sqrt(Math.max(400, areaSqm)) * 0.5));
  const dLat = metersHalfSide / 111_320;
  const cosLat = Math.max(0.2, Math.cos((safeLat * Math.PI) / 180));
  const dLng = metersHalfSide / (111_320 * cosLat);

  const minLng = Number((safeLng - dLng).toFixed(6));
  const maxLng = Number((safeLng + dLng).toFixed(6));
  const minLat = Number((safeLat - dLat).toFixed(6));
  const maxLat = Number((safeLat + dLat).toFixed(6));

  return {
    type: 'Polygon' as const,
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
}

export interface CompensationCalculationInput {
  marketValueInr: number;
  multiplier: number;
  solatiumPct?: number;
  solatiumInr?: number;
  ownershipSharePct?: number;
}

export interface CompensationCalculationResult {
  marketValueInr: number;
  multiplier: number;
  solatiumPct: number;
  baseAmountInr: number;
  solatiumInr: number;
  totalCompensationInr: number;
  ownerPayableInr: number;
}

export function calculateCompensationAward({
  marketValueInr,
  multiplier,
  solatiumPct = 100,
  solatiumInr,
  ownershipSharePct = 100,
}: CompensationCalculationInput): CompensationCalculationResult {
  const safeMarket = Math.max(1, Math.round(Number(marketValueInr) || 0));
  const safeMultiplier = Math.max(0.5, Math.min(5, Number(multiplier) || 1));
  const baseAmountInr = Math.round(safeMarket * safeMultiplier);

  let resolvedSolatiumInr: number;
  let resolvedSolatiumPct: number;
  if (solatiumInr !== undefined && Number.isFinite(solatiumInr) && solatiumInr >= 0) {
    resolvedSolatiumInr = Math.round(solatiumInr);
    resolvedSolatiumPct = baseAmountInr > 0 ? Number(((resolvedSolatiumInr / baseAmountInr) * 100).toFixed(2)) : 0;
  } else {
    resolvedSolatiumPct = Math.max(0, Math.min(200, Number(solatiumPct) || 0));
    resolvedSolatiumInr = Math.round(baseAmountInr * (resolvedSolatiumPct / 100));
  }

  const totalCompensationInr = baseAmountInr + resolvedSolatiumInr;
  const safeShare = Math.min(100, Math.max(1, Number(ownershipSharePct) || 100));
  const ownerPayableInr = Math.round(totalCompensationInr * (safeShare / 100));

  return {
    marketValueInr: safeMarket,
    multiplier: Number(safeMultiplier.toFixed(2)),
    solatiumPct: resolvedSolatiumPct,
    baseAmountInr,
    solatiumInr: resolvedSolatiumInr,
    totalCompensationInr,
    ownerPayableInr,
  };
}

