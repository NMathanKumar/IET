/**
 * Identity Verification Service Tests
 * Tests for identity verification API endpoints
 */

// Set environment variables before importing the service
process.env.VITE_API_BASE_URL = 'https://api.example.com';
process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL = 'https://idv-api.example.com';

import { ApiError, apiRequestWithBaseUrl } from '@services/apiClient';
import { ImageProblem } from '@services/enrolment/types/identityVerification.types';
import {
  createUploadForms,
  formatIdentityVerificationError,
  getImageProblemGuidance,
  submitVerification,
  uploadToS3,
} from '@services/identityVerification/identityVerification';

// Mock apiRequestWithBaseUrl while preserving real ApiError
jest.mock('@services/apiClient', () => ({
  ...jest.requireActual('@services/apiClient'),
  apiRequestWithBaseUrl: jest.fn(),
}));

describe('Identity Verification Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createUploadForms', () => {
    const mockUploadResponse = {
      uploadId: '8a4f7e23-9b1c-4f8d-9a23-123456789abc',
      documentUpload: {
        presignedUrl: 'https://s3.amazonaws.com/bucket/key',
        fields: {
          'Content-Type': 'image/jpeg',
          bucket: 'test-bucket',
          key: 'uploads/test/document.jpg',
        },
      },
      portraitUpload: {
        presignedUrl: 'https://s3.amazonaws.com/bucket/key2',
        fields: {
          'Content-Type': 'image/jpeg',
          bucket: 'test-bucket',
          key: 'uploads/test/portrait.jpg',
        },
      },
      expiresOn: '2026-12-31T23:59:59Z',
    };

    it('should create upload forms for an enrolment', async () => {
      const enrolmentId = 'enrol-123';

      (apiRequestWithBaseUrl as any).mockResolvedValue({
        data: mockUploadResponse,
        status: 201,
        statusText: 'Created',
      });

      const result = await createUploadForms(enrolmentId);

      expect(apiRequestWithBaseUrl).toHaveBeenCalledWith(
        '/test-takers/v1/me/identity-verification-uploads',
        expect.any(String),
        'POST',
        { enrolmentId }
      );
      expect(result).toEqual(mockUploadResponse);
    });

    it('should propagate 400 validation errors', async () => {
      (apiRequestWithBaseUrl as any).mockRejectedValue(
        new ApiError(400, 'Bad Request', 'Invalid request')
      );

      await expect(createUploadForms('enrol-123')).rejects.toThrow('Invalid request');
    });

    it('should propagate 401 unauthorized errors', async () => {
      (apiRequestWithBaseUrl as any).mockRejectedValue(
        new ApiError(401, 'Unauthorized', 'Unauthorized')
      );

      await expect(createUploadForms('enrol-123')).rejects.toThrow('Unauthorized');
    });

    it('should propagate 404 not found errors', async () => {
      (apiRequestWithBaseUrl as any).mockRejectedValue(
        new Error('Enrolment not found')
      );

      await expect(createUploadForms('enrol-123')).rejects.toThrow('Enrolment not found');
    });

    it('should propagate 409 conflict errors', async () => {
      (apiRequestWithBaseUrl as any).mockRejectedValue(
        new Error('Cannot verify identity in current state')
      );

      await expect(createUploadForms('enrol-123')).rejects.toThrow('Cannot verify identity in current state');
    });

    it('should throw when response data is missing', async () => {
      (apiRequestWithBaseUrl as any).mockResolvedValue({
        data: undefined,
        status: 201,
        statusText: 'Created',
      });

      await expect(createUploadForms('enrol-123')).rejects.toThrow(
        'Empty response from identity verification upload endpoint'
      );
    });

    it('should fail clearly without falling back to VITE_API_BASE_URL when VITE_IDENTITY_VERIFICATION_API_BASE_URL is unset', async () => {
      const prevIdv = process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL;
      delete process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL;

      try {
        await expect(createUploadForms('enrol-123')).rejects.toThrow(
          'VITE_IDENTITY_VERIFICATION_API_BASE_URL is not configured. Set the dedicated Identity Verification API base URL.'
        );
        expect(apiRequestWithBaseUrl).not.toHaveBeenCalled();
      } finally {
        process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL = prevIdv;
      }
    });

    it('should fail clearly when VITE_IDENTITY_VERIFICATION_API_BASE_URL is whitespace only', async () => {
      const prevIdv = process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL;
      process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL = '   ';

      try {
        await expect(submitVerification('enrol-123', 'upload-123')).rejects.toThrow(
          'VITE_IDENTITY_VERIFICATION_API_BASE_URL is not configured. Set the dedicated Identity Verification API base URL.'
        );
        expect(apiRequestWithBaseUrl).not.toHaveBeenCalled();
      } finally {
        process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL = prevIdv;
      }
    });
  });

  describe('submitVerification', () => {
    const mockVerificationResponse = {
      id: 'ver-123',
      enrolmentId: 'enrol-123',
      userProfileId: 'profile-123',
      status: 'VERIFIED',
      documentStatus: 'PROCESSED',
      documentOverallStatus: 1,
      documentFields: { 'Document Number': '123456789' },
      faceMatchStatus: 'MATCHED',
      faceMatchSimilarity: 95.5,
      createdOn: '2026-12-04T07:21:59Z',
      modifiedOn: '2026-12-04T07:21:59Z',
      createdBy: 'ap-southeast-1_pool:user-1',
      modifiedBy: 'ap-southeast-1_pool:user-1',
      portraitS3Bucket: 'test-bucket',
      portraitS3Key: 'uploads/test/portrait.jpg',
      matched: true,
      attemptsRemaining: 2,
      threshold: 80,
    };

    it('should submit verification and return status', async () => {
      const enrolmentId = 'enrol-123';
      const uploadId = 'upload-123';

      (apiRequestWithBaseUrl as any).mockResolvedValue({
        data: mockVerificationResponse,
        status: 201,
        statusText: 'Created',
      });

      const result = await submitVerification(enrolmentId, uploadId);

      expect(apiRequestWithBaseUrl).toHaveBeenCalledWith(
        '/test-takers/v1/me/identity-verifications',
        expect.any(String),
        'POST',
        { enrolmentId, uploadId }
      );
      expect(result).toEqual(mockVerificationResponse);
    });

    it('should handle FAILED status response', async () => {
      const failedResponse = {
        ...mockVerificationResponse,
        status: 'FAILED',
        reasonCode: 'FACE_NOT_MATCHED',
        matched: false,
      };

      (apiRequestWithBaseUrl as any).mockResolvedValue({
        data: failedResponse,
        status: 201,
        statusText: 'Created',
      });

      const result = await submitVerification('enrol-123', 'upload-123');
      expect(result.status).toBe('FAILED');
      expect(result.reasonCode).toBe('FACE_NOT_MATCHED');
    });

    it('should handle PENDING_REVIEW status response', async () => {
      const pendingResponse = {
        ...mockVerificationResponse,
        status: 'PENDING_REVIEW',
        matched: false,
      };

      (apiRequestWithBaseUrl as any).mockResolvedValue({
        data: pendingResponse,
        status: 201,
        statusText: 'Created',
      });

      const result = await submitVerification('enrol-123', 'upload-123');
      expect(result.status).toBe('PENDING_REVIEW');
    });

    it('should propagate 502 external service errors', async () => {
      (apiRequestWithBaseUrl as any).mockRejectedValue(
        new ApiError(502, 'Bad Gateway', 'External verification service unavailable')
      );

      await expect(submitVerification('enrol-123', 'upload-123')).rejects.toThrow(
        'External verification service unavailable'
      );
    });

    it('should throw when submitVerification response data is missing', async () => {
      (apiRequestWithBaseUrl as any).mockResolvedValue({
        data: undefined,
        status: 201,
        statusText: 'Created',
      });

      await expect(submitVerification('enrol-123', 'upload-123')).rejects.toThrow(
        'Empty response from identity verification submit endpoint'
      );
    });
  });

  describe('uploadToS3', () => {
    it('should upload file to S3 using FormData', async () => {
      const presignedUrl = 'https://s3.amazonaws.com/bucket/key';
      const fields = {
        'Content-Type': 'image/jpeg',
        bucket: 'test-bucket',
        key: 'uploads/test/document.jpg',
      };
      const file = new File(['test content'], 'document.jpg', { type: 'image/jpeg' });

      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
      });
      global.fetch = fetchMock;

      await uploadToS3(presignedUrl, fields, file);

      expect(fetch).toHaveBeenCalledWith(presignedUrl, expect.any(Object));
      
      // Verify FormData was used
      const callArgs = fetchMock.mock.calls[0];
      const formData = callArgs[1].body;
      
      expect(formData).toBeInstanceOf(FormData);
      expect(fetchMock).toHaveBeenCalledWith(
        presignedUrl,
        expect.objectContaining({
          method: 'POST',
          body: formData,
        })
      );
    });

    it('should throw error on S3 upload failure', async () => {
      const presignedUrl = 'https://s3.amazonaws.com/bucket/key';
      const fields = { 'Content-Type': 'image/jpeg' };
      const file = new File(['test'], 'document.jpg', { type: 'image/jpeg' });

      const fetchMock = jest.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
      });
      global.fetch = fetchMock;

      await expect(uploadToS3(presignedUrl, fields, file)).rejects.toThrow('S3 upload failed: 403 Forbidden');
    });

    it('should throw error on network failure', async () => {
      const presignedUrl = 'https://s3.amazonaws.com/bucket/key';
      const fields = { 'Content-Type': 'image/jpeg' };
      const file = new File(['test'], 'document.jpg', { type: 'image/jpeg' });

      const fetchMock = jest.fn().mockRejectedValue(new Error('Network error'));
      global.fetch = fetchMock;

      await expect(uploadToS3(presignedUrl, fields, file)).rejects.toThrow('S3 upload failed: Network error');
    });

    it('should throw Unknown error when fetch rejects with non-Error', async () => {
      const presignedUrl = 'https://s3.amazonaws.com/bucket/key';
      const fields = { 'Content-Type': 'image/jpeg' };
      const file = new File(['test'], 'document.jpg', { type: 'image/jpeg' });

      global.fetch = jest.fn().mockRejectedValue('string-failure');

      await expect(uploadToS3(presignedUrl, fields, file)).rejects.toThrow('S3 upload failed: Unknown error');
    });

    it('should throw timeout message when S3 upload aborts', async () => {
      const presignedUrl = 'https://s3.amazonaws.com/bucket/key';
      const fields = { 'Content-Type': 'image/jpeg' };
      const file = new File(['test'], 'document.jpg', { type: 'image/jpeg' });

      global.fetch = jest.fn().mockRejectedValue(
        Object.assign(new Error('Aborted'), { name: 'AbortError' })
      );

      await expect(uploadToS3(presignedUrl, fields, file)).rejects.toThrow(
        'S3 upload failed: Upload timed out. Please try again.'
      );
    });
  });

  describe('formatIdentityVerificationError & getImageProblemGuidance', () => {
    it('maps all ImageProblem enum values to guidance strings', () => {
      for (const problem of Object.values(ImageProblem)) {
        expect(getImageProblemGuidance(problem)).toEqual(expect.any(String));
      }
      expect(getImageProblemGuidance('UNKNOWN_PROBLEM')).toBeNull();
    });

    it('formats 422 UnreadableDocumentError with and without imageProblems', () => {
      const withProblems = formatIdentityVerificationError(
        new ApiError(422, 'Unprocessable Entity', 'The document could not be read', {
          message: 'The document could not be read',
          imageProblems: [ImageProblem.GLARE, ImageProblem.DOCUMENT_CUT_OFF],
        })
      );
      expect(withProblems.imageProblems).toEqual([ImageProblem.GLARE, ImageProblem.DOCUMENT_CUT_OFF]);
      expect(withProblems.message).toMatch(/could not read your document/i);

      const withoutProblems = formatIdentityVerificationError(
        new ApiError(422, 'Unprocessable Entity', 'Invalid JSON')
      );
      expect(withoutProblems.imageProblems).toEqual([]);
      expect(withoutProblems.message).toMatch(/clearer JPEG photo/i);
    });

    it('formats 401, 404, 408, 409, 429, 502, and 0 errors safely', () => {
      expect(formatIdentityVerificationError(new ApiError(401, 'Unauthorized', 'Unauthorized')).message).toMatch(
        /session has expired/i
      );
      expect(formatIdentityVerificationError(new ApiError(404, 'Not Found', 'Enrolment not found')).message).toMatch(
        /paid enrolment/i
      );
      expect(formatIdentityVerificationError(new ApiError(408, 'Timeout', 'Timeout')).message).toMatch(
        /timed out/i
      );
      expect(
        formatIdentityVerificationError(new ApiError(409, 'Conflict', 'The identity is already verified')).message
      ).toMatch(/already been verified/i);
      expect(
        formatIdentityVerificationError(new ApiError(409, 'Conflict', 'The identity verification is in review'))
          .message
      ).toMatch(/already under review/i);
      expect(
        formatIdentityVerificationError(new ApiError(409, 'Conflict', 'The document image is not uploaded')).message
      ).toMatch(/upload session expired/i);
      expect(formatIdentityVerificationError(new ApiError(429, 'Too Many Requests', 'Slow down')).message).toMatch(
        /too many verification attempts/i
      );
      expect(formatIdentityVerificationError(new ApiError(502, 'Bad Gateway', 'Regula down')).message).toMatch(
        /temporarily unavailable/i
      );
      expect(formatIdentityVerificationError(new ApiError(0, 'Network Error', 'Failed')).message).toMatch(
        /could not reach/i
      );
    });
  });
});