/**
 * Identity Verification Service
 * API client for identity verification endpoints
 *
 * Uses the dedicated API base URL (VITE_IDENTITY_VERIFICATION_API_BASE_URL).
 * Never falls back to VITE_API_BASE_URL to keep IDV and Enrolment APIs isolated.
 * All endpoints require Bearer token authentication.
 */

import { ApiError, apiRequestWithBaseUrl } from '../apiClient';
import {
  IdentityVerificationUpload,
  ImageProblem,
  VerifyIdentityRequest,
  VerificationStatus,
} from '../enrolment/types/identityVerification.types';

const S3_UPLOAD_TIMEOUT_MS = 30_000;

export const IMAGE_PROBLEM_GUIDANCE: Record<ImageProblem, string> = {
  [ImageProblem.GLARE]: 'Avoid glare and reflections on your document.',
  [ImageProblem.BLUR]: 'Hold your camera steady so the text is sharp and clear.',
  [ImageProblem.LOW_RESOLUTION]:
    'Move closer or upload a higher-resolution photo so all details are legible.',
  [ImageProblem.PERSPECTIVE]:
    'Hold the camera straight above your document rather than at an angle.',
  [ImageProblem.DOCUMENT_CUT_OFF]:
    'Ensure all four corners of your document are visible in the frame.',
  [ImageProblem.TOO_DARK]: 'Take the photo in brighter, even lighting.',
  [ImageProblem.DOCUMENT_COVERED]:
    'Make sure fingers or objects do not cover any part of your document.',
};

/**
 * Map a backend ImageProblem code to actionable retake guidance
 */
export function getImageProblemGuidance(problem: string): string | null {
  return IMAGE_PROBLEM_GUIDANCE[problem as ImageProblem] ?? null;
}

export interface FormattedIdentityVerificationError {
  message: string;
  imageProblems: string[];
}

/**
 * Translate API, S3, timeout, and network errors into safe user-facing messages
 */
export function formatIdentityVerificationError(error: unknown): FormattedIdentityVerificationError {
  if (error instanceof ApiError) {
    if (error.status === 422) {
      const problems = error.imageProblems ?? [];
      if (problems.length > 0) {
        return {
          message:
            'We could not read your document. Please fix the following issues and try again:',
          imageProblems: problems,
        };
      }
      return {
        message: 'We could not read your document. Please upload a clearer JPEG photo and try again.',
        imageProblems: [],
      };
    }
    if (error.status === 401) {
      return {
        message: 'Your session has expired. Please sign in again to continue.',
        imageProblems: [],
      };
    }
    if (error.status === 404) {
      return {
        message:
          'We could not find a paid enrolment eligible for identity verification. Please return to your dashboard and try again.',
        imageProblems: [],
      };
    }
    if (error.status === 408) {
      return {
        message: 'The verification request timed out. Please check your connection and try again.',
        imageProblems: [],
      };
    }
    if (error.status === 409) {
      const lower = error.message.toLowerCase();
      if (lower.includes('already verified')) {
        return {
          message: 'Your identity has already been verified for this enrolment.',
          imageProblems: [],
        };
      }
      if (lower.includes('in review')) {
        return {
          message: 'Your identity verification is already under review.',
          imageProblems: [],
        };
      }
      return {
        message:
          'Your upload session expired or is no longer valid. Please retake or re-upload your photos and try again.',
        imageProblems: [],
      };
    }
    if (error.status === 429) {
      return {
        message: 'Too many verification attempts. Please wait a moment and try again.',
        imageProblems: [],
      };
    }
    if (error.status >= 500) {
      return {
        message: 'The identity verification service is temporarily unavailable. Please try again.',
        imageProblems: [],
      };
    }
    if (error.status === 0) {
      return {
        message:
          'We could not reach the identity verification service. Please check your connection and try again.',
        imageProblems: [],
      };
    }
    return {
      message: error.message || 'Identity verification failed. Please try again.',
      imageProblems: [],
    };
  }

  if (error instanceof Error) {
    return {
      message: error.message,
      imageProblems: [],
    };
  }

  return {
    message: 'Identity verification failed. Please try again.',
    imageProblems: [],
  };
}

/**
 * Get the dedicated Identity Verification API base URL.
 * Fails explicitly if VITE_IDENTITY_VERIFICATION_API_BASE_URL is missing so requests never leak to VITE_API_BASE_URL.
 */
function getIdentityVerificationApiBaseUrl(): string {
  const dedicatedUrl = import.meta.env?.VITE_IDENTITY_VERIFICATION_API_BASE_URL?.trim();

  if (!dedicatedUrl) {
    throw new Error(
      'VITE_IDENTITY_VERIFICATION_API_BASE_URL is not configured. Set the dedicated Identity Verification API base URL.'
    );
  }

  return dedicatedUrl;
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

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), S3_UPLOAD_TIMEOUT_MS);

  try {
    const response = await fetch(presignedUrl, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`S3 upload failed: ${response.status} ${response.statusText}`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('S3 upload failed: Upload timed out. Please try again.');
    }
    if (error instanceof Error) {
      throw new Error(`S3 upload failed: ${error.message}`);
    }
    throw new Error('S3 upload failed: Unknown error');
  } finally {
    clearTimeout(timeoutId);
  }
}