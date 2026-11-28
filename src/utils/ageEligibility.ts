import { ApiError } from '@services/apiClient';
import { getEnv } from '../config/env';

export const DEFAULT_MIN_TEST_TAKER_AGE_YEARS = 18;
export const UNDER_MINIMUM_AGE_CODE = 'UNDER_MINIMUM_AGE';

/**
 * Parse the configured minimum test taker age in years, falling back to 18
 * when unset or not a positive integer.
 */
export function resolveMinTestTakerAgeYears(rawValue?: string): number {
  if (rawValue !== undefined && rawValue.trim() !== '') {
    const parsed = Number(rawValue);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_MIN_TEST_TAKER_AGE_YEARS;
}

/**
 * Configurable minimum age required to register and take the test.
 */
export const MIN_TEST_TAKER_AGE_YEARS: number = resolveMinTestTakerAgeYears(
  getEnv().VITE_MIN_TEST_TAKER_AGE_YEARS
);

interface ParsedIsoDate {
  year: number;
  month: number;
  day: number;
}

function parseIsoDate(dateOfBirth: string): ParsedIsoDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  // Reject impossible calendar dates (e.g., 2025-02-29) that Date() would roll over.
  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Calculate completed age in years on the local calendar date,
 * or return null for invalid or future dates.
 */
export function calculateAgeYears(
  dateOfBirth: string,
  referenceDate: Date = new Date()
): number | null {
  const parsed = parseIsoDate(dateOfBirth);
  if (!parsed) {
    return null;
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const refDay = referenceDate.getDate();

  if (
    parsed.year > refYear ||
    (parsed.year === refYear && parsed.month > refMonth) ||
    (parsed.year === refYear && parsed.month === refMonth && parsed.day > refDay)
  ) {
    return null;
  }

  let age = refYear - parsed.year;
  const birthdayHasPassed =
    refMonth > parsed.month || (refMonth === parsed.month && refDay >= parsed.day);
  if (!birthdayHasPassed) {
    age -= 1;
  }

  return age;
}

/**
 * Return true when a valid non-future date of birth is below the minimum age.
 */
export function isBelowMinimumAge(
  dateOfBirth: string,
  minAgeYears: number = MIN_TEST_TAKER_AGE_YEARS,
  referenceDate: Date = new Date()
): boolean {
  const age = calculateAgeYears(dateOfBirth, referenceDate);
  return age !== null && age < minAgeYears;
}

export function buildMinimumAgeMessage(minAgeYears: number = MIN_TEST_TAKER_AGE_YEARS): string {
  return `You must be at least ${minAgeYears} years old to create an account and take the IDP English Test.`;
}

export function buildUnderageGuardianNotice(
  minAgeYears: number = MIN_TEST_TAKER_AGE_YEARS
): string {
  return `You must be at least ${minAgeYears} years old to register independently. Parent or guardian details are required below to continue.`;
}

/**
 * Validate date of birth presence, ISO calendar validity, and non-future date
 * without applying minimum-age rejection.
 */
export function validateDateOfBirthValue(
  dateOfBirth: string,
  referenceDate: Date = new Date()
): string | null {
  if (!dateOfBirth.trim()) {
    return 'Enter your date of birth to continue.';
  }

  const age = calculateAgeYears(dateOfBirth, referenceDate);
  if (age === null) {
    return 'Enter a valid date of birth.';
  }

  return null;
}

/**
 * Validate a test taker's date of birth against required presence, calendar validity,
 * non-future date, and minimum age eligibility (unless guardian details accompany an underage signup).
 */
export function validateTestTakerDateOfBirth(
  dateOfBirth: string,
  minAgeYears: number = MIN_TEST_TAKER_AGE_YEARS,
  referenceDate: Date = new Date(),
  hasGuardian = false
): string | null {
  const formatError = validateDateOfBirthValue(dateOfBirth, referenceDate);
  if (formatError) {
    return formatError;
  }

  if (!hasGuardian && isBelowMinimumAge(dateOfBirth, minAgeYears, referenceDate)) {
    return buildMinimumAgeMessage(minAgeYears);
  }

  return null;
}

/**
 * Validate a parent/guardian's date of birth (required, valid non-future calendar date,
 * and at least the configured minimum age).
 */
export function validateGuardianDateOfBirth(
  dateOfBirth: string,
  minAgeYears: number = MIN_TEST_TAKER_AGE_YEARS,
  referenceDate: Date = new Date()
): string | null {
  if (!dateOfBirth.trim()) {
    return 'Enter the parent or guardian date of birth to continue.';
  }

  if (validateDateOfBirthValue(dateOfBirth, referenceDate)) {
    return 'Please enter a valid date of birth for the parent or guardian.';
  }

  if (isBelowMinimumAge(dateOfBirth, minAgeYears, referenceDate)) {
    return `The parent or guardian must be at least ${minAgeYears} years old.`;
  }

  return null;
}

/**
 * Detect whether an error returned from an API call represents UNDER_MINIMUM_AGE.
 */
export function isUnderMinimumAgeError(error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.code === UNDER_MINIMUM_AGE_CODE) {
      return true;
    }
    const details =
      typeof error.details === 'object' && error.details !== null
        ? (error.details as Record<string, unknown>)
        : undefined;
    return details?.code === UNDER_MINIMUM_AGE_CODE;
  }

  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    if (obj.code === UNDER_MINIMUM_AGE_CODE) {
      return true;
    }
    const details =
      typeof obj.details === 'object' && obj.details !== null
        ? (obj.details as Record<string, unknown>)
        : undefined;
    return details?.code === UNDER_MINIMUM_AGE_CODE;
  }

  return false;
}

/**
 * Map registration / profile creation API errors into safe user-facing messages,
 * ensuring UNDER_MINIMUM_AGE always surfaces a clear minimum-age explanation.
 */
export function mapTestTakerRegistrationError(
  error: unknown,
  fallbackMessage: string,
  minAgeYears: number = MIN_TEST_TAKER_AGE_YEARS
): string {
  if (isUnderMinimumAgeError(error)) {
    return buildMinimumAgeMessage(minAgeYears);
  }

  if (error instanceof ApiError) {
    return fallbackMessage;
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return fallbackMessage;
}
