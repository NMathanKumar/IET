import {
  CHECK_IN_STORAGE_KEY,
  isCheckInComplete,
  completeCheckIn,
  clearCheckIn,
} from '@utils/checkIn';

describe('checkIn storage flag', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is not complete by default', () => {
    expect(isCheckInComplete()).toBe(false);
  });

  it('marks check-in complete and clears it again', () => {
    completeCheckIn();
    expect(localStorage.getItem(CHECK_IN_STORAGE_KEY)).toBe('true');
    expect(isCheckInComplete()).toBe(true);

    clearCheckIn();
    expect(localStorage.getItem(CHECK_IN_STORAGE_KEY)).toBeNull();
    expect(isCheckInComplete()).toBe(false);
  });

  it('only treats the exact value "true" as complete', () => {
    localStorage.setItem(CHECK_IN_STORAGE_KEY, 'yes');
    expect(isCheckInComplete()).toBe(false);
  });

  it('fails safely when localStorage is unavailable', () => {
    const failure = () => {
      throw new Error('storage disabled');
    };
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(failure);
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(failure);
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(failure);

    expect(isCheckInComplete()).toBe(false);
    expect(() => completeCheckIn()).not.toThrow();
    expect(() => clearCheckIn()).not.toThrow();
  });
});
