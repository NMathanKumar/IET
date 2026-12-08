import { CopyObjectCommand, DeleteObjectsCommand, GetObjectCommand, NoSuchKey, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getEnv } from '../helper/environment';
import { Conflict } from '../helper/http-error';

/**
 * The images of the identity verification, in the bucket of infra/parts/identity-verifications.ts. The browser
 * sends them straight to S3 with presigned forms: they never go through the API.
 * `uploads/` has what the browser sent, and S3 deletes it after a day. After the check the selfie moves to
 * `portraits/` and the image of the document is deleted
 */

/** How long an upload form works */
export const UPLOAD_LIFETIME_SECONDS = 15 * 60;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const CONTENT_TYPE = 'image/jpeg';

export const ImageKind = {
  DOCUMENT: 'document',
  PORTRAIT: 'portrait',
} as const;

export type ImageKind = (typeof ImageKind)[keyof typeof ImageKind];

const client = new S3Client({});

const imagesBucket = (): string => getEnv('VERIFICATION_IMAGES_BUCKET');

const uploadKey = (enrolmentId: string, uploadId: string, image: ImageKind): string =>
  `uploads/${enrolmentId}/${uploadId}/${image}.jpg`;

/** Where and how the browser sends one image: a POST of multipart/form-data with `fields`, then the file as `file` */
export interface UploadForm {
  presignedUrl: string;
  fields: Record<string, string>;
}

/** A form for one upload of a JPEG. S3 itself refuses another type and an image over MAX_IMAGE_BYTES */
export async function createUploadForm(enrolmentId: string, uploadId: string, image: ImageKind): Promise<UploadForm> {
  const { url, fields } = await createPresignedPost(client, {
    Bucket: imagesBucket(),
    Key: uploadKey(enrolmentId, uploadId, image),
    Fields: { 'Content-Type': CONTENT_TYPE },
    Conditions: [
      ['content-length-range', 1, MAX_IMAGE_BYTES],
      ['eq', '$Content-Type', CONTENT_TYPE],
    ],
    Expires: UPLOAD_LIFETIME_SECONDS,
  });
  return {
    presignedUrl: url,
    fields,
  };
}

/** An uploaded image as base64. 409 when it is not uploaded: also for an unknown uploadId and a checked upload */
export async function readUpload(enrolmentId: string, uploadId: string, image: ImageKind): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: imagesBucket(),
    Key: uploadKey(enrolmentId, uploadId, image),
  });
  const found = await client.send(command).catch((error: unknown) => {
    if (error instanceof NoSuchKey) {
      throw Conflict(`The ${image} image is not uploaded`);
    }
    throw error;
  });
  return found.Body!.transformToString('base64');
}

/** Deletes what the browser sent: an upload is checked once */
export async function deleteUpload(enrolmentId: string, uploadId: string): Promise<void> {
  const command = new DeleteObjectsCommand({
    Bucket: imagesBucket(),
    Delete: {
      Objects: [
        { Key: uploadKey(enrolmentId, uploadId, ImageKind.DOCUMENT) },
        { Key: uploadKey(enrolmentId, uploadId, ImageKind.PORTRAIT) },
      ],
    },
  });
  await client.send(command);
}

/** After the check: keeps the selfie of the upload, deletes what the browser sent and says where the selfie is */
export async function keepPortraitOnly(
  enrolmentId: string,
  uploadId: string
): Promise<{
  s3Bucket: string;
  s3Key: string;
}> {
  const s3Key = `portraits/${enrolmentId}/${uploadId}.jpg`;
  const copy = new CopyObjectCommand({
    Bucket: imagesBucket(),
    CopySource: `${imagesBucket()}/${uploadKey(enrolmentId, uploadId, ImageKind.PORTRAIT)}`,
    Key: s3Key,
  });
  await client.send(copy);
  await deleteUpload(enrolmentId, uploadId);
  return {
    s3Bucket: imagesBucket(),
    s3Key,
  };
}
