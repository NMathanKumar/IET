import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CheckInIdentity from '@pages/CheckInIdentity/CheckInIdentity';
import { IdentityVerificationStatus } from '@services/enrolment/types/identityVerification.types';

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ user: null, isLoading: false }),
}));

jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@utils/checkIn', () => ({
  completeCheckIn: jest.fn(),
  getCheckInEnrolment: jest.fn(() => 'enrolment-1'),
}));

jest.mock('@services/identityVerification/identityVerification', () => ({
  createUploadForms: jest.fn(),
  uploadToS3: jest.fn(),
  submitVerification: jest.fn(),
}));

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => jest.fn(),
  };
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/check-in/identity']}>
      <CheckInIdentity />
    </MemoryRouter>
  );
}

describe('CheckInIdentity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the page heading', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /verify your identity/i })).toBeInTheDocument();
  });

  it('renders the step progress indicator', () => {
    renderPage();
    expect(screen.getByText('✓')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText(/about you/i)).toBeInTheDocument();
    expect(screen.getByText(/identity check/i)).toBeInTheDocument();
  });

  it('renders instructions section', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /before you proceed/i })).toBeInTheDocument();
    expect(screen.getByText('Photo of yourself')).toBeInTheDocument();
    expect(screen.getByText(/photo of your identity documents/i)).toBeInTheDocument();
  });

  it('renders document image field with camera and upload actions', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /document image/i, level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^take photo$/i })).toBeInTheDocument();
  });

  it('renders portrait image field with camera and upload actions', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /portrait image/i, level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /take selfie/i })).toBeInTheDocument();
    expect(screen.getAllByText(/upload file/i)).toHaveLength(2);
  });

  it('opens the camera when Take selfie is clicked', async () => {
    const stop = jest.fn();
    const getUserMedia = jest.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /take selfie/i }));

    expect(await screen.findByRole('dialog', { name: /take a selfie/i })).toBeInTheDocument();
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'user' }, audio: false });

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(stop).toHaveBeenCalled();
  });

  it('shows a message when the camera cannot be opened', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: jest.fn().mockRejectedValue(new Error('NotAllowedError')) },
      configurable: true,
    });

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /^take photo$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not open your camera/i);
  });

  it('renders privacy notice', () => {
    renderPage();
    expect(screen.getByText(/verify your identity for this test/i)).toBeInTheDocument();
  });

  it('renders back link', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/check-in/about');
  });

  it('renders Complete check-in button', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /complete check-in/i })).toBeInTheDocument();
  });

  it('Complete check-in button is disabled without files', () => {
    renderPage();
    const submitBtn = screen.getByRole('button', { name: /complete check-in/i });
    expect(submitBtn).toBeDisabled();
  });

  const uploadFile = (inputId: string, name: string) => {
    const input = document.getElementById(inputId) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['test'], name, { type: 'image/jpeg' })] } });
  };

  it('shows file name and retake labels after selfie upload', () => {
    renderPage();
    uploadFile('selfie', 'selfie.jpg');

    expect(screen.getByText(/selfie\.jpg/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retake selfie/i })).toBeInTheDocument();
    expect(screen.getByText(/replace file/i)).toBeInTheDocument();
  });

  it('shows file name and retake labels after document upload', () => {
    renderPage();
    uploadFile('identityDocument', 'passport.jpg');

    expect(screen.getByText(/passport\.jpg/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retake photo/i })).toBeInTheDocument();
  });

  it('enables Complete check-in button after both files uploaded', () => {
    renderPage();
    uploadFile('selfie', 'selfie.jpg');
    uploadFile('identityDocument', 'passport.jpg');

    expect(screen.getByRole('button', { name: /complete check-in/i })).not.toBeDisabled();
  });

  it('calls completeCheckIn on successful submission', async () => {
    const { completeCheckIn } = await import('@utils/checkIn');
    const idv = await import('@services/identityVerification/identityVerification');
    (idv.createUploadForms as jest.Mock).mockResolvedValue({
      uploadId: 'upload-1',
      documentUpload: { presignedUrl: 'https://s3.example.com/doc', fields: {} },
      portraitUpload: { presignedUrl: 'https://s3.example.com/portrait', fields: {} },
      expiresOn: '2026-12-31T23:59:59Z',
    });
    (idv.uploadToS3 as jest.Mock).mockResolvedValue(undefined);
    (idv.submitVerification as jest.Mock).mockResolvedValue({
      status: IdentityVerificationStatus.VERIFIED,
    });

    renderPage();
    uploadFile('selfie', 'selfie.jpg');
    uploadFile('identityDocument', 'passport.jpg');

    fireEvent.click(screen.getByRole('button', { name: /complete check-in/i }));
    await waitFor(() => {
      expect(completeCheckIn).toHaveBeenCalledWith('enrolment-1');
    });
  });
});
