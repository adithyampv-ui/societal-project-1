import { z } from 'zod';
import { env } from '../config/env.ts';
import {
  normalizedExternalRecordSchema,
  type FetchRecordsParams,
  type NormalizedExternalRecord,
  type PortalAdapter,
  type PortalStatus,
} from './types.ts';

const rawPfmsSchema = z.object({
  plotId: z.string(),
  plotCode: z.string(),
  pfmsBatchId: z.string(),
  dbtStatus: z.string(),
  sanctionedInr: z.number(),
  beneficiaryValidated: z.boolean(),
});

export class PfmsAdapter implements PortalAdapter {
  readonly code = 'PFMS' as const;
  readonly displayName = 'PFMS (DBT Payments)';
  readonly mode = env.PFMS_MODE;

  async getStatus(): Promise<PortalStatus> {
    return {
      code: this.code,
      displayName: this.displayName,
      mode: this.mode,
      healthy: this.mode === 'mock' || Boolean(env.PFMS_API_URL && env.PFMS_CLIENT_ID),
      message:
        this.mode === 'mock'
          ? 'Operating in simulated mock mode (PFMS DBT requires agency SFTP/API onboarding)'
          : 'Live PFMS endpoint configured',
    };
  }

  async fetchRecords(params: FetchRecordsParams): Promise<unknown[]> {
    if (this.mode === 'live') {
      // TODO: Official CGA PFMS API / SFTP integration using PFMS_API_URL, PFMS_CLIENT_ID, PFMS_CLIENT_SECRET.
      // See docs/INTEGRATIONS.md for agency onboarding instructions.
      throw new Error('PFMS live endpoint integration pending CGA onboarding');
    }

    return params.plots.map((p) => ({
      plotId: p.id,
      plotCode: p.plotCode,
      pfmsBatchId: `PFMS-KA-${p.plotCode}`,
      dbtStatus: p.compensationStatus,
      sanctionedInr: p.compensationAmountInr,
      beneficiaryValidated: p.owners.length > 0,
    }));
  }

  normalize(raw: unknown): NormalizedExternalRecord {
    const parsed = rawPfmsSchema.parse(raw);
    return normalizedExternalRecordSchema.parse({
      plotId: parsed.plotId,
      source: this.code,
      externalRef: parsed.pfmsBatchId,
      isSimulated: this.mode === 'mock',
      payload: {
        dbtStatus: parsed.dbtStatus,
        sanctionedInr: parsed.sanctionedInr,
        beneficiaryValidated: parsed.beneficiaryValidated,
      },
    });
  }
}
