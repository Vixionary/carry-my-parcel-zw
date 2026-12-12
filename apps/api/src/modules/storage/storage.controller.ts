import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';
import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { StorageService } from './storage.service';
import { loadConfig } from '../../config/env';

class UploadBase64Dto {
  @IsIn(['kyc', 'vehicle', 'parcel', 'evidence'])
  scope: 'kyc' | 'vehicle' | 'parcel' | 'evidence';

  @IsString()
  mimeType: string;

  @IsString()
  base64Data: string;
}

@ApiTags('Secure File Storage')
@Controller('storage')
export class StorageController {
  private readonly cfg = loadConfig();

  constructor(private readonly storage: StorageService) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('upload')
  uploadFile(@CurrentUser() auth: AuthUserPayload, @Body() dto: UploadBase64Dto) {
    const cleaned = dto.base64Data.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleaned, 'base64');
    if (buffer.length === 0) {
      throw new BadRequestException('Empty upload payload.');
    }

    const signed = this.storage.createSignedUpload({
      scope: dto.scope,
      mimeType: dto.mimeType,
      sizeBytes: buffer.length,
      ownerId: auth.sub,
    });

    const absPath = path.resolve(this.cfg.localStorageDir, signed.storageKey);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buffer);

    return {
      ...signed,
      uploadedBytes: buffer.length,
      accessUrl: `${this.cfg.apiBaseUrl}/api/v1/storage/files/${encodeURIComponent(signed.storageKey)}`,
    };
  }

  @Get('files/:key')
  serveFile(@Param('key') encodedKey: string, @Res() res: Response) {
    const decoded = decodeURIComponent(encodedKey);
    // Prevent directory traversal attacks
    const safeRel = path.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '');
    const baseDir = path.resolve(this.cfg.localStorageDir);
    const fullPath = path.resolve(baseDir, safeRel);
    if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
      throw new NotFoundException('File not found.');
    }
    return res.sendFile(fullPath);
  }
}
