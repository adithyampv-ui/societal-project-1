import { z } from 'zod';
import { env } from '../config/env.ts';
import {
  normalizedExternalRecordSchema,
  type FetchRecordsParams,
  type NormalizedExternalRecord,
  type PortalAdapter,
  type PortalStatus,
} from './types.ts';

const rawBhuvanSchema = z.object({
  plotId: z.string(),
  plotCode: z.string(),
  bhuvanLayerId: z.string(),
  centroidLat: z.number(),
  centroidLng: z.number(),
  cadastralMatchScore: z.number(),
});

export class BhuvanAdapter implements PortalAdapter {
  readonly code = 'BHUVAN' as const;
  readonly displayName = 'ISRO Bhuvan Geospatial';
  readonly mode = env.BHUVAN_MODE;

  async getStatus(): Promise<PortalStatus> {
    return {
      code: this.code,
      displayName: this.displayName,
      mode: this.mode,
      healthy: this.mode === 'mock' || Boolean(env.BHUVAN_API_URL && env.BHUVAN_TOKEN),
      message:
        this.mode === 'mock'
          ? 'Operating in simulated mock mode (ISRO Bhuvan WFS/WMS cadastral feed)'
          : 'Live Bhuvan endpoint configured',
    };
  }

  async fetchRecords(params: FetchRecordsParams): Promise<unknown[]> {
    if (this.mode === 'live') {
      // TODO: Connect ISRO Bhuvan OGC WFS / REST API using BHUVAN_API_URL and BHUVAN_TOKEN.
      throw new Error('BHUVAN live endpoint integration pending NRSC token');
    }

    return params.plots.map((p) => ({
      plotId: p.id,
      plotCode: p.plotCode,
      bhuvanLayerId: `BHV-KA-${p.plotCode}`,
      centroidLat: p.latitude,
      centroidLng: p.longitude,
      cadastralMatchScore: 0.97,
    }));
  }

  normalize(raw: unknown): NormalizedExternalRecord {
    const parsed = rawBhuvanSchema.parse(raw);
    return normalizedExternalRecordSchema.parse({
      plotId: parsed.plotId,
      source: this.code,
      externalRef: parsed.bhuvanLayerId,
      isSimulated: this.mode === 'mock',
      payload: {
        centroidLat: parsed.centroidLat,
        centroidLng: parsed.centroidLng,
        cadastralMatchScore: parsed.cadastralMatchScore,
      },
    });
  }
}
