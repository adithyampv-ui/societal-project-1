import { z } from 'zod';
import { env } from '../config/env.ts';
import {
  normalizedExternalRecordSchema,
  type FetchRecordsParams,
  type NormalizedExternalRecord,
  type PortalAdapter,
  type PortalStatus,
} from './types.ts';

const rawBhoomiRashiSchema = z.object({
  plotId: z.string(),
  plotCode: z.string(),
  notification3A: z.string(),
  notification3D: z.string(),
  calaStage: z.string(),
  awardAmountInr: z.number(),
  gazetteDate: z.string(),
});

export class BhoomiRashiAdapter implements PortalAdapter {
  readonly code = 'BHOOMI_RASHI' as const;
  readonly displayName = 'Bhoomi Rashi (MoRTH)';
  readonly mode = env.BHOOMI_RASHI_MODE;

  async getStatus(): Promise<PortalStatus> {
    return {
      code: this.code,
      displayName: this.displayName,
      mode: this.mode,
      healthy: this.mode === 'mock' || Boolean(env.BHOOMI_RASHI_API_URL && env.BHOOMI_RASHI_API_KEY),
      message:
        this.mode === 'mock'
          ? 'Operating in simulated mock mode (no public MoRTH API)'
          : 'Live MoRTH endpoint configured',
    };
  }

  async fetchRecords(params: FetchRecordsParams): Promise<unknown[]> {
    if (this.mode === 'live') {
      // TODO: Official MoRTH Bhoomi Rashi API integration (requires NIC/MoRTH whitelisted IP + client certificate).
      // See docs/INTEGRATIONS.md for application steps and BHOOMI_RASHI_API_URL / BHOOMI_RASHI_API_KEY configuration.
      if (!env.BHOOMI_RASHI_API_URL || !env.BHOOMI_RASHI_API_KEY) {
        throw new Error('BHOOMI_RASHI live credentials not configured');
      }
      throw new Error('BHOOMI_RASHI live endpoint integration pending MoRTH NIC onboarding');
    }

    return params.plots.map((p) => ({
      plotId: p.id,
      plotCode: p.plotCode,
      notification3A: `SO-1142(E)/${p.plotCode}`,
      notification3D: `SO-2890(E)/${p.plotCode}`,
      calaStage: p.acquisitionStage,
      awardAmountInr: p.compensationAmountInr,
      gazetteDate: '2025-09-14',
    }));
  }

  normalize(raw: unknown): NormalizedExternalRecord {
    const parsed = rawBhoomiRashiSchema.parse(raw);
    return normalizedExternalRecordSchema.parse({
      plotId: parsed.plotId,
      source: this.code,
      externalRef: `BR-3G-${parsed.plotCode}`,
      isSimulated: this.mode === 'mock',
      payload: {
        notification3A: parsed.notification3A,
        notification3D: parsed.notification3D,
        calaStatus: parsed.calaStage,
        awardAmountInr: parsed.awardAmountInr,
        gazetteDate: parsed.gazetteDate,
      },
    });
  }
}
