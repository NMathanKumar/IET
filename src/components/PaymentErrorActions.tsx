import { useEffect, useRef, useState } from 'react';
import { signOut } from 'aws-amplify/auth';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@components/common/Button';
import { buildSupportMailtoHref, type PaymentErrorKind } from '@utils/paymentErrors';

export interface PaymentErrorActionsProps {
  kind: PaymentErrorKind;
  reference?: string;
  onRefresh?: () => void;
  refreshLabel?: string;
  showDashboardLink?: boolean;
  showSupportLink?: boolean;
  buttonFullWidth?: boolean;
  className?: string;
}

/**
 * Shared contextual recovery actions rendered alongside inline payment/enrolment errors
 * so users always have a safe next step (dashboard, status refresh, sign-in switch, or support).
 */
export default function PaymentErrorActions({
  kind,
  reference,
  onRefresh,
  refreshLabel = 'Refresh status',
  showDashboardLink = false,
  showSupportLink = true,
  buttonFullWidth = false,
  className = 'mt-2 flex flex-wrap items-center gap-3',
}: PaymentErrorActionsProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [signingOut, setSigningOut] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const isOnDashboard = location.pathname === '/dashboard';
  const shouldShowDashboard =
    showDashboardLink &&
    !isOnDashboard &&
    (kind === 'already-paid' ||
      kind === 'purchase-limit' ||
      kind === 'not-found' ||
      kind === 'network' ||
      kind === 'server' ||
      kind === 'rate-limit' ||
      kind === 'unknown');

  const handleSignInRecovery = async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await signOut().catch(() => undefined);
    } finally {
      if (isMountedRef.current) {
        setSigningOut(false);
      }
      navigate('/signin', { replace: true });
    }
  };

  const hasAuthAction = kind === 'unauthorized' || kind === 'duplicate-account';
  const hasRefreshAction =
    Boolean(onRefresh) &&
    (kind === 'already-paid' || kind === 'network' || kind === 'server' || kind === 'rate-limit');
  const hasSupportAction = showSupportLink && kind === 'duplicate-account';

  if (!hasAuthAction && !hasRefreshAction && !hasSupportAction && !shouldShowDashboard) {
    return null;
  }

  return (
    <div className={className}>
      {hasAuthAction && (
        <Button
          variant="primary"
          size={buttonFullWidth ? 'medium' : 'sm'}
          fullWidth={buttonFullWidth}
          isLoading={signingOut}
          onClick={() => void handleSignInRecovery()}
        >
          {kind === 'duplicate-account' ? 'Sign in to primary account' : 'Sign in again'}
        </Button>
      )}
      {hasRefreshAction && onRefresh && (
        <Button
          variant="secondary"
          size={buttonFullWidth ? 'medium' : 'sm'}
          fullWidth={buttonFullWidth}
          onClick={onRefresh}
        >
          {refreshLabel}
        </Button>
      )}
      {shouldShowDashboard && (
        <Link
          to="/dashboard"
          className="text-xs font-bold text-brand-primary underline hover:text-brand-primary-hover"
        >
          Go to dashboard <span aria-hidden="true">→</span>
        </Link>
      )}
      {hasSupportAction && (
        <a
          href={buildSupportMailtoHref(reference)}
          className="text-xs font-semibold text-brand-primary underline hover:text-brand-primary-hover"
        >
          Contact support
        </a>
      )}
    </div>
  );
}
