import { ApiError } from '@services/apiClient';
import {
  DEFAULT_MIN_TEST_TAKER_AGE_YEARS,
  MIN_TEST_TAKER_AGE_YEARS,
  UNDER_MINIMUM_AGE_CODE,
  buildUnderageGuardianNotice,
  calculateAgeYears,
  isBelowMinimumAge,
  isUnderMinimumAgeError,
  mapTestTakerRegistrationError,
  resolveMinTestTakerAgeYears,
  validateDateOfBirthValue,
  validateGuardianDateOfBirth,
  validateTestTakerDateOfBirth,
} from '@utils/ageEligibility';

describe('ageEligibility', () => {
  const originalEnvValue = process.env.VITE_MIN_TEST_TAKER_AGE_YEARS;

  afterEach(() => {
    if (originalEnvValue === undefined) {
      delete process.env.VITE_MIN_TEST_TAKER_AGE_YEARS;
    } else {
      process.env.VITE_MIN_TEST_TAKER_AGE_YEARS = originalEnvValue;
    }
    jest.resetModules();
  });

  describe('MIN_TEST_TAKER_AGE_YEARS configuration', () => {
    it('defaults to 18 when unset or invalid', () => {
      expect(DEFAULT_MIN_TEST_TAKER_AGE_YEARS).toBe(18);
      expect(MIN_TEST_TAKER_AGE_YEARS).toBe(18);
      expect(resolveMinTestTakerAgeYears(undefined)).toBe(18);
      expect(resolveMinTestTakerAgeYears('')).toBe(18);
      expect(resolveMinTestTakerAgeYears('0')).toBe(18);
      expect(resolveMinTestTakerAgeYears('-4')).toBe(18);
      expect(resolveMinTestTakerAgeYears('18.5')).toBe(18);
      expect(resolveMinTestTakerAgeYears('abc')).toBe(18);
    });

    it('parses a valid positive integer override', () => {
      expect(resolveMinTestTakerAgeYears('21')).toBe(21);
      expect(resolveMinTestTakerAgeYears(' 19 ')).toBe(19);
    });

    it('reads VITE_MIN_TEST_TAKER_AGE_YEARS when module loads', async () => {
      process.env.VITE_MIN_TEST_TAKER_AGE_YEARS = '21';
      jest.resetModules();
      const reloaded = await import('@utils/ageEligibility');
      expect(reloaded.MIN_TEST_TAKER_AGE_YEARS).toBe(21);
    });
  });

  describe('calculateAgeYears and isBelowMinimumAge', () => {
    const refDate = new Date(2026, 10, 27); // 2026-11-27

    it('calculates exact boundary ages accurately', () => {
      expect(calculateAgeYears('2008-11-27', refDate)).toBe(18);
      expect(calculateAgeYears('2008-11-28', refDate)).toBe(17);
      expect(isBelowMinimumAge('2008-11-27', 18, refDate)).toBe(false);
      expect(isBelowMinimumAge('2008-11-28', 18, refDate)).toBe(true);
    });

    it('handles leap-year birthdays on Feb 29 accurately', () => {
      expect(calculateAgeYears('2008-02-29', new Date(2026, 1, 28))).toBe(17);
      expect(calculateAgeYears('2008-02-29', new Date(2026, 2, 1))).toBe(18);
      expect(isBelowMinimumAge('2008-02-29', 18, new Date(2026, 1, 28))).toBe(true);
      expect(isBelowMinimumAge('2008-02-29', 18, new Date(2026, 2, 1))).toBe(false);
    });

    it('returns null for malformed, impossible, or future dates', () => {
      expect(calculateAgeYears('not-a-date', refDate)).toBeNull();
      expect(calculateAgeYears('2025-02-29', refDate)).toBeNull();
      expect(calculateAgeYears('2020-04-31', refDate)).toBeNull();
      expect(calculateAgeYears('2026-11-28', refDate)).toBeNull();
      expect(isBelowMinimumAge('not-a-date', 18, refDate)).toBe(false);
    });
  });

  describe('validateTestTakerDateOfBirth', () => {
    const refDate = new Date(2026, 10, 27);

    it('requires a date of birth', () => {
      expect(validateTestTakerDateOfBirth('', 18, refDate)).toBe(
        'Enter your date of birth to continue.'
      );
    });

    it('rejects invalid or future dates', () => {
      expect(validateTestTakerDateOfBirth('2025-02-29', 18, refDate)).toBe(
        'Enter a valid date of birth.'
      );
      expect(validateTestTakerDateOfBirth('2026-12-01', 18, refDate)).toBe(
        'Enter a valid date of birth.'
      );
    });

    it('rejects users under the configured minimum age without guardian and allows when guardian is provided', () => {
      expect(validateTestTakerDateOfBirth('2008-11-28', 18, refDate)).toBe(
        'You must be at least 18 years old to create an account and take the IDP English Test.'
      );
      expect(validateTestTakerDateOfBirth('2008-11-28', 18, refDate, true)).toBeNull();
      expect(validateTestTakerDateOfBirth('2008-11-27', 18, refDate)).toBeNull();
      expect(validateTestTakerDateOfBirth('2006-01-01', 21, refDate)).toBe(
        'You must be at least 21 years old to create an account and take the IDP English Test.'
      );
      expect(validateTestTakerDateOfBirth('2005-11-27', 21, refDate)).toBeNull();
      expect(validateDateOfBirthValue('2008-11-28', refDate)).toBeNull();
      expect(buildUnderageGuardianNotice(18)).toContain('at least 18 years old');
    });

    it('validates guardian date of birth as required, non-future, and adult', () => {
      expect(validateGuardianDateOfBirth('', 18, refDate)).toBe(
        'Enter the parent or guardian date of birth to continue.'
      );
      expect(validateGuardianDateOfBirth('2025-02-29', 18, refDate)).toBe(
        'Please enter a valid date of birth for the parent or guardian.'
      );
      expect(validateGuardianDateOfBirth('2026-12-01', 18, refDate)).toBe(
        'Please enter a valid date of birth for the parent or guardian.'
      );
      expect(validateGuardianDateOfBirth('2008-11-28', 18, refDate)).toBe(
        'The parent or guardian must be at least 18 years old.'
      );
      expect(validateGuardianDateOfBirth('2008-11-27', 18, refDate)).toBeNull();
      expect(validateGuardianDateOfBirth('2006-01-01', 21, refDate)).toBe(
        'The parent or guardian must be at least 21 years old.'
      );
    });
  });

  describe('UNDER_MINIMUM_AGE error detection and mapping', () => {
    it('detects UNDER_MINIMUM_AGE from ApiError.code or details', () => {
      const apiErr = new ApiError(422, 'Unprocessable Entity', 'Under age', {
        code: UNDER_MINIMUM_AGE_CODE,
      });
      expect(isUnderMinimumAgeError(apiErr)).toBe(true);
      expect(isUnderMinimumAgeError({ code: UNDER_MINIMUM_AGE_CODE })).toBe(true);
      expect(isUnderMinimumAgeError({ details: { code: UNDER_MINIMUM_AGE_CODE } })).toBe(true);
      expect(isUnderMinimumAgeError(new Error('Other error'))).toBe(false);
    });

    it('maps UNDER_MINIMUM_AGE to a user-friendly minimum-age message', () => {
      const apiErr = new ApiError(422, 'Unprocessable Entity', 'Raw backend text', {
        code: UNDER_MINIMUM_AGE_CODE,
      });
      expect(mapTestTakerRegistrationError(apiErr, 'Fallback')).toBe(
        'You must be at least 18 years old to create an account and take the IDP English Test.'
      );
    });

    it('falls back safely for non-age ApiErrors and uses Error messages otherwise', () => {
      const serverErr = new ApiError(500, 'Internal Server Error', 'SQL failed');
      expect(mapTestTakerRegistrationError(serverErr, 'Could not save profile.')).toBe(
        'Could not save profile.'
      );
      expect(
        mapTestTakerRegistrationError(new Error('An account with this email already exists.'), 'Fallback')
      ).toBe('An account with this email already exists.');
      expect(mapTestTakerRegistrationError('unknown', 'Fallback')).toBe('Fallback');
    });
  });
});
