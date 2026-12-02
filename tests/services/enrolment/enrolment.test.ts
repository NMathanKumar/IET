/**
 * Enrolment Service Tests
 * Tests for enrolment API endpoints
 */

import { apiRequest } from '@services/apiClient';
import {
  createEnrolment,
  getEnrolments,
  updateCheckInDetails,
} from '@services/enrolment/enrolment';

// Mock apiRequest
jest.mock('@services/apiClient');

describe('Enrolment Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createEnrolment', () => {
    const mockEnrolmentResponse = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      userProfileId: '123e4567-e89b-12d3-a456-426614174000',
      userProfile: {
        id: '123e4567-e89b-12d3-a456-426614174000',
        sub: 'ap-southeast-1_AbCdEf123:12345678-1234-1234-1234-123456789012',
        givenName: 'John',
        familyName: 'Doe',
        email: 'john.doe@example.com',
        dateOfBirth: '1990-01-15',
        gender: 'MALE',
      },
      product: {
        id: 'product-123',
        name: 'HST',
        fee: {
          country: 'AUS',
          currency: 'AUD',
          basePrice: 89.99,
        },
      },
      status: 'IN_PROGRESS',
      enrolmentDateTime: '2025-01-15T10:30:00Z',
      createdOn: '2025-01-15T10:30:00Z',
      modifiedOn: '2025-01-15T10:30:00Z',
      createdBy: 'ap-southeast-1_AbCdEf123:12345678-1234-1234-1234-123456789012',
      modifiedBy: 'ap-southeast-1_AbCdEf123:12345678-1234-1234-1234-123456789012',
    };

    it('should create an enrolment with valid productId', async () => {
      const mockRequest = {
        productId: 'product-123',
      };

      (apiRequest as any).mockResolvedValue({
        data: mockEnrolmentResponse,
        status: 200,
        statusText: 'OK',
      });

      const result = await createEnrolment(mockRequest);

      expect(apiRequest).toHaveBeenCalledWith(
        '/test-takers/v1/me/enrolments',
        'POST',
        mockRequest
      );
      expect(result).toEqual(mockEnrolmentResponse);
    });

    it('should return null when no data is returned', async () => {
      const mockRequest = {
        productId: 'product-123',
      };

      (apiRequest as any).mockResolvedValue({
        data: null,
        status: 200,
        statusText: 'OK',
      });

      const result = await createEnrolment(mockRequest);

      expect(result).toBeNull();
    });

    it('should throw error on 400 Bad Request', async () => {
      const mockRequest = {
        productId: 'product-123',
      };

      (apiRequest as any).mockRejectedValue(new Error('Bad Request'));

      await expect(createEnrolment(mockRequest)).rejects.toThrow('Bad Request');
    });

    it('should throw error on 401 Unauthorized', async () => {
      const mockRequest = {
        productId: 'product-123',
      };

      (apiRequest as any).mockRejectedValue(new Error('Unauthorized'));

      await expect(createEnrolment(mockRequest)).rejects.toThrow('Unauthorized');
    });

    it('should throw error on 404 Not Found', async () => {
      const mockRequest = {
        productId: 'product-123',
      };

      (apiRequest as any).mockRejectedValue(new Error('Not Found'));

      await expect(createEnrolment(mockRequest)).rejects.toThrow('Not Found');
    });

    it('should propagate 409 PURCHASE_LIMIT_REACHED structured conflict errors', async () => {
      const limitError = Object.assign(new Error('Purchase limit reached'), {
        status: 409,
        code: 'PURCHASE_LIMIT_REACHED',
        title: 'Test purchase limit reached',
        nextEligibleAt: '2026-12-31T00:00:00.000Z',
      });
      jest.mocked(apiRequest).mockRejectedValue(limitError);

      await expect(createEnrolment({ productId: 'product-123' })).rejects.toMatchObject({
        status: 409,
        code: 'PURCHASE_LIMIT_REACHED',
        nextEligibleAt: '2026-12-31T00:00:00.000Z',
      });
    });
  });

  describe('updateCheckInDetails', () => {
    const checkInPayload = {
      countryOfResidence: 'AUS',
      firstLanguage: 'en',
      yearsOfEnglishEducation: 12,
      resultCountry: 'AUS',
    };

    it('patches check-in details for an enrolment and returns updated enrolment', async () => {
      const updated = {
        id: 'enrol-123',
        status: 'IN_PROGRESS',
        checkInDetails: checkInPayload,
      };
      jest.mocked(apiRequest).mockResolvedValue({
        data: updated,
        status: 200,
        statusText: 'OK',
      });

      const result = await updateCheckInDetails('enrol-123', checkInPayload);

      expect(apiRequest).toHaveBeenCalledWith(
        '/test-takers/v1/me/enrolments/enrol-123/check-in-details',
        'PATCH',
        checkInPayload
      );
      expect(result).toEqual(updated);
    });

    it('returns null when check-in details response has no data', async () => {
      jest.mocked(apiRequest).mockResolvedValue({
        data: null,
        status: 200,
        statusText: 'OK',
      });

      await expect(updateCheckInDetails('enrol-123', checkInPayload)).resolves.toBeNull();
    });

    it('propagates 401/404 API errors when saving check-in details fails', async () => {
      jest.mocked(apiRequest).mockRejectedValueOnce(new Error('Unauthorized'));
      await expect(updateCheckInDetails('enrol-123', checkInPayload)).rejects.toThrow(
        'Unauthorized'
      );

      jest.mocked(apiRequest).mockRejectedValueOnce(new Error('Not Found'));
      await expect(updateCheckInDetails('enrol-missing', checkInPayload)).rejects.toThrow(
        'Not Found'
      );
    });
  });

  describe('getEnrolments', () => {
    const mockEnrolments = [
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        userProfileId: '123e4567-e89b-12d3-a456-426614174000',
        userProfile: {
          id: '123e4567-e89b-12d3-a456-426614174000',
          sub: 'ap-southeast-1_AbCdEf123:12345678-1234-1234-1234-123456789012',
          givenName: 'John',
          familyName: 'Doe',
          email: 'john.doe@example.com',
          dateOfBirth: '1990-01-15',
        },
        product: {
          id: 'product-123',
          name: 'HST',
          fee: {
            country: 'AUS',
            currency: 'AUD',
            basePrice: 89.99,
          },
        },
        status: 'IN_PROGRESS',
        enrolmentDateTime: '2025-01-15T10:30:00Z',
        createdOn: '2025-01-15T10:30:00Z',
        modifiedOn: '2025-01-15T10:30:00Z',
        createdBy: 'ap-southeast-1_AbCdEf123:12345678-1234-1234-1234-123456789012',
        modifiedBy: 'ap-southeast-1_AbCdEf123:12345678-1234-1234-1234-123456789012',
      },
    ];

    it('should fetch all enrolments for the current user', async () => {
      (apiRequest as any).mockResolvedValue({
        data: mockEnrolments,
        status: 200,
        statusText: 'OK',
      });

      const result = await getEnrolments();

      expect(apiRequest).toHaveBeenCalledWith('/test-takers/v1/me/enrolments', 'GET');
      expect(result).toEqual(mockEnrolments);
    });

    it('should return empty array when no enrolments exist', async () => {
      (apiRequest as any).mockResolvedValue({
        data: [],
        status: 200,
        statusText: 'OK',
      });

      const result = await getEnrolments();

      expect(result).toEqual([]);
    });

    it('should throw error on 401 Unauthorized', async () => {
      (apiRequest as any).mockRejectedValue(new Error('Unauthorized'));

      await expect(getEnrolments()).rejects.toThrow('Unauthorized');
    });
  });
});
