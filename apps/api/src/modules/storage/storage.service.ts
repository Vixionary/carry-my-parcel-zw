import { BadRequestException, Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import { loadConfig } from '../../config/env';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

@Injectable()
export class StorageService {
  private readonly cfg = loadConfig();

  createSignedUpload(params: {
    scope: 'kyc' | 'vehicle' | 'parcel' | 'evidence';
    mimeType: string;
    sizeBytes: number;
    ownerId: string;
  }) {
    if (!ALLOWED_MIME_TYPES.has(params.mimeType)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: `Unsupported MIME type ${params.mimeType}. Allowed: JPEG, PNG, WebP, PDF.`,
      });
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'File size must be between 1 byte and 10 MB.',
      });
    }

    const ext = params.mimeType === 'application/pdf' ? 'pdf' : params.mimeType.split('/')[1];
    const storageKey = `${params.scope}/${params.ownerId}/${crypto.randomUUID()}.${ext}`;
    const isPrivate = params.scope === 'kyc' || params.scope === 'vehicle';

    return {
      provider: this.cfg.storageProvider,
      storageKey,
      visibility: isPrivate ? 'PRIVATE' : 'PUBLIC',
      uploadUrl:
        this.cfg.storageProvider === 'azure'
          ? `https://cmpzwstorage.blob.core.windows.net/${isPrivate ? 'cmp-private-docs' : 'cmp-public-media'}/${storageKey}`
          : `${this.cfg.apiBaseUrl}/api/v1/storage/local/${encodeURIComponent(storageKey)}`,
      publicUrl: isPrivate
        ? undefined
        : `${this.cfg.apiBaseUrl}/uploads/${storageKey}`,
      expiresInSeconds: 900,
    };
  }
}
