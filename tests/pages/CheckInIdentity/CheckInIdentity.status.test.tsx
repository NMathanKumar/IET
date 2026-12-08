/**
 * CheckInIdentity Status Handling Tests
 * Tests for VERIFIED, FAILED, and PENDING_REVIEW statuses
 * and retry behaviour with attempt limits
 */

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import CheckInIdentity from '@pages/CheckInIdentity/CheckInIdentity';
import { ApiError } from '@services/apiClient';
import { completeCheckIn, getCheckInEnrolment } from '@utils/checkIn';
import {
  createUploadForms,
  submitVerification,
  uploadToS3,
} from '@services/identityVerification/identityVerification';
import {
  FaceMatchStatus,
  IdentityVerificationStatus,
  ImageProblem,
  type VerificationStatus,
} from '@services/enrolment/types/identityVerification.types';

const mockNavigate = jest.fn();

// Mock dependencies
jest.mock('@utils/checkIn');
jest.mock('@services/identityVerification/identityVerification', () => ({
  ...jest.requireActual('@services/identityVerification/identityVerification'),
  createUploadForms: jest.fn(),
  submitVerification: jest.fn(),
  uploadToS3: jest.fn(),
}));
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

const mockGetCheckInEnrolment = getCheckInEnrolment as jest.MockedFunction<typeof getCheckInEnrolment>;
const mockCreateUploadForms = createUploadForms as jest.MockedFunction<typeof createUploadForms>;
const mockSubmitVerification = submitVerification as jest.MockedFunction<typeof submitVerification>;
const mockUploadToS3 = uploadToS3 as jest.MockedFunction<typeof uploadToS3>;
const mockCompleteCheckIn = completeCheckIn as jest.MockedFunction<typeof completeCheckIn>;

const mockEnrolmentId = 'enrol-123';
const mockUploadId = 'upload-123';

const mockUploadFormsResponse = {
  uploadId: mockUploadId,
  documentUpload: {
    presignedUrl: 'https://s3.amazonaws.com/document',
    fields: { 'Content-Type': 'image/jpeg' },
  },
  portraitUpload: {
    presignedUrl: 'https://s3.amazonaws.com/portrait',
    fields: { 'Content-Type': 'image/jpeg' },
  },
  expiresOn: '2026-12-31T23:59:59Z',
};

const mockVerifiedResponse: VerificationStatus = {
  id: 'ver-123',
  enrolmentId: mockEnrolmentId,
  userProfileId: 'profile-123',
  status: IdentityVerificationStatus.VERIFIED,
  documentStatus: 'PROCESSED',
  documentOverallStatus: 1,
  documentFields: {},
  faceMatchStatus: FaceMatchStatus.MATCHED,
  faceMatchSimilarity: 95,
  createdOn: '2026-12-04T07:21:59Z',
  modifiedOn: '2026-12-04T07:21:59Z',
  createdBy: 'ap-southeast-1_pool:user-1',
  modifiedBy: 'ap-southeast-1_pool:user-1',
  portraitS3Bucket: 'bucket',
  portraitS3Key: 'key',
  matched: true,
  attemptsRemaining: 2,
  threshold: 75,
};

const renderComponent = () => {
  return render(
    <BrowserRouter>
      <CheckInIdentity />
    </BrowserRouter>
  );
};

function attachValidFiles(container: HTMLElement) {
  const documentInput = container.querySelector('input[name="identityDocument"]') as HTMLInputElement;
  const selfieInput = container.querySelector('input[name="selfie"]') as HTMLInputElement;
  const documentFile = new File(['doc'], 'document.jpg', { type: 'image/jpeg' });
  const selfieFile = new File(['self'], 'selfie.jpg', { type: 'image/jpeg' });

  fireEvent.change(documentInput, { target: { files: [documentFile] } });
  fireEvent.change(selfieInput, { target: { files: [selfieFile] } });
}

async function uploadAndSubmit(container: HTMLElement) {
  attachValidFiles(container);
  const submitButton = container.querySelector('button[type="submit"]') as HTMLButtonElement;
  fireEvent.click(submitButton);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetCheckInEnrolment.mockReturnValue(mockEnrolmentId);
  mockCreateUploadForms.mockResolvedValue(mockUploadFormsResponse);
  mockUploadToS3.mockResolvedValue(undefined);
});

