/**
 * Test check-in completion flag, stored per enrolment.
 *
 * Only a boolean is stored — no photos or personal details are persisted.
 * TODO: replace with the backend check-in status once an API is available.
 */
export const CHECK_IN_STORAGE_KEY = 'idp-test-check-in-complete';

const keyFor = (enrolmentId: string) => `${CHECK_IN_STORAGE_KEY}:${enrolmentId}`;

export function isCheckInComplete(enrolmentId: string): boolean {
  try {
    return window.localStorage.getItem(keyFor(enrolmentId)) === 'true';
  } catch {
    return false;
  }
}

export function completeCheckIn(enrolmentId: string): void {
  try {
    window.localStorage.setItem(keyFor(enrolmentId), 'true');
  } catch {
    // Storage unavailable: the dashboard will show the step as not done.
  }
}

const ACTIVE_ENROLMENT_KEY = 'idp-test-check-in-enrolment';

/** Remember which enrolment the user is checking in for (survives the Back links). */
export function startCheckIn(enrolmentId: string): void {
  try {
    window.sessionStorage.setItem(ACTIVE_ENROLMENT_KEY, enrolmentId);
  } catch {
    // Storage unavailable: check-in cannot be recorded for an enrolment.
  }
}

/** The enrolment the current check-in belongs to, or null if check-in was not started properly. */
export function getCheckInEnrolment(): string | null {
  try {
    return window.sessionStorage.getItem(ACTIVE_ENROLMENT_KEY);
  } catch {
    return null;
  }
}

export function clearCheckIn(enrolmentId: string): void {
  try {
    window.localStorage.removeItem(keyFor(enrolmentId));
  } catch {
    // Silently fail if storage is unavailable
  }
}
