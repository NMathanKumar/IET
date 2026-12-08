/**
 * Identity Verification Service
 * API client for identity verification endpoints
 *
 * Uses a dedicated API base URL (VITE_IDENTITY_VERIFICATION_API_BASE_URL)
 * Falls back to VITE_API_BASE_URL if dedicated URL is not configured.
 * All endpoints require Bearer token authentication.
 */

import { apiRequestWithBaseUrl } from '../apiClient';
import {
  IdentityVerificationUpload,
  VerifyIdentityRequest,
  VerificationStatus,
} from '../enrolment/types/identityVerification.types';

/**
 * Get the Identity Verification API base URL
 * Falls back to VITE_API_BASE_URL if dedicated URL is not configured
 */
function getIdentityVerificationApiBaseUrl(): string {
  const dedicatedUrl = import.meta.env?.VITE_IDENTITY_VERIFICATION_API_BASE_URL;
  const fallbackUrl = import.meta.env?.VITE_API_BASE_URL;

  if (!dedicatedUrl && !fallbackUrl) {
    throw new Error(
      'Neither VITE_IDENTITY_VERIFICATION_API_BASE_URL nor VITE_API_BASE_URL is configured. ' +
        'Set one of them in environment.'
    );
  }

  return dedicatedUrl || fallbackUrl;
}

/**
 * Create upload forms for identity verification
 *
 * POST /test-takers/v1/me/identity-verification-uploads
 *
 * @param enrolmentId - The enrolment to verify the identity for
 * @returns Upload forms for document and portrait with presigned S3 URLs
 * @throws ApiError if validation fails (400), not authenticated (401), enrolment missing (404), invalid state (409), or request fails (422)
 */
export async function createUploadForms(
  enrolmentId: string
): Promise<IdentityVerificationUpload> {
  const baseUrl = getIdentityVerificationApiBaseUrl();
  const response = await apiRequestWithBaseUrl<IdentityVerificationUpload>(
    '/test-takers/v1/me/identity-verification-uploads',
    baseUrl,
    'POST',
    { enrolmentId }
  );

  if (!response.data) {
    throw new Error('Empty response from identity verification upload endpoint');
  }

  return response.data;
}

/**
 * Submit identity verification
 *
 * POST /test-takers/v1/me/identity-verifications
 *
 * @param enrolmentId - The enrolment to verify the identity for
 * @param uploadId - The upload ID from createUploadForms
 * @returns Verification status with result (VERIFIED, FAILED, or PENDING_REVIEW)
 * @throws ApiError if validation fails (400), not authenticated (401), enrolment missing (404), invalid state (409), request fails (422), or external service fails (502)
 */
export async function submitVerification(
  enrolmentId: string,
  uploadId: string
): Promise<VerificationStatus> {
  const baseUrl = getIdentityVerificationApiBaseUrl();
  const request: VerifyIdentityRequest = {
    enrolmentId,
    uploadId,
  };

  const response = await apiRequestWithBaseUrl<VerificationStatus>(
    '/test-takers/v1/me/identity-verifications',
    baseUrl,
    'POST',
    request
  );

  if (!response.data) {
    throw new Error('Empty response from identity verification submit endpoint');
  }

  return response.data;
}

/**
 * Upload an image to S3 using multipart/form-data
 *
 * POST to the presignedUrl returned by createUploadForms
 *
 * @param presignedUrl - The presigned S3 URL from the upload form
 * @param fields - The form fields to include (must include Content-Type)
 * @param imageFile - The image file to upload (JPEG, max 10 MB)
 * @returns Response from S3
 * @throws Error if upload fails
 */
export async function uploadToS3(
  presignedUrl: string,
  fields: { [key: string]: string },
  imageFile: File
): Promise<void> {
  const formData = new FormData();

  // Add all fields from the presigned form
  for (const [key, value] of Object.entries(fields)) {
    formData.append(key, value);
  }

  // Append the file with field name 'file'
  formData.append('file', imageFile);

  try {
    const response = await fetch(presignedUrl, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`S3 upload failed: ${response.status} ${response.statusText}`);
    }
  } catch (error) {
    // Re-throw network errors as-is
    if (error instanceof Error) {
      throw new Error(`S3 upload failed: ${error.message}`);
    }
    throw new Error('S3 upload failed: Unknown error');
  }
}