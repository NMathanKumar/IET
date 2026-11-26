import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmSignUp } from '@components/auth/ConfirmSignUp/ConfirmSignUp';
import { resendSignUpCode } from '@services/auth';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

jest.mock('@services/auth', () => ({
  resendSignUpCode: jest.fn(),
}));

const EMAIL = 'agnes@example.com';

function renderConfirm(
  onSubmit?: (email: string, code: string) => Promise<void>,
  state: { email?: string } | null = { email: EMAIL }
) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/confirm-signup', state }]}>
      <ConfirmSignUp onSubmit={onSubmit} />
    </MemoryRouter>
  );
}

function codeInput(): HTMLInputElement {
  return screen.getByLabelText(/verification code/i) as HTMLInputElement;
}

function verifyButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /verify/i }) as HTMLButtonElement;
}

function submitForm() {
  const form = codeInput().closest('form');
  if (!form) throw new Error('Confirm form not found');
  fireEvent.submit(form);
}

describe('ConfirmSignUp', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the email passed through route state', () => {
    renderConfirm();
    expect(screen.getByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
  });

  it('falls back to a placeholder when no email is in route state', () => {
    renderConfirm(undefined, null);
    expect(screen.getByText('your email address')).toBeInTheDocument();
  });

  it('keeps only digits, limits the code to 6 and enables verify at 6 digits', () => {
    renderConfirm();
    expect(verifyButton()).toBeDisabled();

    fireEvent.change(codeInput(), { target: { value: '12a3' } });
    expect(codeInput().value).toBe('123');
    expect(verifyButton()).toBeDisabled();

    fireEvent.change(codeInput(), { target: { value: '1234567' } });
    expect(codeInput().value).toBe('123456');
    expect(verifyButton()).toBeEnabled();
  });

  it('does not submit an incomplete code', () => {
    const onSubmit = jest.fn();
    renderConfirm(onSubmit);
    fireEvent.change(codeInput(), { target: { value: '123' } });
    submitForm();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an error when the email is missing', () => {
    const onSubmit = jest.fn();
    renderConfirm(onSubmit, {});
    fireEvent.change(codeInput(), { target: { value: '123456' } });
    submitForm();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Email address is missing. Please start over from sign up.'
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows an error when no confirmation handler is configured', () => {
    renderConfirm();
    fireEvent.change(codeInput(), { target: { value: '123456' } });
    submitForm();
    expect(screen.getByRole('alert')).toHaveTextContent('Confirmation handler not configured');
  });

  it('confirms the code, shows success and redirects to sign in', async () => {
    jest.useFakeTimers();
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    renderConfirm(onSubmit);
    fireEvent.change(codeInput(), { target: { value: '654321' } });
    submitForm();

    expect(
      await screen.findByText(/email confirmed! redirecting to sign in/i)
    ).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledWith(EMAIL, '654321');
    expect(codeInput()).toBeDisabled();
    expect(mockNavigate).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/signin', { replace: true });
  });

  it('shows a loading label while verifying', async () => {
    let resolveSubmit: () => void = () => undefined;
    const onSubmit = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );
    renderConfirm(onSubmit);
    fireEvent.change(codeInput(), { target: { value: '111111' } });
    submitForm();

    expect(await screen.findByRole('button', { name: 'Verifying...' })).toBeDisabled();
    await act(async () => {
      resolveSubmit();
    });
  });

  it('shows the error message when confirmation fails', async () => {
    renderConfirm(jest.fn().mockRejectedValue(new Error('Invalid verification code')));
    fireEvent.change(codeInput(), { target: { value: '123456' } });
    submitForm();
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid verification code');
    expect(verifyButton()).toBeEnabled();
  });

  it('shows a generic error when confirmation fails with a non-Error value', async () => {
    renderConfirm(jest.fn().mockRejectedValue('nope'));
    fireEvent.change(codeInput(), { target: { value: '123456' } });
    submitForm();
    expect(await screen.findByRole('alert')).toHaveTextContent('Confirmation failed');
  });

  describe('resend code', () => {
    it('resends the code and hides the notice once the user types', async () => {
      jest.mocked(resendSignUpCode).mockResolvedValue(undefined as never);
      renderConfirm();
      fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));

      expect(await screen.findByText('A new code has been sent.')).toBeInTheDocument();
      expect(resendSignUpCode).toHaveBeenCalledWith(EMAIL);

      fireEvent.change(codeInput(), { target: { value: '1' } });
      expect(screen.queryByText('A new code has been sent.')).not.toBeInTheDocument();
    });

    it('shows a sending label while the request is in flight', async () => {
      let resolveResend: () => void = () => undefined;
      jest.mocked(resendSignUpCode).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveResend = () => resolve(undefined as never);
          })
      );
      renderConfirm();
      fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));

      expect(await screen.findByRole('button', { name: 'Sending...' })).toBeDisabled();
      await act(async () => {
        resolveResend();
      });
      expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled();
    });

    it('shows an error when the email is missing', () => {
      renderConfirm(undefined, null);
      fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Email address is missing. Please start over from sign up.'
      );
      expect(resendSignUpCode).not.toHaveBeenCalled();
    });

    it('shows the error message when resend fails', async () => {
      jest.mocked(resendSignUpCode).mockRejectedValue(new Error('Attempt limit exceeded'));
      renderConfirm();
      fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Attempt limit exceeded');
    });

    it('shows a generic error when resend fails with a non-Error value', async () => {
      jest.mocked(resendSignUpCode).mockRejectedValue('nope');
      renderConfirm();
      fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent('Could not resend the code.')
      );
    });
  });
});