describe('CheckInIdentity Status Handling', () => {
  describe('VERIFIED Status', () => {
    it('should call completeCheckIn and navigate to dashboard when verification succeeds', async () => {
      mockSubmitVerification.mockResolvedValue(mockVerifiedResponse);

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      await waitFor(() => {
        expect(mockCompleteCheckIn).toHaveBeenCalledWith(mockEnrolmentId);
        expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      });
      expect(mockUploadToS3).toHaveBeenCalledTimes(2);
    });
  });

  describe('FAILED Status', () => {
    it('should display failure message with reason code and attempts remaining', async () => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: IdentityVerificationStatus.FAILED,
        reasonCode: 'FACE_NOT_MATCHED',
        matched: false,
        attemptsRemaining: 2,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText(
          'The face in your photo does not match your document. You have 2 attempts remaining.'
        )
      ).toBeInTheDocument();
      expect(screen.getByText('2 attempts remaining.')).toBeInTheDocument();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should disable button when attempts remaining is 0', async () => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: IdentityVerificationStatus.FAILED,
        reasonCode: 'DOCUMENT_EXPIRED',
        matched: false,
        attemptsRemaining: 0,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText('Your document has expired. You have no attempts remaining.')
      ).toBeInTheDocument();
      expect(container.querySelector('button[type="submit"]')).toBeDisabled();
    });

    it('should display singular attempt label and allow retry when attempts remaining is 1', async () => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: IdentityVerificationStatus.FAILED,
        reasonCode: 'NAME_MISMATCH',
        matched: false,
        attemptsRemaining: 1,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText(
          'The name on your document does not match your profile. You have 1 attempt remaining.'
        )
      ).toBeInTheDocument();
      expect(screen.getByText('1 attempt remaining.')).toBeInTheDocument();
      expect(container.querySelector('button[type="submit"]')).not.toBeDisabled();
    });

    it.each([
      ['DOCUMENT_NOT_GENUINE', 'Your document did not pass our security checks.'],
      ['CHECK_NOT_DONE', 'We could not complete the verification. Please try again.'],
      ['DATE_OF_BIRTH_MISMATCH', 'The date of birth on your document does not match your profile.'],
      ['UNRECOGNIZED_CODE', 'Verification could not be completed.'],
    ])('should display message for reason code %s', async (reasonCode, expectedPrefix) => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: IdentityVerificationStatus.FAILED,
        reasonCode,
        matched: false,
        attemptsRemaining: 1,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText(`${expectedPrefix} You have 1 attempt remaining.`)
      ).toBeInTheDocument();
    });

    it('should handle FAILED response without a reasonCode', async () => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: IdentityVerificationStatus.FAILED,
        reasonCode: undefined,
        matched: false,
        attemptsRemaining: 1,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(await screen.findByText(/You have 1 attempt remaining\./)).toBeInTheDocument();
    });
  });

  describe('PENDING_REVIEW Status', () => {
    it('should display pending review message, disable button, and not navigate', async () => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: IdentityVerificationStatus.PENDING_REVIEW,
        reasonCode: 'CHECK_NOT_DONE',
        matched: false,
        attemptsRemaining: 0,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText(
          "We could not complete the verification. Please try again. Your verification is under review. You'll be notified when it's complete."
        )
      ).toBeInTheDocument();
      expect(container.querySelector('button[type="submit"]')).toBeDisabled();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockCompleteCheckIn).not.toHaveBeenCalled();
    });
  });

  describe('Unexpected Status and Retry Behaviour', () => {
    it('should display error on unexpected verification status', async () => {
      mockSubmitVerification.mockResolvedValue({
        ...mockVerifiedResponse,
        status: 'UNKNOWN_STATUS' as IdentityVerificationStatus,
      });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText('An unexpected verification status was returned.')
      ).toBeInTheDocument();
    });

    it('should allow retry after FAILED and succeed on second attempt', async () => {
      mockSubmitVerification
        .mockResolvedValueOnce({
          ...mockVerifiedResponse,
          status: IdentityVerificationStatus.FAILED,
          reasonCode: 'FACE_NOT_MATCHED',
          matched: false,
          attemptsRemaining: 2,
        })
        .mockResolvedValueOnce({
          ...mockVerifiedResponse,
          status: IdentityVerificationStatus.VERIFIED,
          attemptsRemaining: 1,
        });

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(await screen.findByText('2 attempts remaining.')).toBeInTheDocument();

      const submitButton = container.querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(submitButton).not.toBeDisabled();
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockCompleteCheckIn).toHaveBeenCalledWith(mockEnrolmentId);
        expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      });
    });
  });

  describe('Duplicate Submission Prevention', () => {
    it('should disable button and show Verifying... while submission is in progress', async () => {
      let resolveSubmit!: (value: VerificationStatus) => void;
      mockSubmitVerification.mockImplementation(
        () =>
          new Promise<VerificationStatus>((resolve) => {
            resolveSubmit = resolve;
          })
      );

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      const submitButton = container.querySelector('button[type="submit"]') as HTMLButtonElement;
      await waitFor(() => {
        expect(submitButton).toBeDisabled();
        expect(submitButton).toHaveTextContent('Verifying...');
      });

      await act(async () => {
        resolveSubmit(mockVerifiedResponse);
      });

      await waitFor(() => {
        expect(mockCompleteCheckIn).toHaveBeenCalledWith(mockEnrolmentId);
      });
    });
  });

  describe('File Validation', () => {
    it('should enforce JPEG validation, reset input value, and preserve existing valid photo', () => {
      const { container } = renderComponent();
      const input = container.querySelector('input[name="identityDocument"]') as HTMLInputElement;
      const validFile = new File(['valid'], 'passport.jpg', { type: 'image/jpeg' });
      fireEvent.change(input, { target: { files: [validFile] } });
      expect(screen.getByText(/passport\.jpg/i)).toBeInTheDocument();

      const invalidFile = new File(['data'], 'document.png', { type: 'image/png' });
      Object.defineProperty(input, 'value', { value: 'C:\\fakepath\\document.png', writable: true });
      fireEvent.change(input, { target: { files: [invalidFile] } });

      expect(screen.getByText('Only JPEG images are accepted.')).toBeInTheDocument();
      expect(input.value).toBe('');
      expect(screen.getByText(/passport\.jpg/i)).toBeInTheDocument();
    });

    it('should enforce 10MB size limit, reset input value, and preserve existing valid photo', () => {
      const { container } = renderComponent();
      const input = container.querySelector('input[name="identityDocument"]') as HTMLInputElement;
      const validFile = new File(['valid'], 'passport.jpg', { type: 'image/jpeg' });
      fireEvent.change(input, { target: { files: [validFile] } });

      const largeFile = new File(['x'], 'large.jpg', { type: 'image/jpeg' });
      Object.defineProperty(largeFile, 'size', { value: 11 * 1024 * 1024 });
      Object.defineProperty(input, 'value', { value: 'C:\\fakepath\\large.jpg', writable: true });

      fireEvent.change(input, { target: { files: [largeFile] } });

      expect(screen.getByText('File size exceeds 10 MB limit.')).toBeInTheDocument();
      expect(input.value).toBe('');
      expect(screen.getByText(/passport\.jpg/i)).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('should display friendly service unavailable message when submission fails with 502 ApiError', async () => {
      mockSubmitVerification.mockRejectedValue(new ApiError(502, 'Bad Gateway', 'Regula error'));

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText('The identity verification service is temporarily unavailable. Please try again.')
      ).toBeInTheDocument();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should render actionable retake guidance on 422 UnreadableDocumentError and allow retry', async () => {
      mockSubmitVerification.mockRejectedValueOnce(
        new ApiError(422, 'Unprocessable Entity', 'The document could not be read', {
          message: 'The document could not be read',
          imageProblems: [
            ImageProblem.GLARE,
            ImageProblem.BLUR,
            ImageProblem.DOCUMENT_CUT_OFF,
          ],
        })
      );

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(
        'We could not read your document. Please fix the following issues and try again:'
      );
      expect(alert).toHaveTextContent('Avoid glare and reflections on your document.');
      expect(alert).toHaveTextContent('Hold your camera steady so the text is sharp and clear.');
      expect(alert).toHaveTextContent(
        'Ensure all four corners of your document are visible in the frame.'
      );
      expect(container.querySelector('button[type="submit"]')).not.toBeDisabled();
      expect(mockCompleteCheckIn).not.toHaveBeenCalled();

      // Replacing the document photo clears the 422 guidance
      const documentInput = container.querySelector('input[name="identityDocument"]') as HTMLInputElement;
      fireEvent.change(documentInput, {
        target: { files: [new File(['doc2'], 'document-clear.jpg', { type: 'image/jpeg' })] },
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('should display timeout message on 408 ApiError', async () => {
      mockSubmitVerification.mockRejectedValue(
        new ApiError(408, 'Request Timeout', 'The request timed out.')
      );

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText('The verification request timed out. Please check your connection and try again.')
      ).toBeInTheDocument();
    });

    it('should display Error message when S3 upload fails', async () => {
      mockUploadToS3.mockRejectedValue(new Error('Network error'));

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(await screen.findByText('Network error')).toBeInTheDocument();
    });

    it('should display fallback error message for non-Error rejections', async () => {
      mockCreateUploadForms.mockRejectedValue('unexpected-failure');

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText('Identity verification failed. Please try again.')
      ).toBeInTheDocument();
    });

    it('should display missing enrolment error when no active enrolment exists', async () => {
      mockGetCheckInEnrolment.mockReturnValue(null);

      const { container } = renderComponent();
      await uploadAndSubmit(container);

      expect(
        await screen.findByText('No active enrolment found. Please go back and try again.')
      ).toBeInTheDocument();
      expect(mockCreateUploadForms).not.toHaveBeenCalled();
    });
  });
});
