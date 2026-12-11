import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.ts';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_MIMES = new Set(['application/pdf', 'image/jpeg']);

export function getUploadRoot(): string {
  const root = path.resolve(process.cwd(), env.UPLOAD_DIR || './uploads');
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

export function resolveSafeUploadPath(relativeName: string): string {
  const root = getUploadRoot();
  const base = path.basename(relativeName);
  const resolved = path.resolve(root, base);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error('Invalid storage path traversal attempt');
  }
  return resolved;
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return false;
}

export function validateAndSavePlotDocument(params: {
  name: string;
  mimeType: string;
  sizeBytes: number;
  contentBase64?: string;
}): { storagePath: string; sizeBytes: number; safeFileName: string } {
  if (!ALLOWED_UPLOAD_MIMES.has(params.mimeType)) {
    throw new Error('Only PDF and JPG documents are permitted');
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0 || params.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error('Uploaded file size must be between 1 byte and 5 MB');
  }

  const cleanOriginalName = path.basename(params.name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'document';
  const ext = params.mimeType === 'application/pdf' ? 'pdf' : 'jpg';
  const storageFileName = `${crypto.randomUUID()}.${ext}`;
  const fullPath = resolveSafeUploadPath(storageFileName);

  if (params.contentBase64) {
    const rawBase64 = params.contentBase64.includes(',')
      ? params.contentBase64.split(',').pop() || ''
      : params.contentBase64;
    const buf = Buffer.from(rawBase64, 'base64');
    if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
      throw new Error('Decoded file exceeds the 5 MB limit');
    }
    if (!validateMagicBytes(buf, params.mimeType)) {
      throw new Error(`File header does not match declared ${params.mimeType} format`);
    }
    fs.writeFileSync(fullPath, buf);
    return { storagePath: storageFileName, sizeBytes: buf.length, safeFileName: cleanOriginalName };
  }

  return {
    storagePath: storageFileName,
    sizeBytes: params.sizeBytes,
    safeFileName: cleanOriginalName,
  };
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7E]/g, ' ');
}

export interface PdfPlotSummaryRow {
  plotCode: string;
  surveyNumber: string;
  subDivision?: string;
  village: string;
  taluk: string;
  district: string;
  areaAcres: number;
  areaSqm: number;
  landType: string;
  statusLabel: string;
  marketValueInr: number;
  compensationAmountInr: number;
}

/**
 * Generates a valid single-page or multi-line PDF 1.4 buffer containing a landowner's registered parcel ledger.
 */
export function buildLandRecordPdf(params: {
  ownerName: string;
  ownerEmail: string;
  generatedAtIso: string;
  plots: PdfPlotSummaryRow[];
}): Buffer {
  const lines: string[] = [
    'LAND ACQUISITION PORTAL - OFFICIAL PARCEL RECORD SUMMARY',
    `Landowner: ${params.ownerName} (${params.ownerEmail})`,
    `Generated: ${params.generatedAtIso.slice(0, 19).replace('T', ' ')} UTC`,
    `Total Parcels: ${params.plots.length}`,
    '--------------------------------------------------------------------------------',
  ];

  let totalValue = 0;
  let totalComp = 0;

  if (params.plots.length === 0) {
    lines.push('No land parcels registered under this account yet.');
  } else {
    for (const p of params.plots.slice(0, 28)) {
      totalValue += p.marketValueInr || 0;
      totalComp += p.compensationAmountInr || 0;
      const sv = p.subDivision ? `${p.surveyNumber}/${p.subDivision}` : p.surveyNumber;
      lines.push(
        `${p.plotCode} | Sy.${sv} | ${p.village}, ${p.district} | ${p.areaAcres} ac (${p.areaSqm} sqm) | ${p.landType}`,
      );
      lines.push(
        `   Status: ${p.statusLabel} | Est. Value: INR ${Math.round(p.marketValueInr).toLocaleString('en-IN')} | Comp: INR ${Math.round(p.compensationAmountInr).toLocaleString('en-IN')}`,
      );
    }
    lines.push('--------------------------------------------------------------------------------');
    lines.push(
      `TOTAL EST. VALUE: INR ${Math.round(totalValue).toLocaleString('en-IN')} | TOTAL COMP: INR ${Math.round(totalComp).toLocaleString('en-IN')}`,
    );
  }

  const streamOps = ['BT', '/F1 10 Tf', '40 760 Td', '13 TL'];
  lines.forEach((line, idx) => {
    const escaped = escapePdfText(line);
    if (idx === 0) {
      streamOps.push(`(${escaped}) Tj`);
    } else {
      streamOps.push(`T* (${escaped}) Tj`);
    }
  });
  streamOps.push('ET');
  const contentStream = streamOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
