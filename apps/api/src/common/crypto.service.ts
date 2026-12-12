import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import { loadConfig } from '../config/env';

@Injectable()
export class CryptoService {
  private readonly cfg = loadConfig();

  hashPassword(plain: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }

  verifyPassword(plain: string, stored: string): boolean {
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  generateNumericOtp(digits = 6): string {
    const min = 10 ** (digits - 1);
    const max = 10 ** digits - 1;
    return String(crypto.randomInt(min, max + 1));
  }

  hashOtp(otp: string, salt?: string): { hash: string; salt: string } {
    const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
    const hash = crypto
      .createHmac('sha256', this.cfg.otpHmacSecret)
      .update(`${actualSalt}:${otp}`)
      .digest('hex');
    return { hash, salt: actualSalt };
  }

  verifyOtpHash(otp: string, salt: string, storedHash: string): boolean {
    const computed = this.hashOtp(otp, salt).hash;
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  encrypt(plaintext: string): string {
    const key = Buffer.from(this.cfg.dataEncryptionKey.slice(0, 64), 'hex');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
  }

  decrypt(ciphertext: string): string {
    const [ivHex, tagHex, dataHex] = ciphertext.split('.');
    const key = Buffer.from(this.cfg.dataEncryptionKey.slice(0, 64), 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  signWebhook(payload: string, secret: string): string {
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    if (!signature || !secret) return false;
    const expected = this.signWebhook(payload, secret);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /** RFC 6238 6-digit TOTP generator & verifier for Admin MFA */
  generateTotpSecret(): string {
    return crypto.randomBytes(20).toString('hex');
  }

  computeTotpCode(secretHex: string, stepOffset = 0): string {
    const step = Math.floor(Date.now() / 30000) + stepOffset;
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(step));
    const hmac = crypto.createHmac('sha1', Buffer.from(secretHex, 'hex')).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code =
      (((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff)) %
      1_000_000;
    return String(code).padStart(6, '0');
  }

  verifyTotpCode(secretHex: string, code: string): boolean {
    for (const offset of [-1, 0, 1]) {
      if (this.computeTotpCode(secretHex, offset) === code) {
        return true;
      }
    }
    return false;
  }

  generateReference(prefix: string): string {
    const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `${prefix}-${rand}`;
  }
}
