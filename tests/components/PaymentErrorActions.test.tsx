import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { signOut } from 'aws-amplify/auth';
import PaymentErrorActions from '@components/PaymentErrorActions';
import type { PaymentErrorKind } from '@utils/paymentErrors';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

function renderActions(
  props: Partial<React.ComponentProps<typeof PaymentErrorActions>> & { kind: PaymentErrorKind },
  initialEntry = '/checkout'
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <PaymentErrorActions {...props} />
    </MemoryRouter>
  );
}

describe('PaymentErrorActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(signOut).mockResolvedValue(undefined);
  });

  it('renders null when no auth, refresh, support, or off-dashboard action applies', () => {
    const validationRun = renderActions({ kind: 'validation', showDashboardLink: true });
    expect(validationRun.container).toBeEmptyDOMElement();
    validationRun.unmount();

    const noLinksRun = renderActions({ kind: 'server', showDashboardLink: false });
    expect(noLinksRun.container).toBeEmptyDOMElement();
    noLinksRun.unmount();

    const onDashboardRun = renderActions({ kind: 'server', showDashboardLink: true }, '/dashboard');
    expect(onDashboardRun.container).toBeEmptyDOMElement();
  });

  it.each<PaymentErrorKind>([
    'already-paid',
    'purchase-limit',
    'not-found',
    'network',
    'server',
    'rate-limit',
    'unknown',
  ])('shows Go to dashboard link off-dashboard for %s errors', (kind) => {
    renderActions({ kind, showDashboardLink: true }, '/book');

    const link = screen.getByRole('link', { name: /go to dashboard/i });
    expect(link).toHaveAttribute('href', '/dashboard');
  });

  it.each<PaymentErrorKind>(['unauthorized', 'duplicate-account'])(
    'omits Go to dashboard link even when showDashboardLink is true for %s',
    (kind) => {
      renderActions({ kind, showDashboardLink: true }, '/book');
      expect(screen.queryByRole('link', { name: /go to dashboard/i })).not.toBeInTheDocument();
    }
  );

  it.each<PaymentErrorKind>(['already-paid', 'network', 'server', 'rate-limit'])(
    'renders and triggers custom refresh button for %s when onRefresh is supplied',
    async (kind) => {
      const onRefresh = jest.fn();
      renderActions({ kind, onRefresh, refreshLabel: 'Re-check status' }, '/dashboard');

      await userEvent.click(screen.getByRole('button', { name: /re-check status/i }));
      expect(onRefresh).toHaveBeenCalledTimes(1);
    }
  );

  it.each<PaymentErrorKind>(['purchase-limit', 'unknown'])(
    'does not render refresh button for %s even when onRefresh is provided',
    (kind) => {
      const onRefresh = jest.fn();
      renderActions({ kind, onRefresh }, '/dashboard');
      expect(screen.queryByRole('button', { name: /refresh status/i })).not.toBeInTheDocument();
    }
  );

  it('renders primary-account sign-in and support link with reference for duplicate-account unless hidden', () => {
    const withSupport = renderActions({
      kind: 'duplicate-account',
      reference: 'enrol-dup-42',
      showSupportLink: true,
    });

    expect(
      screen.getByRole('button', { name: /sign in to primary account/i })
    ).toBeInTheDocument();
    const supportLink = screen.getByRole('link', { name: /contact support/i });
    expect(supportLink).toHaveAttribute(
      'href',
      'mailto:support@idpenglishtest.com?subject=Payment%20support%20(Ref%3A%20enrol-dup-42)'
    );
    withSupport.unmount();

    renderActions({
      kind: 'duplicate-account',
      reference: 'enrol-dup-42',
      showSupportLink: false,
    });
    expect(screen.queryByRole('link', { name: /contact support/i })).not.toBeInTheDocument();
  });

  it('applies full-width styling when buttonFullWidth is enabled', () => {
    const onRefresh = jest.fn();
    renderActions(
      {
        kind: 'unauthorized',
        onRefresh,
        buttonFullWidth: true,
      },
      '/dashboard'
    );

    const signInBtn = screen.getByRole('button', { name: /sign in again/i });
    expect(signInBtn.className).toContain('w-full');
  });

  it('guards against duplicate sign-out clicks and still navigates to /signin when signOut rejects', async () => {
    let rejectSignOut: ((err: unknown) => void) | undefined;
    jest.mocked(signOut).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSignOut = reject;
        })
    );

    renderActions({ kind: 'unauthorized' });

    const signInBtn = screen.getByRole('button', { name: /sign in again/i });
    fireEvent.click(signInBtn);
    fireEvent.click(signInBtn);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signInBtn).toBeDisabled();
    expect(signInBtn).toHaveAttribute('aria-busy', 'true');

    rejectSignOut?.(new Error('Cognito signOut failure'));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/signin', { replace: true });
    });
    expect(signInBtn).not.toBeDisabled();
  });

  it('unmounts cleanly while signOut is still pending', async () => {
    let resolveSignOut: (() => void) | undefined;
    jest.mocked(signOut).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSignOut = () => resolve(undefined);
        })
    );

    const { unmount } = renderActions({ kind: 'unauthorized' });
    fireEvent.click(screen.getByRole('button', { name: /sign in again/i }));
    unmount();

    resolveSignOut?.();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/signin', { replace: true });
    });
  });
});
