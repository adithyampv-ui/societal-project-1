import { z } from 'zod';

export type PortalCode =
  | 'BHOOMI_RASHI'
  | 'PFMS'
  | 'STATE_LAND_RECORDS'
  | 'BHUVAN'
  | 'DIGILOCKER'
  | 'EPROM';

export interface PortalStatus {
  code: PortalCode;
  displayName: string;
  mode: 'mock' | 'live';
  healthy: boolean;
  isPlaceholder?: boolean;
  message: string;
}

export interface FetchRecordsParams {
  plots: Array<{
    id: string;
    plotCode: string;
    surveyNumber: string;
    village: string;
    taluk: string;
    acquisitionStage: string;
    compensationAmountInr: number;
    compensationStatus: string;
    areaSqm: number;
    landType: string;
    latitude: number;
    longitude: number;
    owners: Array<{ userId: string; khataReference: string | null }>;
  }>;
}

export const normalizedExternalRecordSchema = z.object({
  plotId: z.string().min(1),
  source: z.enum(['BHOOMI_RASHI', 'PFMS', 'STATE_LAND_RECORDS', 'BHUVAN', 'DIGILOCKER', 'EPROM']),
  externalRef: z.string().min(1),
  isSimulated: z.boolean(),
  payload: z.record(z.string(), z.unknown()),
  landRevenuePatch: z
    .object({
      khataNo: z.string().min(1),
      khasraNo: z.string().min(1),
      surveyNo: z.string().min(1),
      rorRef: z.string().min(1),
      landUse: z.enum(['AGRICULTURAL', 'IRRIGATED', 'DRY_CROP', 'RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'FOREST', 'BARREN']),
      revenueAssessment: z.number().nonnegative(),
      cessAmount: z.number().nonnegative(),
      arrears: z.number().nonnegative(),
      financialYear: z.string().min(4),
      lastPaymentDate: z.string().nullable(),
      paymentHistory: z.array(
        z.object({
          financialYear: z.string(),
          amountPaid: z.number(),
          receiptNo: z.string(),
          paidOn: z.string(),
        }),
      ),
    })
    .optional(),
});

export type NormalizedExternalRecord = z.infer<typeof normalizedExternalRecordSchema>;

export interface PortalAdapter {
  readonly code: PortalCode;
  readonly displayName: string;
  readonly mode: 'mock' | 'live';
  getStatus(): Promise<PortalStatus>;
  fetchRecords(params: FetchRecordsParams): Promise<unknown[]>;
  normalize(raw: unknown): NormalizedExternalRecord;
}

export async function executeWithResilience<T>(
  operationName: string,
  fn: (signal: AbortSignal) => Promise<T>,
  options: { timeoutMs?: number; maxRetries?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRetries = options.maxRetries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const result = await fn(controller.signal);
      clearTimeout(timer);
      return result;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < maxRetries) {
        const delayMs = 150 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw new Error(`${operationName} failed after ${maxRetries + 1} attempts: ${String(lastError)}`);
}
