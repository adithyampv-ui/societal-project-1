import { z } from 'zod';
import { env } from '../config/env.ts';
import {
  normalizedExternalRecordSchema,
  type FetchRecordsParams,
  type NormalizedExternalRecord,
  type PortalAdapter,
  type PortalStatus,
} from './types.ts';

const rawDigiLockerSchema = z.object({
  plotId: z.string(),
  plotCode: z.string(),
  docUri: z.string(),
  documentType: z.string(),
  verified: z.boolean(),
});

export class DigiLockerAdapter implements PortalAdapter {
  readonly code = 'DIGILOCKER' as const;
  readonly displayName = 'DigiLocker / API Setu';
  readonly mode = env.DIGILOCKER_MODE;

  async getStatus(): Promise<PortalStatus> {
    return {
      code: this.code,
      displayName: this.displayName,
      mode: this.mode,
      healthy: this.mode === 'mock' || Boolean(env.DIGILOCKER_API_URL && env.DIGILOCKER_CLIENT_ID),
      message:
        this.mode === 'mock'
          ? 'Operating in simulated mock mode (API Setu / DigiLocker document verification)'
          : 'Live API Setu endpoint configured',
    };
  }

  async fetchRecords(params: FetchRecordsParams): Promise<unknown[]> {
    if (this.mode === 'live') {
      // TODO: Integrate official API Setu / DigiLocker Pull Document API using DIGILOCKER_API_URL, DIGILOCKER_CLIENT_ID, DIGILOCKER_CLIENT_SECRET.
      throw new Error('DIGILOCKER live endpoint integration pending API Setu client approval');
    }

    return params.plots.map((p) => ({
      plotId: p.id,
      plotCode: p.plotCode,
      docUri: `in.gov.karnataka.bhoomi-RTC-${p.plotCode}`,
      documentType: 'RecordOfRights',
      verified: true,
    }));
  }

  normalize(raw: unknown): NormalizedExternalRecord {
    const parsed = rawDigiLockerSchema.parse(raw);
    return normalizedExternalRecordSchema.parse({
      plotId: parsed.plotId,
      source: this.code,
      externalRef: parsed.docUri,
      isSimulated: this.mode === 'mock',
      payload: {
        documentType: parsed.documentType,
        verified: parsed.verified,
      },
    });
  }
}
