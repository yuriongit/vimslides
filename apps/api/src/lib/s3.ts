import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

const endpoint = process.env.S3_ENDPOINT

export const s3 = new S3Client({
  // biome-ignore lint/style/noNonNullAssertion: S3_REGION is required at startup
  region: process.env.S3_REGION!,
  ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
  credentials: {
    // biome-ignore lint/style/noNonNullAssertion: AWS_ACCESS_KEY_ID is required at startup
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    // biome-ignore lint/style/noNonNullAssertion: AWS_SECRET_ACCESS_KEY is required at startup
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
})

/** Presigned URL lifetimes, env-tunable for local dev. */
function expirySeconds(env: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(env ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export async function createAssetUploadUrl(params: {
  key: string
  contentType: string
}) {
  const command = new PutObjectCommand({
    // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
    Bucket: process.env.S3_BUCKET!,
    Key: params.key,
    ContentType: params.contentType,
  })
  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 })
  const publicUrl = `${process.env.S3_PUBLIC_URL}/${params.key}`
  return { uploadUrl, publicUrl, key: params.key }
}

export async function deleteAsset(key: string) {
  await s3.send(
    // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
    new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key }),
  )
}

/**
 * Presigned PUT for a generated preview thumbnail. Content type is part of
 * the signature, so only webp/png uploads are accepted; Cache-Control is
 * signed too so every stored object is CDN-ready without invalidation.
 */
export async function createPreviewUploadUrl(params: {
  key: string
  contentType: "image/webp" | "image/png"
}) {
  const command = new PutObjectCommand({
    // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
    Bucket: process.env.S3_BUCKET!,
    Key: params.key,
    ContentType: params.contentType,
    CacheControl: "public, max-age=31536000, immutable",
  })
  const uploadUrl = await getSignedUrl(s3, command, {
    expiresIn: expirySeconds(process.env.S3_PREVIEW_UPLOAD_EXPIRY_SECONDS, 300),
  })
  return { uploadUrl, key: params.key }
}

/**
 * The single seam for preview reads: a presigned GET for the dashboard list.
 * Signing is local (no network call), so it stays cheap for a hundred rows;
 * swapping in a CDN later means changing only this function.
 */
export async function getPreviewUrl(key: string) {
  const command = new GetObjectCommand({
    // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
    Bucket: process.env.S3_BUCKET!,
    Key: key,
  })
  return getSignedUrl(s3, command, {
    expiresIn: expirySeconds(process.env.S3_PREVIEW_GET_EXPIRY_SECONDS, 3600),
  })
}

/**
 * Mirrored slide images: stored verbatim under `mirrors/`, always with a
 * server-chosen Content-Type and `Content-Disposition: attachment` (they
 * are third-party bytes), cacheable for a week — a URL's mirror is fetched
 * once, so the bytes are effectively immutable.
 */
export async function putMirrorObject(params: {
  key: string
  contentType: string
  body: Uint8Array
}) {
  await s3.send(
    new PutObjectCommand({
      // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
      Bucket: process.env.S3_BUCKET!,
      Key: params.key,
      ContentType: params.contentType,
      ContentDisposition: "attachment",
      CacheControl: "public, max-age=604800",
      Body: params.body,
    }),
  )
}

/** Presigned GET for a mirrored object; default expiry 7 days. */
export async function getMirrorUrl(key: string) {
  const command = new GetObjectCommand({
    // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
    Bucket: process.env.S3_BUCKET!,
    Key: key,
  })
  return getSignedUrl(s3, command, {
    expiresIn: expirySeconds(process.env.S3_MIRROR_GET_EXPIRY_SECONDS, 604800),
  })
}

/** Loud startup probe: a broken bucket must be obvious, not per-request noise. */
export async function checkBucketAccess() {
  try {
    // biome-ignore lint/style/noNonNullAssertion: S3_BUCKET is required at startup
    await s3.send(new HeadBucketCommand({ Bucket: process.env.S3_BUCKET! }))
  } catch (err) {
    console.error(
      `S3 bucket check failed (bucket: ${process.env.S3_BUCKET}, endpoint: ${endpoint ?? "aws"}): preview uploads and list URLs will not work until this is fixed.`,
      err,
    )
  }
}
