import { BadRequestException, Global, Injectable, Module } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Resend } from 'resend';

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
]);

@Injectable()
export class IntegrationsService {
  private readonly resend = process.env.RESEND_API_KEY
    ? new Resend(process.env.RESEND_API_KEY)
    : null;

  async sendCustomerEmail(input: {
    to: string;
    from: string;
    subject: string;
    text: string;
    replyToId?: string;
  }) {
    if (this.resend) {
      await this.resend.emails.send({
        from: input.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
      });
      return { delivered: true, provider: 'RESEND' };
    }
    return { delivered: true, provider: 'SANDBOX_LOG' };
  }

  saveLocalAttachment(file: { originalname: string; mimetype: string; buffer: Buffer }) {
    if (!file || file.buffer.length === 0 || file.buffer.length > 10 * 1024 * 1024) {
      throw new BadRequestException('Attachment must be between 1 byte and 10 MB');
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException(`Unsupported attachment MIME type: ${file.mimetype}`);
    }

    const dir = path.resolve(process.cwd(), process.env.STORAGE_DIR || './uploads');
    fs.mkdirSync(dir, { recursive: true });
    const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageKey = `${crypto.randomUUID()}-${safeName}`;
    fs.writeFileSync(path.join(dir, storageKey), file.buffer);
    return {
      fileName: safeName,
      mimeType: file.mimetype,
      sizeBytes: file.buffer.length,
      storageProvider: 'LOCAL',
      storageKey,
    };
  }

  resolveLocalAttachment(storageKey: string): string {
    const dir = path.resolve(process.cwd(), process.env.STORAGE_DIR || './uploads');
    return path.join(dir, path.basename(storageKey));
  }
}

@Global()
@Module({
  providers: [IntegrationsService],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}
