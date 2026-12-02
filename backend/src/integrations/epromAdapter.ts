import { env } from '../config/env.ts';
import {
  normalizedExternalRecordSchema,
  type FetchRecordsParams,
  type NormalizedExternalRecord,
  type PortalAdapter,
  type PortalStatus,
} from './types.ts';

/**
 * Placeholder adapter for "EPROM" portal integration.
 * Awaiting portal specification, official endpoint documentation, and schema mapping.
 */
export class EpromAdapter implements PortalAdapter {
  readonly code = 'EPROM' as const;
  readonly displayName = 'EPROM (Placeholder Adapter)';
  readonly mode = env.EPROM_MODE;

  async getStatus(): Promise<PortalStatus> {
    return {
      code: this.code,
      displayName: this.displayName,
      mode: this.mode,
      healthy: true,
      isPlaceholder: true,
      message: 'Placeholder adapter awaiting EPROM specification and credentials',
    };
  }

  async fetchRecords(_params: FetchRecordsParams): Promise<unknown[]> {
    // TODO: Implement EPROM record fetch once EPROM API contract and credentials (EPROM_API_URL, EPROM_API_KEY) are defined.
    return [];
  }

  normalize(raw: unknown): NormalizedExternalRecord {
    return normalizedExternalRecordSchema.parse(raw);
  }
}
