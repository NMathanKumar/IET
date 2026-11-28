import {
  getTestTaker,
  createTestTaker,
  updateTestTaker,
  deleteTestTaker,
  getEnrolments,
} from '@services/enrolment/testtaker';
import { UserProfileStatus } from '@services/enrolment/types/shared.types';
import { apiRequest } from '@services/apiClient';

jest.mock('@services/apiClient', () => ({
  apiRequest: jest.fn(),
}));

const mockApiRequest = jest.mocked(apiRequest);

function respond(data: unknown) {
  mockApiRequest.mockResolvedValue({ data } as never);
}

describe('testtaker service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('getTestTaker calls GET /test-takers/v1/me and returns the profile', async () => {
    respond({
      id: 'profile-1',
      sub: 'sub-1',
      givenName: 'Agnes',
      familyName: 'Lee',
      email: 'agnes@example.com',
      status: UserProfileStatus.ACTIVE,
    });
    await expect(getTestTaker()).resolves.toEqual({
      id: 'profile-1',
      sub: 'sub-1',
      givenName: 'Agnes',
      familyName: 'Lee',
      email: 'agnes@example.com',
      status: UserProfileStatus.ACTIVE,
    });
    expect(mockApiRequest).toHaveBeenCalledWith('/test-takers/v1/me', 'GET');
  });

  it('getTestTaker returns null when there is no data', async () => {
    respond(undefined);
    await expect(getTestTaker()).resolves.toBeNull();
  });

  it('createTestTaker POSTs the profile', async () => {
    const body = { givenName: 'Agnes' } as Parameters<typeof createTestTaker>[0];
    respond({ givenName: 'Agnes' });
    await expect(createTestTaker(body)).resolves.toEqual({ givenName: 'Agnes' });
    expect(mockApiRequest).toHaveBeenCalledWith('/test-takers/v1/me', 'POST', body);
  });

  it('createTestTaker returns null when there is no data', async () => {
    respond(undefined);
    await expect(
      createTestTaker({} as Parameters<typeof createTestTaker>[0])
    ).resolves.toBeNull();
  });

  it('updateTestTaker PUTs the update', async () => {
    const body = { hasSeenGuide: true } as Parameters<typeof updateTestTaker>[0];
    respond({ givenName: 'Agnes' });
    await expect(updateTestTaker(body)).resolves.toEqual({ givenName: 'Agnes' });
    expect(mockApiRequest).toHaveBeenCalledWith('/test-takers/v1/me', 'PUT', body);
  });

  it('updateTestTaker returns null when there is no data', async () => {
    respond(undefined);
    await expect(
      updateTestTaker({} as Parameters<typeof updateTestTaker>[0])
    ).resolves.toBeNull();
  });

  it('deleteTestTaker calls DELETE /test-takers/v1/me', async () => {
    respond(undefined);
    await expect(deleteTestTaker()).resolves.toBeUndefined();
    expect(mockApiRequest).toHaveBeenCalledWith('/test-takers/v1/me', 'DELETE');
  });

  it('getEnrolments returns enrolments, or an empty array when there is no data', async () => {
    respond([{ id: 'e1' }]);
    await expect(getEnrolments()).resolves.toEqual([{ id: 'e1' }]);
    expect(mockApiRequest).toHaveBeenCalledWith('/test-takers/v1/me/enrolments', 'GET');

    respond(undefined);
    await expect(getEnrolments()).resolves.toEqual([]);
  });

  it('propagates API errors', async () => {
    mockApiRequest.mockRejectedValue(new Error('401'));
    await expect(getTestTaker()).rejects.toThrow('401');
  });
});
