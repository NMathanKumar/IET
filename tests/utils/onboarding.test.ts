import {
  markGuideSeen,
  hasSeenGuide,
  markOnboardingSeen,
  hasSeenOnboarding,
} from '@utils/onboarding';
import { EnrolmentService } from '@services';

jest.mock('@services', () => ({
  EnrolmentService: {
    getTestTaker: jest.fn(),
    updateTestTaker: jest.fn(),
  },
}));

const getTestTaker = jest.mocked(EnrolmentService.getTestTaker);
const updateTestTaker = jest.mocked(EnrolmentService.updateTestTaker);

type Profile = Awaited<ReturnType<typeof EnrolmentService.getTestTaker>>;

function profile(fields: Record<string, unknown>): Profile {
  return fields as unknown as Profile;
}

describe('onboarding utils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('markGuideSeen', () => {
    it('updates the profile with hasSeenGuide while keeping gender', async () => {
      getTestTaker.mockResolvedValue(profile({ gender: 'FEMALE' }));
      updateTestTaker.mockResolvedValue(null);

      await markGuideSeen();

      expect(updateTestTaker).toHaveBeenCalledWith({ gender: 'FEMALE', hasSeenGuide: true });
    });

    it('does nothing when the profile cannot be loaded', async () => {
      getTestTaker.mockRejectedValue(new Error('401'));
      await expect(markGuideSeen()).resolves.toBeUndefined();
      expect(updateTestTaker).not.toHaveBeenCalled();
    });

    it('does nothing when no profile exists', async () => {
      getTestTaker.mockResolvedValue(null);
      await markGuideSeen();
      expect(updateTestTaker).not.toHaveBeenCalled();
    });

    it('swallows update failures', async () => {
      getTestTaker.mockResolvedValue(profile({ gender: 'MALE' }));
      updateTestTaker.mockRejectedValue(new Error('500'));
      await expect(markGuideSeen()).resolves.toBeUndefined();
    });

    it('is also available through the deprecated markOnboardingSeen alias', async () => {
      getTestTaker.mockResolvedValue(profile({ gender: 'MALE' }));
      await markOnboardingSeen();
      expect(updateTestTaker).toHaveBeenCalledWith({ gender: 'MALE', hasSeenGuide: true });
    });
  });

  describe('hasSeenGuide', () => {
    it('returns true when the profile preference is set', async () => {
      getTestTaker.mockResolvedValue(profile({ preferences: { hasSeenGuide: true } }));
      await expect(hasSeenGuide()).resolves.toBe(true);
    });

    it('returns false when the preference is missing', async () => {
      getTestTaker.mockResolvedValue(profile({}));
      await expect(hasSeenGuide()).resolves.toBe(false);
    });

    it('returns false when no profile exists', async () => {
      getTestTaker.mockResolvedValue(null);
      await expect(hasSeenGuide()).resolves.toBe(false);
    });

    it('returns false when loading the profile fails', async () => {
      getTestTaker.mockRejectedValue(new Error('network'));
      await expect(hasSeenGuide()).resolves.toBe(false);
    });

    it('is also available through the deprecated hasSeenOnboarding alias', async () => {
      getTestTaker.mockResolvedValue(profile({ preferences: { hasSeenGuide: true } }));
      await expect(hasSeenOnboarding()).resolves.toBe(true);
    });
  });
});
