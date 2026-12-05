import { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand, S3Client } from '@aws-sdk/client-s3';

const { S3_BUCKET: Bucket, S3_ACCESS_KEY: accessKeyId, S3_SECRET_KEY: secretAccessKey, S3_ENDPOINT: endpoint, S3_REGION: region = 'us-east-1', APP_ORIGIN: origin = 'http://localhost:5173' } = process.env;
if (!Bucket) throw new Error('Set S3_BUCKET before running storage setup.');
const allowedOrigins = origin.split(',').map(item => item.trim()).filter(Boolean);
const client = new S3Client({
  endpoint, region, forcePathStyle: Boolean(endpoint),
  credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
  requestChecksumCalculation: 'WHEN_REQUIRED',
});
try {
  await client.send(new HeadBucketCommand({ Bucket }));
} catch (error) {
  if (error.$metadata?.httpStatusCode !== 404) throw error;
  await client.send(new CreateBucketCommand({ Bucket }));
}
await client.send(new PutBucketCorsCommand({
  Bucket,
  CORSConfiguration: { CORSRules: [{ AllowedOrigins: allowedOrigins.length ? allowedOrigins : ['http://localhost:5173'], AllowedMethods: ['PUT', 'GET', 'HEAD'], AllowedHeaders: ['*'], MaxAgeSeconds: 300 }] },
}));
console.log('File bucket is ready.');
