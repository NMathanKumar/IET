import {
  CHECK_IN_STORAGE_KEY,
  isCheckInComplete,
  completeCheckIn,
  clearCheckIn,
} from '@utils/checkIn';

// The flag is stored per enrolment.
const ENROLMENT_ID = 'enrolment-1';
const STORAGE_KEY = `${CHECK_IN_STORAGE_KEY}:${ENROLMENT_ID}`;

describe('checkIn storage flag', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is not complete by default', () => {
    expect(isCheckInComplete(ENROLMENT_ID)).toBe(false);
  });

  it('marks check-in complete and clears it again', () => {
    completeCheckIn(ENROLMENT_ID);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('true');
    expect(isCheckInComplete(ENROLMENT_ID)).toBe(true);

    clearCheckIn(ENROLMENT_ID);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(isCheckInComplete(ENROLMENT_ID)).toBe(false);
  });

  it('only treats the exact value "true" as complete', () => {
    localStorage.setItem(STORAGE_KEY, 'yes');
    expect(isCheckInComplete(ENROLMENT_ID)).toBe(false);
  });

  it('fails safely when localStorage is unavailable', () => {
    const failure = () => {
      throw new Error('storage disabled');
    };
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(failure);
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(failure);
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(failure);

    expect(isCheckInComplete(ENROLMENT_ID)).toBe(false);
    expect(() => completeCheckIn(ENROLMENT_ID)).not.toThrow();
    expect(() => clearCheckIn(ENROLMENT_ID)).not.toThrow();
  });
});
