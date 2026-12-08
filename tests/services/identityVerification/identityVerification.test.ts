/**
 * Identity Verification Service Tests
 * Tests for identity verification API endpoints
 */

// Set environment variables before importing the service
process.env.VITE_API_BASE_URL = 'https://api.example.com';
process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL = 'https://idv-api.example.com';

import { ApiError, apiRequestWithBaseUrl } from '@services/apiClient';
import {
  createUploadForms,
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
      createdAt: '2026-12-04T07:21:59Z',
      updatedAt: '2026-12-04T07:21:59Z',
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
  });
});