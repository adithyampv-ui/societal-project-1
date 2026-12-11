import { z } from 'zod';
import { env } from '../config/env.ts';
import {
  normalizedExternalRecordSchema,
  type FetchRecordsParams,
  type NormalizedExternalRecord,
  type PortalAdapter,
  type PortalStatus,
} from './types.ts';

const rawStateLandSchema = z.object({
  plotId: z.string(),
  plotCode: z.string(),
  khataNo: z.string(),
  khasraNo: z.string(),
  surveyNo: z.string(),
  rorRef: z.string(),
  landUse: z.enum(['AGRICULTURAL', 'IRRIGATED', 'DRY_CROP', 'RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'FOREST', 'BARREN']),
  revenueAssessment: z.number(),
  cessAmount: z.number(),
  arrears: z.number(),
  financialYear: z.string(),
  lastPaymentDate: z.string().nullable(),
  paymentHistory: z.array(
    z.object({
      financialYear: z.string(),
      amountPaid: z.number(),
      receiptNo: z.string(),
      paidOn: z.string(),
    }),
  ),
});

export class StateLandRecordsAdapter implements PortalAdapter {
  readonly code = 'STATE_LAND_RECORDS' as const;
  readonly displayName = 'State Land Records (RTC / Khata)';
  readonly mode = env.STATE_LAND_RECORDS_MODE;

  async getStatus(): Promise<PortalStatus> {
    return {
      code: this.code,
      displayName: this.displayName,
      mode: this.mode,
      healthy: this.mode === 'mock' || Boolean(env.STATE_LAND_RECORDS_API_URL && env.STATE_LAND_RECORDS_API_KEY),
      message:
        this.mode === 'mock'
          ? 'Operating in simulated mock mode (Bhoomi/Bhulekh RoR feed)'
          : 'Live State Land Records endpoint configured',
    };
  }

  async fetchRecords(params: FetchRecordsParams): Promise<unknown[]> {
    if (this.mode === 'live') {
      // TODO: Integrate official State Land Records / API Setu RoR REST endpoint using STATE_LAND_RECORDS_API_URL & STATE_LAND_RECORDS_API_KEY.
      throw new Error('STATE_LAND_RECORDS live endpoint integration pending state NIC onboarding');
    }

    return params.plots.map((p) => {
      const khataNo = p.owners[0]?.khataReference || `KH-${p.plotCode}`;
      const baseRev = Math.round(p.areaSqm * 0.45);
      const cess = Math.round(baseRev * 0.15);
      const hasArrears = p.plotCode === 'PLT-103' || p.plotCode === 'PLT-104' || p.plotCode === 'PLT-202';
      return {
        plotId: p.id,
        plotCode: p.plotCode,
        khataNo,
        khasraNo: `KHASRA-${p.plotCode.replace('PLT-', '')}`,
        surveyNo: p.surveyNumber,
        rorRef: `ROR-KA-${p.taluk.slice(0, 3).toUpperCase()}-${p.plotCode}`,
        landUse: p.landType === 'AGRICULTURAL' ? 'IRRIGATED' : p.landType,
        revenueAssessment: baseRev,
        cessAmount: cess,
        arrears: hasArrears ? baseRev + cess : 0,
        financialYear: '2025-26',
        lastPaymentDate: hasArrears ? '2024-03-18T00:00:00.000Z' : '2025-11-12T00:00:00.000Z',
        paymentHistory: [
          { financialYear: '2023-24', amountPaid: baseRev + cess, receiptNo: `RCT-23-${p.plotCode}`, paidOn: '2024-03-18' },
          ...(hasArrears
            ? []
            : [{ financialYear: '2024-25', amountPaid: baseRev + cess, receiptNo: `RCT-24-${p.plotCode}`, paidOn: '2025-11-12' }]),
        ],
      };
    });
  }

  normalize(raw: unknown): NormalizedExternalRecord {
    const parsed = rawStateLandSchema.parse(raw);
    return normalizedExternalRecordSchema.parse({
      plotId: parsed.plotId,
      source: this.code,
      externalRef: parsed.rorRef,
      isSimulated: this.mode === 'mock',
      payload: {
        khataNo: parsed.khataNo,
        khasraNo: parsed.khasraNo,
        surveyNo: parsed.surveyNo,
        landUse: parsed.landUse,
        revenueAssessment: parsed.revenueAssessment,
        cessAmount: parsed.cessAmount,
        arrears: parsed.arrears,
        financialYear: parsed.financialYear,
      },
      landRevenuePatch: {
        khataNo: parsed.khataNo,
        khasraNo: parsed.khasraNo,
        surveyNo: parsed.surveyNo,
        rorRef: parsed.rorRef,
        landUse: parsed.landUse,
        revenueAssessment: parsed.revenueAssessment,
        cessAmount: parsed.cessAmount,
        arrears: parsed.arrears,
        financialYear: parsed.financialYear,
        lastPaymentDate: parsed.lastPaymentDate,
        paymentHistory: parsed.paymentHistory,
      },
    });
  }
}
