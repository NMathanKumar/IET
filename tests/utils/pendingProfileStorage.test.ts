import {
  setPendingProfile,
  getPendingProfile,
  clearPendingProfile,
  hasPendingProfile,
  type PendingProfileData,
} from '@utils/pendingProfileStorage';

const STORAGE_KEY = '__IDP_PENDING_PROFILE_DATA__';

const PROFILE: PendingProfileData = {
  firstName: 'Agnes',
  lastName: 'Lee',
  dateOfBirth: '2010-02-03',
  gender: '',
  termsAccepted: true,
  termsVersion: '1.0',
  guardian: {
    firstName: 'Grace',
    lastName: 'Lee',
    dateOfBirth: '1975-06-01',
    email: 'guardian@example.com',
    relationship: 'parent',
    termsAccepted: true,
  },
};

describe('pendingProfileStorage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('stores and retrieves the pending profile', () => {
    setPendingProfile(PROFILE);
    expect(hasPendingProfile()).toBe(true);
    expect(getPendingProfile()).toEqual(PROFILE);
  });

  it('never stores a password, even if one is passed', () => {
    setPendingProfile({ ...PROFILE, password: 'Secret123456' } as PendingProfileData);
    const raw = sessionStorage.getItem(STORAGE_KEY) ?? '';
    expect(raw).not.toContain('Secret123456');
    expect(JSON.parse(raw)).not.toHaveProperty('password');
  });

  it('returns null when nothing is stored', () => {
    expect(getPendingProfile()).toBeNull();
    expect(hasPendingProfile()).toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });

  it('returns null when the stored value is not valid JSON', () => {
    sessionStorage.setItem(STORAGE_KEY, '{not json');
    expect(getPendingProfile()).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it('clears the pending profile', () => {
    setPendingProfile(PROFILE);
    clearPendingProfile();
    expect(hasPendingProfile()).toBe(false);
    expect(getPendingProfile()).toBeNull();
  });

  describe('when sessionStorage is unavailable', () => {
    const failure = () => {
      throw new Error('storage disabled');
    };

    it('logs instead of throwing on write', () => {
      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(failure);
      expect(() => setPendingProfile(PROFILE)).not.toThrow();
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to store profile'),
        expect.any(Error)
      );
    });

    it('returns null and false on read', () => {
      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(failure);
      expect(getPendingProfile()).toBeNull();
      expect(hasPendingProfile()).toBe(false);
    });

    it('logs instead of throwing on clear', () => {
      jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(failure);
      expect(() => clearPendingProfile()).not.toThrow();
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to clear profile'),
        expect.any(Error)
      );
    });
  });
});
