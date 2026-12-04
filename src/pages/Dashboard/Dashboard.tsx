import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@hooks/useAuth';
import { Fragment, useEffect, useRef, useState } from 'react';
import { hasSeenGuide, markGuideSeen } from '@utils/onboarding';
import { isCheckInComplete as isLocalCheckInComplete, startCheckIn } from '@utils/checkIn';
import { EnrolmentService } from '@services';
import type { TestTakerResponse, Enrolment } from '@services/enrolment';
import AppIcon from '@components/AppIcon';
import { Alert } from '@components/common/Alert';
import { Button } from '@components/common/Button';
import PaymentErrorActions from '@components/PaymentErrorActions';
import PaymentFailureCard from '@components/PaymentFailureCard';
import {
  PENDING_ENROLMENT_KEY,
  buildSupportMailtoHref,
  formatDisplayDate,
  formatDisplayTime,
  formatRemainingDaysLabel,
  getPaymentErrorGuidance,
  getTestWindowStatus,
  isPaymentCompleted,
  isRetryDisabledForError,
  mapPaymentApiError,
  resolveLastAttemptDate,
  resolveSafeExternalTestUrl,
  toCheckoutProduct,
  type PaymentUiError,
} from '@utils/paymentErrors';
import OnboardingModal from '../Onboarding/Onboarding';

// Cards show product.name from the enrolment snapshot (GET /test-takers/v1/me/enrolments);
// this is the fallback when the API sends no name.
const TEST_DISPLAY_NAME = 'IDP English Test';

const QUEUE_ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];

// Expiry warning: shown for the soonest-expiring active test from 7 days left (and still at 3 days left)
const EXPIRY_WARNING_DAYS = 7;
const HIGHLIGHT_DURATION_MS = 2500;

const getTestCardId = (enrolmentId: string) => `test-card-${enrolmentId}`;

