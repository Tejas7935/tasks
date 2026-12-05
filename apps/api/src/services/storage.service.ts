import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';

@Injectable()
export class Storage {
  readonly bucket = process.env.S3_BUCKET;
  private readonly endpoint = process.env.S3_ENDPOINT || undefined;
  private readonly browserEndpoint = process.env.S3_PUBLIC_ENDPOINT || this.endpoint;
  private readonly client = this.createClient(this.endpoint);
  private readonly signingClient = this.browserEndpoint === this.endpoint ? this.client : this.createClient(this.browserEndpoint);

  private createClient(endpoint?: string) {
    return new S3Client({
      region: process.env.S3_REGION || 'us-east-1',
      endpoint,
      forcePathStyle: !!endpoint,
      credentials: process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY ? {
        accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY,
      } : undefined,
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
  }

  config(key: string) {
    if (!this.bucket) throw new ServiceUnavailableException('File storage is unavailable.');
    return { Bucket: this.bucket, Key: key };
  }

  async upload(key: string, mimeType: string, size: number) {
    return getSignedUrl(this.signingClient, new PutObjectCommand({ ...this.config('pending/' + key), ContentType: mimeType, ContentLength: size }), {
      expiresIn: 300, signableHeaders: new Set(['content-type', 'content-length']),
    });
  }

  async finalize(key: string, mimeType: string, size: number) {
    const staging = this.config('pending/' + key);
    let result;
    try {
      result = await this.client.send(new HeadObjectCommand(staging));
    } catch {
      throw new ConflictException('Upload the file before finalizing.');
    }
    if (result.ContentLength !== size || result.ContentType !== mimeType || !result.ETag) throw new BadRequestException('Uploaded file metadata does not match.');
    await this.client.send(new CopyObjectCommand({
      ...this.config(key), CopySource: staging.Bucket + '/' + staging.Key, CopySourceIfMatch: result.ETag,
    }));
  }

  download(key: string, name: string, preview: boolean) {
    return getSignedUrl(this.signingClient, new GetObjectCommand({
      ...this.config(key),
      ResponseContentDisposition: (preview ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(name).replace(/['()*]/g, value => '%' + value.charCodeAt(0).toString(16)),
      ResponseContentType: preview ? undefined : 'application/octet-stream',
    }), { expiresIn: 120 });
  }

  remove(key: string) {
    return this.client.send(new DeleteObjectCommand(this.config(key)));
  }
}