/** Day and month only in the user's local timezone, e.g. "27 Nov", for dates inside a sentence. */
function formatDayMonth(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

interface DashboardStepAction {
  to: string;
  label: string;
  external?: boolean;
}

interface DashboardStep {
  number: number;
  title: string;
  description: string;
  done: boolean;
  doneLabel: string;
  lockedHint: string;
  action?: DashboardStepAction;
  secondaryAction?: { to: string; label: string };
}

interface LaunchPreparationNotice {
  id: string;
  title: string;
  description: string;
}

/** The deadline-ordered active tests: paid, not taken, and not expired or invalid. */
function getActiveEnrolmentsByDeadline(
  enrolments: Enrolment[],
  now: Date = new Date()
): Enrolment[] {
  return enrolments
    .map((enrolment) => ({
      enrolment,
      window: getTestWindowStatus(enrolment.testWindow, enrolment.status, now),
    }))
    .filter(
      ({ enrolment, window }) =>
        isPaymentCompleted(enrolment) &&
        enrolment.status !== 'COMPLETED' &&
        !window.isExpired &&
        !window.hasInvalidOrMissingExpiry
    )
    .sort((a, b) => {
      // Opened deadlines sort soonest-first; paid tests awaiting testWindow sort after them.
      const closeA = a.window.closeDate?.getTime() ?? Number.POSITIVE_INFINITY;
      const closeB = b.window.closeDate?.getTime() ?? Number.POSITIVE_INFINITY;
      if (closeA !== closeB) {
        return closeA < closeB ? -1 : 1;
      }
      const anchorA =
        Date.parse(a.enrolment.enrolmentDateTime) ||
        Date.parse(a.enrolment.payment?.receivedOn ?? '') ||
        0;
      const anchorB =
        Date.parse(b.enrolment.enrolmentDateTime) ||
        Date.parse(b.enrolment.payment?.receivedOn ?? '') ||
        0;
      return anchorA - anchorB;
    })
    .map(({ enrolment }) => enrolment);
}

export default function Dashboard() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<TestTakerResponse | null>(null);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [_profileLoading, _setProfileLoading] = useState(false);
  const [_profileError, _setProfileError] = useState<string | null>(null);
  const [enrolmentsLoading, setEnrolmentsLoading] = useState(true);
  const [enrolmentsError, setEnrolmentsError] = useState<PaymentUiError | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingLoading, setOnboardingLoading] = useState(true);
  const [pendingRecoveryErrors, setPendingRecoveryErrors] = useState<
    Record<string, PaymentUiError>
  >({});
  const [accountLimitReached, setAccountLimitReached] = useState(false);
  const [paidRecoveryBanner, setPaidRecoveryBanner] = useState<string | null>(null);
  const [activeRecoveryId, setActiveRecoveryId] = useState<string | null>(null);
  // Secondary active tests whose steps the user expanded with "View steps"
  const [expandedTestIds, setExpandedTestIds] = useState<string[]>([]);

  // Card highlighted after "Go to this test" in the expiry warning
  const [highlightedTestId, setHighlightedTestId] = useState<string | null>(null);
  const [lastPendingErrorEnrolmentId, setLastPendingErrorEnrolmentId] = useState<string | null>(
    null
  );
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enrolmentsErrorRef = useRef<HTMLDivElement>(null);
  const paidBannerRef = useRef<HTMLDivElement>(null);
  const pendingErrorRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingInFlightRef = useRef<Set<string>>(new Set());
  const refetchInFlightRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    };
  }, []);

  const isOnboardingOpen = showOnboarding && !onboardingLoading;

  useEffect(() => {
    if (enrolmentsError && !isOnboardingOpen) {
      enrolmentsErrorRef.current?.focus();
    } else if (paidRecoveryBanner && !isOnboardingOpen) {
      paidBannerRef.current?.focus();
    } else if (
      lastPendingErrorEnrolmentId &&
      pendingRecoveryErrors[lastPendingErrorEnrolmentId] &&
      !isOnboardingOpen
    ) {
      pendingErrorRefs.current.get(lastPendingErrorEnrolmentId)?.focus();
      setLastPendingErrorEnrolmentId(null);
    }
  }, [
    enrolmentsError,
    paidRecoveryBanner,
    lastPendingErrorEnrolmentId,
    pendingRecoveryErrors,
    isOnboardingOpen,
  ]);

  const goToTestCard = (enrolmentId: string) => {
    const card = document.getElementById(getTestCardId(enrolmentId));
    card?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    card?.focus({ preventScroll: true });

    setHighlightedTestId(enrolmentId);
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    highlightTimeoutRef.current = setTimeout(
      () => setHighlightedTestId(null),
      HIGHLIGHT_DURATION_MS
    );
  };

  const toggleTestSteps = (enrolmentId: string) => {
    setExpandedTestIds((prev) =>
      prev.includes(enrolmentId) ? prev.filter((id) => id !== enrolmentId) : [...prev, enrolmentId]
    );
  };

  const refetchEnrolments = async () => {
    if (refetchInFlightRef.current) {
      return;
    }

    refetchInFlightRef.current = true;
    setEnrolmentsLoading(true);
    setEnrolmentsError(null);

    try {
      const data = await EnrolmentService.getEnrolments();
      if (isMountedRef.current) {
        setEnrolments(data || []);
      }
    } catch (error) {
      if (isMountedRef.current) {
        setEnrolmentsError(mapPaymentApiError(error));
        setEnrolments([]);
      }
    } finally {
      refetchInFlightRef.current = false;
      if (isMountedRef.current) {
        setEnrolmentsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!isLoading && !user) {
      navigate('/signin', { replace: true });
    }
  }, [user, isLoading, navigate]);

  useEffect(() => {
    const loadProfile = async () => {
      if (!user || isLoading) {
        return;
      }

      _setProfileLoading(true);
      _setProfileError(null);

      try {
        const testTakerProfile = await EnrolmentService.getTestTaker();
        setProfile(testTakerProfile || null);
      } catch (error) {
        _setProfileError(error instanceof Error ? error.message : 'Failed to load profile');
      } finally {
        _setProfileLoading(false);
      }
    };

    loadProfile();
  }, [user, isLoading]);

  // Load enrolments when user is authenticated
  useEffect(() => {
    const loadEnrolments = async () => {
      if (!user || isLoading) {
        return;
      }

      setEnrolmentsLoading(true);
      setEnrolmentsError(null);

      try {
        const data = await EnrolmentService.getEnrolments();
        setEnrolments(data || []);
      } catch (error) {
        setEnrolmentsError(mapPaymentApiError(error));
        setEnrolments([]);
      } finally {
        setEnrolmentsLoading(false);
      }
    };

    loadEnrolments();
  }, [user, isLoading]);

  // Check if onboarding should be shown when profile is loaded
  useEffect(() => {
    const checkOnboarding = async () => {
      // Skip if user not authenticated or auth is still loading
      if (!user || isLoading) {
        return;
      }

      try {
        const seen = await hasSeenGuide();
        setShowOnboarding(!seen);
      } catch (error) {
        setShowOnboarding(true);
      } finally {
        setOnboardingLoading(false);
      }
    };

    checkOnboarding();
    // Run when profile state changes (loaded, failed, or remains null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const handleAlreadyPaidRecovery = async (enrolmentId: string): Promise<boolean> => {
    if (sessionStorage.getItem(PENDING_ENROLMENT_KEY) === enrolmentId) {
      sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
    }

    try {
      const refreshed = (await EnrolmentService.getEnrolments()) || [];
      if (!isMountedRef.current) {
        return false;
      }

      setEnrolments(refreshed);
      const refreshedEnrolment = refreshed.find((e) => e.id === enrolmentId);
      if (refreshedEnrolment && isPaymentCompleted(refreshedEnrolment)) {
        setPendingRecoveryErrors((prev) => {
          const next = { ...prev };
          delete next[enrolmentId];
          return next;
        });
        setPaidRecoveryBanner(
          'Your payment for this test has already been confirmed. No duplicate charge or new enrolment was created.'
        );
        return true;
      }
    } catch {
      if (!isMountedRef.current) {
        return false;
      }
    }

    return false;
  };

  const handlePendingAction = async (enrolment: Enrolment) => {
    if (
      pendingInFlightRef.current.has(enrolment.id) ||
      activeRecoveryId === enrolment.id ||
      accountLimitReached ||
      isRetryDisabledForError(pendingRecoveryErrors[enrolment.id])
    ) {
      return;
    }

    pendingInFlightRef.current.add(enrolment.id);
    setActiveRecoveryId(enrolment.id);
    setLastPendingErrorEnrolmentId((current) => (current === enrolment.id ? null : current));
    setPendingRecoveryErrors((prev) => {
      const next = { ...prev };
      delete next[enrolment.id];
      return next;
    });

    try {
      const session = await EnrolmentService.createPaymentSession(enrolment.id);
      if (!isMountedRef.current) {
        return;
      }

      if (!session?.clientSecret || !session?.publishableKey) {
        setPendingRecoveryErrors((prev) => ({
          ...prev,
          [enrolment.id]: mapPaymentApiError(null),
        }));
        setLastPendingErrorEnrolmentId(enrolment.id);
        return;
      }

      const targetEnrolmentId = session.enrolmentId || enrolment.id;
      sessionStorage.setItem(PENDING_ENROLMENT_KEY, targetEnrolmentId);
      navigate('/checkout', {
        state: {
          enrolmentId: targetEnrolmentId,
          paymentSession: session,
          product: toCheckoutProduct(enrolment.product, enrolment.payment),
          isRecovery: true,
        },
      });
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }

      const mapped = mapPaymentApiError(err);
      if (mapped.kind === 'already-paid') {
        const confirmed = await handleAlreadyPaidRecovery(enrolment.id);
        if (confirmed || !isMountedRef.current) {
          return;
        }
      }
      if (mapped.kind === 'purchase-limit') {
        setAccountLimitReached(true);
      }

      setPendingRecoveryErrors((prev) => ({
        ...prev,
        [enrolment.id]: mapped,
      }));
      setLastPendingErrorEnrolmentId(enrolment.id);
    } finally {
      pendingInFlightRef.current.delete(enrolment.id);
      if (isMountedRef.current) {
        setActiveRecoveryId((current) => (current === enrolment.id ? null : current));
      }
    }
  };

  // Don't render if no user (will redirect via effect)
  if (!user) {
    return null;
  }

  // Show loading skeleton while enrolments are being fetched
  if (enrolmentsLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="max-w-[900px] mx-auto pb-12"
      >
        <span className="sr-only">Loading your dashboard...</span>
        {/* Welcome Section Skeleton */}
        <div aria-hidden="true" className="mb-8">
          <div className="h-8 bg-surface-light rounded-lg mb-2 w-48"></div>
          <div className="h-4 bg-surface-light rounded-lg w-96"></div>
        </div>

        {/* Enrolments Skeleton */}
        <div aria-hidden="true" className="flex flex-col gap-3 mb-5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border-2 border-border-alt p-5 md:p-7 flex items-start md:items-center gap-4 md:gap-6"
            >
              <div className="w-11 h-11 rounded-xl bg-surface-light flex-shrink-0"></div>
              <div className="flex-1 w-full">
                <div className="h-5 bg-surface-light rounded-lg mb-2 w-40"></div>
                <div className="h-4 bg-surface-light rounded-lg mb-2 w-32"></div>
                <div className="h-3 bg-surface-light rounded-lg w-56"></div>
              </div>
              <div className="h-10 bg-surface-light rounded-2xl w-24 flex-shrink-0"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Determine if user is new (no enrolments)
  const isNewUser = enrolments.length === 0;

  // Use one evaluation timestamp across this render so card state and sorting agree at boundary ms.
  const renderNow = new Date();

  // Active tests first, soonest deadline first; taken, expired and payment-state cards keep the API order below.
  const activeEnrolments = getActiveEnrolmentsByDeadline(enrolments, renderNow);
  const activeEnrolmentIds = activeEnrolments.map((enrolment) => enrolment.id);
  const orderedEnrolments = [
    ...activeEnrolments,
    ...enrolments.filter((enrolment) => !activeEnrolmentIds.includes(enrolment.id)),
  ];
  const activeTestCount = activeEnrolments.length;
  const otherActiveCount = activeTestCount - 1;

  // The ID check counts for every test of the account. There is no account-level API field yet,
  // so this reuses the existing per-enrolment signals (CONFIRMED status or the check-in flag).
  // TODO: read the account's identity verification status from the API once it exists.
  const isAccountIdVerified = enrolments.some(
    (enrolment) =>
      isPaymentCompleted(enrolment) &&
      (enrolment.status === 'CONFIRMED' || isLocalCheckInComplete(enrolment.id))
  );

  // Expiry warning for the soonest-expiring active test only (taken, expired and unpaid tests are never active).
  // Uses enrolmentDateTime and testWindow.closesOn from GET /test-takers/v1/me/enrolments.
  // TODO: hide for tests in progress or awaiting results once the API has those states.
  const warningEnrolment = activeEnrolments[0];
  const warningWindow = warningEnrolment
    ? getTestWindowStatus(warningEnrolment.testWindow, warningEnrolment.status, renderNow)
    : null;
  const warningPurchaseDayMonth = warningEnrolment
    ? formatDayMonth(warningEnrolment.enrolmentDateTime) ??
      formatDayMonth(warningEnrolment.payment?.receivedOn)
    : null;
  const showExpiryWarning =
    !!warningEnrolment &&
    !!warningWindow?.isOpened &&
    !!warningWindow.closeDate &&
    !warningWindow.isExpired &&
    warningWindow.daysLeft <= EXPIRY_WARNING_DAYS;
  const nextActiveEnrolment = activeEnrolments[1];
  const nextActiveWindow = nextActiveEnrolment
    ? getTestWindowStatus(
        nextActiveEnrolment.testWindow,
        nextActiveEnrolment.status,
        renderNow
      )
    : null;
  const otherTestCloseLabel =
    nextActiveWindow?.isOpened && nextActiveWindow.closeDate
      ? formatDayMonth(nextActiveWindow.closeDate)
      : null;

  const renderStepTracker = (
    enrolmentId: string,
    steps: DashboardStep[],
    activeStep: number,
    trackerId?: string,
    launchPreparationNotice?: LaunchPreparationNotice
  ) => (
    <div id={trackerId}>
      {launchPreparationNotice && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5 p-4 mt-5 bg-surface-light border border-border-default rounded-md">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-text-primary mb-1">
              {launchPreparationNotice.title}
            </p>
            <p id={launchPreparationNotice.id} className="text-xs text-text-secondary mb-0">
              {launchPreparationNotice.description}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="medium"
            aria-describedby={launchPreparationNotice.id}
            className="shrink-0 whitespace-nowrap self-start sm:self-center"
            onClick={() => void refetchEnrolments()}
          >
            Refresh status
          </Button>
        </div>
      )}
      <ol className="list-none m-0 p-0 pt-6">
        {steps.map((step, index) => {
          const isActive = activeStep === step.number;
          const isLast = index === steps.length - 1;
          const badgeClass = step.done
            ? 'bg-surface-success-light border-success text-success'
            : isActive
              ? 'bg-brand-primary border-brand-primary text-white'
              : 'bg-white border-border-default text-text-secondary';

          return (
            <li
              key={step.number}
              className={`relative flex items-start gap-4 ${isLast ? '' : 'pb-7'}`}
            >
              <span
                className={`flex items-center justify-center size-9 shrink-0 rounded-full border text-sm font-semibold leading-5 ${badgeClass}`}
              >
                {step.done ? (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-label={step.doneLabel ? undefined : 'Completed'}
                    aria-hidden={step.doneLabel ? true : undefined}
                  >
                    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                  </svg>
                ) : (
                  step.number
                )}
              </span>

              {/* Connector line to next step */}
              {!isLast && (
                <span
                  className="absolute left-4.5 top-10 bottom-1 w-px bg-border-subtle"
                  aria-hidden="true"
                />
              )}

              <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-5">
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-text-primary leading-6">
                    {step.title}
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed pt-1">
                    {step.description}
                  </p>
                </div>

                {isActive &&
                  step.action &&
                  (step.action.external ? (
                    <a
                      href={step.action.to}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 min-h-11 px-5 py-3 rounded-lg bg-brand-primary text-white text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 transition-colors hover:bg-brand-primary-hover"
                    >
                      {step.action.label}
                      <span className="sr-only"> (opens in a new tab)</span>
                      <span aria-hidden="true"> →</span>
                    </a>
                  ) : (
                    <Link
                      to={step.action.to}
                      onClick={step.number === 1 ? () => startCheckIn(enrolmentId) : undefined}
                      className="inline-flex items-center justify-center min-h-11 px-5 py-3 rounded-lg bg-brand-primary text-white text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 transition-colors hover:bg-brand-primary-hover"
                    >
                      {step.action.label}
                    </Link>
                  ))}
                {step.done && step.doneLabel && (
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-success leading-5 whitespace-nowrap shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                    </svg>
                    {step.doneLabel}
                  </span>
                )}
                {!isActive && !step.done && step.secondaryAction && (
                  <Link
                    to={step.secondaryAction.to}
                    className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-lg border border-border-default bg-white text-brand-primary text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 hover:border-brand-primary transition-colors"
                  >
                    {step.secondaryAction.label}
                  </Link>
                )}
                {!isActive && !step.done && !step.secondaryAction && step.lockedHint && (
                  <span className="text-sm text-text-secondary leading-5 whitespace-nowrap shrink-0">
                    {step.lockedHint}
                  </span>
                )}
                {step.number === 3 && step.done && (
                  <Link
                    to="/results"
                    className="inline-flex items-center justify-center min-h-11 px-5 py-3 rounded-lg bg-brand-primary text-white text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 transition-colors hover:bg-brand-primary-hover"
                  >
                    View results <span aria-hidden="true">→</span>
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Footer links */}
      <div className="flex items-center gap-2 pt-6 text-sm">
        <a href="#" className="inline-flex items-center min-h-11 font-semibold text-brand-primary-active underline">
          What to expect on test day
        </a>
        <span className="text-text-primary" aria-hidden="true">·</span>
        <a href="#" className="inline-flex items-center min-h-11 font-semibold text-brand-primary-active underline">
          Get help
        </a>
      </div>
    </div>
  );

  // Get first name for greeting (profile takes precedence)
  const firstName = 
    profile?.givenName || 
    (user as any)?.attributes?.given_name ||
    (user as any)?.given_name ||
    '';

  return (
    <>
      <OnboardingModal
        isOpen={showOnboarding && !onboardingLoading}
        onClose={() => setShowOnboarding(false)}
        onExit={markGuideSeen}
      />
      {enrolmentsError ? (() => {
          const enrolmentsErrorGuidance = getPaymentErrorGuidance(enrolmentsError);
          return (
            // ERROR STATE
            <div className="max-w-[900px] mx-auto pb-12">
              <div
                ref={enrolmentsErrorRef}
                role="alert"
                aria-labelledby="dashboard-enrolments-error-heading"
                tabIndex={-1}
                className="bg-surface-error-light border-2 border-surface-error-light rounded-2xl p-6 md:p-8 outline-none"
              >
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-surface-error-light flex items-center justify-center flex-shrink-0 text-brand-red">
                    <svg aria-hidden="true" focusable="false" className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h2 id="dashboard-enrolments-error-heading" className="text-[18px] font-black text-brand-red mb-2">
                      Unable to load your dashboard
                    </h2>
                    <p className={`text-[14px] text-brand-red ${enrolmentsErrorGuidance ? 'mb-2' : 'mb-4'}`}>
                      {enrolmentsError.message}
                    </p>
                    {enrolmentsErrorGuidance && (
                      <p className="text-[13px] text-slate mb-4">{enrolmentsErrorGuidance}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      {!isRetryDisabledForError(enrolmentsError) && (
                        <button
                          type="button"
                          onClick={() => refetchEnrolments()}
                          className="inline-block px-6 py-2 rounded-lg bg-brand-red text-white text-[13px] font-black no-underline hover:bg-brand-red-hover transition"
                        >
                          Try again
                        </button>
                      )}
                      <PaymentErrorActions
                        kind={enrolmentsError.kind}
                        showSupportLink={enrolmentsError.kind === 'duplicate-account'}
                        className="flex flex-wrap items-center gap-3"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })() : isNewUser ? (
          // NEW USER DASHBOARD
          <div className="max-w-[900px] mx-auto pb-12">
            {/* Welcome Section */}
            <div className="text-center mb-8">
              <p className="text-[12px] font-bold uppercase text-brand-primary tracking-widest mb-2">
                Welcome, {firstName}
              </p>
              <h1 className="text-[32px] font-black text-ink mb-2 leading-tight">
                What would you like to do first?
              </h1>
              <p className="text-[14px] text-slate">
                Choose an option to begin your English test journey.
              </p>
            </div>

            {/* Two-Column Options Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              {/* Purchase a test card */}
              <div className="border-2 border-brand-primary/19 bg-surface-brand rounded-2xl p-6 md:p-8">
                <div className="flex justify-center mb-4">
                  <div className="w-12 h-12 rounded-xl bg-white flex items-center justify-center text-brand-primary">
                    <AppIcon name="purchase" size={24} />
                  </div>
                </div>
                <h2 className="text-[18px] font-black text-ink mb-2 text-center">
                  Purchase a test
                </h2>
                <p className="text-[13px] text-slate mb-3 text-center">
                  Ready to prove your English? Purchase your test and complete it online.
                </p>
                <p className="text-[11px] font-semibold text-brand-primary mb-4 text-center">
                  Four skills · Results within 48 hours
                </p>
                <Link
                  to="/book"
                  className="block w-full px-6 py-3 rounded-2xl bg-brand-primary text-white text-[13px] font-black text-center no-underline"
                >
                  Purchase a test →
                </Link>
              </div>

              {/* Practice for free card */}
              <div className="border-2 border-border-default bg-white rounded-2xl p-6 md:p-8">
                <div className="flex justify-center mb-4">
                  <div className="w-12 h-12 rounded-xl bg-surface-light flex items-center justify-center text-brand-primary">
                    <AppIcon name="practice" size={24} />
                  </div>
                </div>
                <h2 className="text-[18px] font-black text-ink mb-2 text-center">
                  Practice for free
                </h2>
                <p className="text-[13px] text-slate mb-3 text-center">
                  Build confidence with practice tasks for Listening, Reading, Speaking and Writing.
                </p>
                <p className="text-[11px] font-semibold text-slate mb-4 text-center">
                  Free practice · Work at your own pace
                </p>
                <Link
                  to="/practice"
                  className="block w-full px-6 py-3 rounded-2xl bg-white text-ink text-[13px] font-black text-center no-underline border-2 border-border-default hover:border-brand-primary transition"
                >
                  Start practising →
                </Link>
              </div>
            </div>
          </div>
        ) : (
          // EXISTING USER DASHBOARD - Map real enrolments
          <div className="max-w-[900px] mx-auto pb-12">
            {/* Welcome Section */}
            <div className="mb-8">
              <h1 className="text-[26px] font-black text-ink mb-1 leading-tight">
                Welcome back, {firstName}
              </h1>
              <p className="text-[14px] text-slate m-0">
                Here&apos;s an overview of your IDP English Test journey.
              </p>
            </div>

            {/* Paid confirmation after 409 refresh */}
            {paidRecoveryBanner && (
              <div ref={paidBannerRef} tabIndex={-1} className="mb-4 outline-none">
                <Alert variant="success" title="Payment already completed" closeable={false}>
                  {paidRecoveryBanner}
                </Alert>
              </div>
            )}

            {/* Expiry warning (soonest-expiring active test, 7 days or fewer left) */}
            {showExpiryWarning && warningEnrolment && warningWindow && (
              <Alert
                variant="warning"
                role="region"
                aria-label="Test expiry notice"
                closeable={false}
                className="mb-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
                  <p className="m-0 flex-1 min-w-0">
                    <strong>
                      {warningPurchaseDayMonth
                        ? `Your test from ${warningPurchaseDayMonth} expires `
                        : 'Your test expires '}
                      {warningWindow.daysLeft === 0
                        ? 'today.'
                        : `in ${warningWindow.daysLeft === 1 ? '1 day' : `${warningWindow.daysLeft} days`}.`}
                    </strong>{' '}
                    Take it by {formatDisplayDate(warningWindow.closeDate)} or it can&apos;t be used.
                    {otherTestCloseLabel &&
                      ` Your other test stays available until ${otherTestCloseLabel}.`}
                  </p>
                  <Button
                    variant="primary"
                    size="medium"
                    className="shrink-0 whitespace-nowrap self-start sm:self-center"
                    onClick={() => goToTestCard(warningEnrolment.id)}
                  >
                    Go to this test
                  </Button>
                </div>
              </Alert>
            )}

            {/* Multi-test info banner (2 or more active tests) */}
            {activeTestCount >= 2 && (
              <Alert variant="info" closeable={false} className="mb-4">
                <p className="m-0">
                  <strong>You have {activeTestCount} tests.</strong> Start with the one that
                  expires first. Your ID check and computer setup count for both, so your second
                  test only needs step 3.
                </p>
              </Alert>
            )}

            {/* Purchased Tests Section - Stepper-based design */}
            <div className="flex flex-col gap-4 mb-6">
              {orderedEnrolments.map((enrolment) => {
                // Position among active tests: 0 = next up (expanded), 1+ = compact cards, -1 = not active
                const activeIndex = activeEnrolmentIds.indexOf(enrolment.id);
                // Treat only payment.status === 'COMPLETED' as proof of payment per backend contract.
                const isPaid = isPaymentCompleted(enrolment);
                const paymentStatus = enrolment.payment?.status;
                const isPaymentPending = !isPaid && paymentStatus === 'PENDING';
                const isPaymentFailed = !isPaid && paymentStatus === 'FAILED';
                const isPaymentExpired = !isPaid && paymentStatus === 'EXPIRED';

                const isCheckInComplete =
                  isPaid &&
                  (enrolment.status === 'CONFIRMED' ||
                    // Check-in has no backend API yet: CheckInIdentity stores a per-enrolment local flag.
                    isLocalCheckInComplete(enrolment.id));
                const testCompleted = isPaid && enrolment.status === 'COMPLETED';

                // Use only the backend-opened testWindow (opened on payment completion per MSP-2774);
                // never invent a start/close date when absent.
                const {
                  closeDate: windowCloseDate,
                  daysLeft,
                  isOpened: isTestWindowOpened,
                  isExpired: isWindowExpired,
                  hasInvalidOrMissingExpiry,
                } = getTestWindowStatus(enrolment.testWindow, enrolment.status, renderNow);

                // Completed enrolments are kept separate from expired untaken enrolments.
                const isTestExpired = isPaid && !testCompleted && isWindowExpired;
                const isExpiryUnavailable = isPaid && !testCompleted && hasInvalidOrMissingExpiry;
                const isPaidAndActive =
                  isPaid && !testCompleted && !isWindowExpired && !hasInvalidOrMissingExpiry;

                // Step completion tracking (step 2 has no backend signal, so it follows test completion).
                // Step 1 counts for every paid test once the account's ID is verified.
                // TODO: step 2 should follow the system check of this computer once that result is available.
                const step1Done = isCheckInComplete || (isPaid && isAccountIdVerified) || testCompleted;
                const step2Done = testCompleted;
                const step3Done = testCompleted;
                const stepsCompleted = [step1Done, step2Done, step3Done].filter(Boolean).length;

                const safeTestLaunchUrl = resolveSafeExternalTestUrl(
                  enrolment.acknowledgement?.testUrl
                );
                const isConfirmedByPlatform = isPaid && enrolment.status === 'CONFIRMED';
                const isAwaitingPlatformConfirmation =
                  isPaidAndActive && enrolment.status === 'IN_PROGRESS';
                const hasConfirmedLaunch =
                  isPaidAndActive && isConfirmedByPlatform && Boolean(safeTestLaunchUrl);
                const isConfirmedLaunchPending =
                  isPaidAndActive && isConfirmedByPlatform && !safeTestLaunchUrl;
                const launchPreparationNotice: LaunchPreparationNotice | undefined =
                  isConfirmedLaunchPending
                    ? {
                        id: `launch-prep-status-desc-${enrolment.id}`,
                        title: 'Preparing your test launch link',
                        description:
                          'Your registration is confirmed, and your test launch link is still being prepared. You can prepare your computer while this finishes.',
                      }
                    : undefined;

                // First incomplete step is the active one (0 = all done). Once platform confirmation
                // provides a valid launch URL, step 3 becomes active while step 2 remains accessible.
                const activeStep = !step1Done
                  ? 1
                  : hasConfirmedLaunch
                    ? step3Done
                      ? 0
                      : 3
                    : !step2Done
                      ? 2
                      : !step3Done
                        ? 3
                        : 0;

                const steps: DashboardStep[] = [
                  {
                    number: 1,
                    title: 'Verify your ID',
                    description:
                      'About 5 minutes. Answer a few questions, then upload a photo of you and your passport or national ID.',
                    done: step1Done,
                    doneLabel: 'ID verified',
                    lockedHint: '',
                    action: { to: '/check-in/about', label: 'Verify your ID' },
                  },
                  {
                    number: 2,
                    title: 'Get your computer ready',
                    description:
                      'About 10 minutes. Review the equipment requirements and run a system check before test day.',
                    done: step2Done,
                    doneLabel: 'Computer ready',
                    lockedHint: hasConfirmedLaunch ? '' : 'After step 1',
                    action: hasConfirmedLaunch
                      ? undefined
                      : { to: '/test-prepare', label: 'Get computer ready' },
                    secondaryAction: hasConfirmedLaunch
                      ? { to: '/test-prepare', label: 'Get computer ready' }
                      : undefined,
                  },
                  {
                    number: 3,
                    title: 'Take your test',
                    description: hasConfirmedLaunch
                      ? 'Up to 80 minutes, plus about 10 minutes of security checks. Find a quiet room. Opens the testing platform in a new tab.'
                      : 'Up to 80 minutes, plus about 10 minutes of security checks. Find a quiet room.',
                    done: step3Done,
                    doneLabel: '', // Step 3 shows "View results" instead
                    lockedHint: isAwaitingPlatformConfirmation
                      ? 'Awaiting test confirmation'
                      : step1Done
                        ? 'Unlocks after step 2'
                        : 'Unlocks after steps 1 and 2',
                    action:
                      hasConfirmedLaunch && safeTestLaunchUrl
                        ? { to: safeTestLaunchUrl, label: 'Start test', external: true }
                        : undefined,
                  },
                ];

                const pendingError = pendingRecoveryErrors[enrolment.id];
                const purchaseDateLabel =
                  formatDisplayDate(enrolment.enrolmentDateTime) ??
                  formatDisplayDate(enrolment.payment?.receivedOn);
                const windowCloseLabel = formatDisplayDate(windowCloseDate);
                const windowCloseTimeLabel = formatDisplayTime(windowCloseDate);
                const lastAttemptDate = resolveLastAttemptDate(
                  enrolment.payment,
                  enrolment.enrolmentDateTime
                );
                const lastAttemptLabel = formatDisplayDate(lastAttemptDate);
                const unpaidStatusLabel = isPaymentPending
                  ? 'Payment pending'
                  : isPaymentFailed
                    ? 'Payment failed'
                    : isPaymentExpired
                      ? 'Payment expired'
                      : 'Payment not confirmed';
                const paidProgressSummary = isTestExpired
                  ? 'Test window expired'
                  : isExpiryUnavailable
                    ? 'Validity date unavailable'
                    : `${stepsCompleted} of 3 steps done`;
                const headerSubtitle = isPaid
                  ? `${purchaseDateLabel ? `Purchased ${purchaseDateLabel} · ` : ''}${paidProgressSummary}`
                  : `${lastAttemptLabel ? `Last attempt ${lastAttemptLabel} · ` : ''}${unpaidStatusLabel}`;

                const isNextUp = activeIndex === 0 && activeTestCount >= 2;
                const otherTestsHeading =
                  activeIndex === 1 ? (
                    <h2 className="text-sm font-semibold text-text-primary leading-5 mt-2 -mb-1">
                      {otherActiveCount === 1 ? 'Your other test' : 'Your other tests'}
                    </h2>
                  ) : null;

                // Secondary active tests: compact summary card, full tracker on "View steps"
                if (activeIndex >= 1) {
                  const isExpanded = expandedTestIds.includes(enrolment.id);
                  const trackerId = `test-steps-${enrolment.id}`;
                  const secondaryTitleId = `secondary-test-title-${enrolment.id}`;
                  const queueOrdinal = QUEUE_ORDINALS[activeIndex - 1];
                  const queueBadge = queueOrdinal
                    ? `After your ${queueOrdinal} test`
                    : `After test ${activeIndex}`;
                  const progressSummary = step1Done
                    ? hasConfirmedLaunch
                      ? 'ID verified · ready to start test'
                      : 'ID verified · only step 3 left once your computer is ready'
                    : `${stepsCompleted} of 3 steps done`;

                  return (
                    <Fragment key={enrolment.id}>
                      {otherTestsHeading}
                      <div className="bg-white rounded-lg border border-border-default px-5 py-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3
                                id={secondaryTitleId}
                                className="text-base font-bold text-text-primary leading-6"
                              >
                                {enrolment.product?.name || TEST_DISPLAY_NAME}
                              </h3>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-light text-text-secondary text-[10px] font-bold uppercase tracking-wide leading-4">
                                {queueBadge}
                              </span>
                            </div>
                            <p className="text-xs text-text-secondary leading-5 pt-1 mb-0">
                              {purchaseDateLabel ? `Purchased ${purchaseDateLabel} · ` : ''}
                              {isTestWindowOpened && windowCloseLabel ? (
                                <>
                                  Take it by{' '}
                                  <strong className="font-bold text-text-primary">{windowCloseLabel}</strong>
                                  {windowCloseTimeLabel ? ` (${windowCloseTimeLabel})` : ''} ·{' '}
                                  {formatRemainingDaysLabel(daysLeft)}
                                </>
                              ) : (
                                '21-day window opens on confirmation'
                              )}
                            </p>
                            <p
                              className={`inline-flex items-center gap-1 text-xs leading-5 mb-0 ${
                                step1Done ? 'text-success' : 'text-text-secondary'
                              }`}
                            >
                              {step1Done && (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                                </svg>
                              )}
                              {progressSummary}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleTestSteps(enrolment.id)}
                            aria-expanded={isExpanded}
                            aria-controls={trackerId}
                            aria-describedby={secondaryTitleId}
                            className="inline-flex items-center min-h-11 self-start sm:self-center bg-transparent border-none p-0 cursor-pointer text-sm font-semibold text-brand-primary-active underline whitespace-nowrap shrink-0"
                          >
                            {isExpanded ? 'Hide steps' : 'View steps'}
                          </button>
                        </div>
                        {isExpanded &&
                          renderStepTracker(
                            enrolment.id,
                            steps,
                            activeStep,
                            trackerId,
                            launchPreparationNotice
                          )}
                      </div>
                    </Fragment>
                  );
                }

                const isHighlighted = highlightedTestId === enrolment.id;
                const cardTitleId = `test-card-title-${enrolment.id}`;
                const pendingErrorId = `pending-payment-error-${enrolment.id}`;
                const expiredPaymentDescId = `expired-payment-desc-${enrolment.id}`;
                const expiredWindowDescId = `expired-window-desc-${enrolment.id}`;
                const expiryUnavailableDescId = `expiry-unavailable-desc-${enrolment.id}`;

                return (
                  <div
                    key={enrolment.id}
                    id={getTestCardId(enrolment.id)}
                    aria-labelledby={cardTitleId}
                    tabIndex={-1}
                    data-highlighted={isHighlighted || undefined}
                    className={`bg-white rounded-lg border border-brand-primary/40 outline-none transition-shadow ${
                      isHighlighted ? 'ring-4 ring-accent-yellow' : ''
                    } ${isPaid ? 'p-7' : 'px-7 py-5'}`}
                  >
                    {/* Header */}
                    <div
                      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${
                        isPaid ? 'pb-5 border-b border-border-subtle' : ''
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2
                            id={cardTitleId}
                            className="text-lg font-bold text-text-primary leading-7"
                          >
                            {enrolment.product?.name || TEST_DISPLAY_NAME}
                          </h2>
                          {isNextUp && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-warning-light text-brand-primary-active text-[10px] font-bold uppercase tracking-wide leading-4">
                              {isTestWindowOpened ? 'Next up · Expires first' : 'Next up'}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-sm text-text-secondary leading-5 pt-1 ${
                            isPaid ? '' : 'mb-0'
                          }`}
                        >
                          {headerSubtitle}
                        </p>
                      </div>
                      {isPaidAndActive && isTestWindowOpened && windowCloseLabel && (
                        <div className="inline-flex items-center gap-2 bg-surface-warning-light px-3 py-2 rounded-full w-fit shrink-0 text-text-primary">
                          <AppIcon name="clock" size={16} />
                          <span className="text-xs font-semibold leading-4 whitespace-nowrap">
                            Take it by {windowCloseLabel} · {formatRemainingDaysLabel(daysLeft)}
                          </span>
                          {windowCloseTimeLabel && (
                            <span className="text-xs font-normal text-text-secondary leading-4 whitespace-nowrap">
                              ({windowCloseTimeLabel})
                            </span>
                          )}
                        </div>
                      )}
                      {isPaidAndActive && !isTestWindowOpened && (
                        <div className="inline-flex items-center gap-2 bg-surface-light border border-border-default px-3 py-2 rounded-full w-fit shrink-0 text-text-secondary">
                          <AppIcon name="clock" size={16} />
                          <span className="text-xs font-semibold leading-4 whitespace-nowrap">
                            21-day window opens on confirmation
                          </span>
                        </div>
                      )}
                      {isPaidAndActive && !isTestWindowOpened && (
                        <div className="inline-flex items-center gap-2 bg-surface-light border border-border-default px-3 py-2 rounded-full w-fit shrink-0 text-text-secondary">
                          <AppIcon name="clock" size={16} />
                          <span className="text-xs font-semibold leading-4 whitespace-nowrap">
                            21-day window opens on confirmation
                          </span>
                        </div>
                      )}
                      {isTestExpired && windowCloseLabel && (
                        <div className="inline-flex items-center gap-2 bg-surface-error-light px-3 py-2 rounded-full w-fit shrink-0 text-brand-red">
                          <AppIcon name="clock" size={16} />
                          <span className="text-xs font-semibold leading-4 whitespace-nowrap">
                            Test expired · {windowCloseLabel}
                          </span>
                        </div>
                      )}
                      {isExpiryUnavailable && (
                        <div className="inline-flex items-center gap-2 bg-surface-light border border-border-default px-3 py-2 rounded-full w-fit shrink-0 text-text-secondary">
                          <AppIcon name="clock" size={16} />
                          <span className="text-xs font-semibold leading-4 whitespace-nowrap">
                            Expiry unavailable
                          </span>
                        </div>
                      )}
                      {testCompleted && (
                        <div className="inline-flex items-center gap-2 bg-surface-success-light px-3 py-2 rounded-full w-fit shrink-0 text-success">
                          <span className="text-xs font-semibold leading-4 whitespace-nowrap">
                            Test completed
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Payment pending */}
                    {isPaymentPending && (() => {
                      const pendingDisabled =
                        activeRecoveryId === enrolment.id ||
                        accountLimitReached ||
                        isRetryDisabledForError(pendingError);
                      const pendingErrorGuidance = getPaymentErrorGuidance(pendingError);

                      return (
                        <div className="flex flex-col gap-3 p-4 mt-3 bg-surface-warning-light border border-accent-yellow rounded-md">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-text-primary mb-1">
                                Complete payment to activate your test
                              </p>
                              <p className="text-xs text-text-secondary mb-0">
                                Payment is still pending for this test. Please do not start a duplicate purchase.
                              </p>
                            </div>
                            <Button
                              variant="primary"
                              size="medium"
                              className="shrink-0 whitespace-nowrap self-start sm:self-center"
                              disabled={pendingDisabled}
                              aria-busy={activeRecoveryId === enrolment.id}
                              aria-describedby={pendingError ? pendingErrorId : undefined}
                              onClick={() => handlePendingAction(enrolment)}
                            >
                              Complete payment
                            </Button>
                          </div>
                          {pendingError && (
                            <div
                              ref={(el) => {
                                if (el) {
                                  pendingErrorRefs.current.set(enrolment.id, el);
                                } else {
                                  pendingErrorRefs.current.delete(enrolment.id);
                                }
                              }}
                              tabIndex={-1}
                              className="outline-none"
                            >
                              <Alert
                                id={pendingErrorId}
                                variant={pendingError.kind === 'already-paid' ? 'info' : 'error'}
                                role="alert"
                                title={pendingError.title}
                                closeable={false}
                                className="text-left"
                              >
                                <>
                                  <p
                                    className={
                                      pendingErrorGuidance
                                        ? 'm-0 mb-1.5 text-current'
                                        : 'm-0 text-current'
                                    }
                                  >
                                    {pendingError.message}
                                  </p>
                                  {pendingErrorGuidance && (
                                    <p className="m-0 text-xs text-slate">{pendingErrorGuidance}</p>
                                  )}
                                  <PaymentErrorActions
                                    kind={pendingError.kind}
                                    reference={enrolment.id}
                                    onRefresh={() => void refetchEnrolments()}
                                    refreshLabel="Refresh status"
                                    showSupportLink={pendingError.kind === 'duplicate-account'}
                                  />
                                </>
                              </Alert>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Payment failed (card-only MVP recovery on same enrolment, no duplicate enrolment) */}
                    {isPaymentFailed && (
                      <PaymentFailureCard
                        enrolmentId={enrolment.id}
                        paymentReference={enrolment.id}
                        product={enrolment.product}
                        payment={enrolment.payment}
                        paymentStatus={enrolment.payment?.status}
                        onAlreadyPaid={handleAlreadyPaidRecovery}
                        onPurchaseLimitReached={() => setAccountLimitReached(true)}
                        externalDisabled={accountLimitReached}
                        embedded
                      />
                    )}

                    {/* Payment expired */}
                    {isPaymentExpired && (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5 p-4 mt-3 bg-surface-warning-light border border-accent-yellow rounded-md">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-text-primary mb-1">
                            Payment session expired
                          </p>
                          <p id={expiredPaymentDescId} className="text-xs text-text-secondary mb-0">
                            Your payment session expired before checkout was completed. Start a new purchase to book this test.
                          </p>
                        </div>
                        <Link
                          to="/book"
                          aria-describedby={expiredPaymentDescId}
                          className="inline-flex items-center justify-center min-h-11 px-5 py-3 rounded-lg bg-brand-primary text-white text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 self-start sm:self-center transition-colors hover:bg-brand-primary-hover"
                        >
                          Start a new purchase <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    )}

                    {/* Missing or unknown payment status */}
                    {!isPaid && !isPaymentPending && !isPaymentFailed && !isPaymentExpired && (
                      <div className="flex items-start gap-4 p-4 mt-3 bg-surface-light border border-border-default rounded-md">
                        <div className="flex-1">
                          <p className="text-sm font-semibold text-text-primary mb-1">
                            Payment not confirmed
                          </p>
                          <p className="text-xs text-text-secondary mb-0">
                            We could not confirm a completed payment for this test yet. Please check again shortly or contact support before starting another purchase.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Paid test whose 21-day validity window has expired */}
                    {isTestExpired && windowCloseLabel && (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5 p-4 mt-4 bg-surface-error-light border border-brand-red/30 rounded-md">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-brand-red mb-1">
                            Your 21-day test window has expired
                          </p>
                          <p id={expiredWindowDescId} className="text-xs text-text-secondary mb-0">
                            This test had to be taken by {windowCloseLabel}. Start a new purchase to book another test.
                          </p>
                        </div>
                        <Link
                          to="/book"
                          aria-describedby={expiredWindowDescId}
                          className="inline-flex items-center justify-center min-h-11 px-5 py-3 rounded-lg bg-brand-primary text-white text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 self-start sm:self-center transition-colors hover:bg-brand-primary-hover"
                        >
                          Start a new purchase <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    )}

                    {/* Paid test with missing or invalid expiry date (safe non-active state) */}
                    {isExpiryUnavailable && (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5 p-4 mt-4 bg-surface-light border border-border-default rounded-md">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-text-primary mb-1">
                            Unable to confirm test validity
                          </p>
                          <p id={expiryUnavailableDescId} className="text-xs text-text-secondary mb-0">
                            We could not confirm the expiry date for this test. Please check again shortly or contact support before starting your test.
                          </p>
                        </div>
                        <a
                          href={buildSupportMailtoHref(enrolment.id)}
                          aria-describedby={expiryUnavailableDescId}
                          className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-lg border border-border-default bg-white text-brand-primary text-sm font-bold leading-5 no-underline whitespace-nowrap shrink-0 self-start sm:self-center hover:border-brand-primary transition-colors"
                        >
                          Contact support
                        </a>
                      </div>
                    )}

                    {/* Steps (only shown when payment is completed and window is active or test is completed) */}
                    {(isPaidAndActive || testCompleted) &&
                      renderStepTracker(
                        enrolment.id,
                        steps,
                        activeStep,
                        undefined,
                        launchPreparationNotice
                      )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
    </>
  );
}
