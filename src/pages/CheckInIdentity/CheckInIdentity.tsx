import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppIcon from '@components/AppIcon';
import { Button } from '@components/common/Button';
import { Modal } from '@components/common/Modal';
import { completeCheckIn, getCheckInEnrolment } from '@utils/checkIn';
import {
  createUploadForms,
  formatIdentityVerificationError,
  getImageProblemGuidance,
  submitVerification,
  uploadToS3,
} from '@services/identityVerification/identityVerification';
import {
  IdentityVerificationStatus,
  type VerificationStatus,
} from '@services/enrolment/types/identityVerification.types';

type CaptureTarget = 'document' | 'portrait';

// Camera error types
enum CameraErrorType {
  NOT_SUPPORTED = 'not_supported',
  PERMISSION_DENIED = 'permission_denied',
  DEVICE_NOT_FOUND = 'device_not_found',
  UNKNOWN = 'unknown',
}

const CAMERA_ERRORS = {
  [CameraErrorType.NOT_SUPPORTED]:
    'Your browser does not support camera access. Please use a modern browser or upload a file.',
  [CameraErrorType.PERMISSION_DENIED]:
    'Camera permission denied. Please allow camera access in your browser settings and try again.',
  [CameraErrorType.DEVICE_NOT_FOUND]:
    'No camera found on your device. Please check your device settings or upload a file.',
  [CameraErrorType.UNKNOWN]: 'Could not open your camera. Please try again or upload a file instead.',
};

const MAX_CAMERA_RETRIES = 3;

// Upload limits
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg'];

const FILE_TOO_LARGE = `File size exceeds ${MAX_FILE_SIZE_MB} MB limit.`;
const INVALID_IMAGE_FORMAT = 'Only JPEG images are accepted.';

function validateImageFile(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return INVALID_IMAGE_FORMAT;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return FILE_TOO_LARGE;
  }
  return null;
}

/**
 * Classify camera error based on error type and properties
 */
function classifyCameraError(error: unknown): CameraErrorType {
  if (!navigator.mediaDevices?.getUserMedia) {
    return CameraErrorType.NOT_SUPPORTED;
  }

  const err = error as { name?: string; message?: string } | null;
  const errorName = err?.name || '';
  const errorMessage = err?.message || '';

  if (
    errorName === 'NotAllowedError' ||
    errorMessage.includes('Permission denied') ||
    errorMessage.includes('permission')
  ) {
    return CameraErrorType.PERMISSION_DENIED;
  }

  if (
    errorName === 'NotFoundError' ||
    errorMessage.includes('Requested device not found') ||
    errorMessage.includes('no camera')
  ) {
    return CameraErrorType.DEVICE_NOT_FOUND;
  }

  return CameraErrorType.UNKNOWN;
}

function UploadField({
  id,
  icon,
  title,
  cameraLabel,
  retakeLabel,
  file,
  onTakePhoto,
  onFileChange,
  onError,
}: {
  id: string;
  icon: 'identification' | 'user';
  title: string;
  cameraLabel: string;
  retakeLabel: string;
  file: File | null;
  onTakePhoto: () => void;
  onFileChange: (file: File | null) => void;
  onError?: (error: string) => void;
}) {
  const guidanceItems =
    id === 'identityDocument'
      ? [
          'Centre your document in the frame',
          'Ensure all four corners are visible',
          'Avoid glare and reflections',
          'Hold the document steady',
        ]
      : ['Centre your face in the frame', 'Look directly at the camera', 'Good lighting preferred', 'No glasses or face coverings'];

  return (
    <div
      className={`flex flex-col min-h-80 p-4 rounded-lg border shadow-card ${
        file ? 'border-success/40 bg-surface-success-light/40' : 'border-border-default bg-surface'
      }`}
    >
      <h2 className="mb-3 text-base font-bold text-ink">{title}</h2>

      <Button
        variant="outline"
        fullWidth
        onClick={onTakePhoto}
        className="gap-2 min-h-11 rounded-full! border! border-brand-primary/40! bg-surface-brand! text-ink! hover:bg-cream! font-bold"
      >
        <AppIcon name="camera" size={16} />
        {file ? retakeLabel : cameraLabel}
      </Button>

      <div className="flex flex-1 flex-col items-center justify-center min-h-52 mt-3 px-4 py-6 rounded-md border border-dashed border-brand-primary/50 bg-surface-subtle text-center">
        <span className="mb-2.5 text-brand-primary">
          <AppIcon name={icon} size={28} />
        </span>
        {file ? (
          <p className="max-w-full mb-2.5 text-sm font-semibold text-ink truncate">✓ {file.name}</p>
        ) : (
          <>
            <p className="mb-3 text-xs text-slate font-semibold">Photo guidance:</p>
            <ul className="mb-3 text-xs text-slate text-left">
              {guidanceItems.map((item, idx) => (
                <li key={idx} className="mb-1 flex gap-1.5">
                  <span className="flex-shrink-0">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mb-2.5 text-xs text-slate">No photo yet</p>
          </>
        )}
        <div className="flex items-center gap-2 w-36 mb-2.5" aria-hidden="true">
          <span className="flex-1 h-px bg-border-alt" />
          <span className="text-xs text-slate">OR</span>
          <span className="flex-1 h-px bg-border-alt" />
        </div>
        <input
          id={id}
          name={id}
          type="file"
          accept="image/jpeg"
          onChange={(event) => {
            const selectedFile = event.target.files?.[0] ?? null;
            if (selectedFile) {
              const error = validateImageFile(selectedFile);
              if (error) {
                event.target.value = '';
                onError?.(error);
                return;
              }
              onFileChange(selectedFile);
            }
          }}
          className="sr-only peer"
        />
        <label
          htmlFor={id}
          className="px-4 py-2 rounded-sm border border-brand-primary/40 bg-surface text-sm font-bold text-ink cursor-pointer transition-colors hover:bg-surface-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-border-default"
        >
          {file ? 'Replace file' : 'Upload file'}
        </label>
      </div>
    </div>
  );
}

export default function CheckInIdentity() {
  const navigate = useNavigate();
  const [selfie, setSelfie] = useState<File | null>(null);
  const [identityDocument, setIdentityDocument] = useState<File | null>(null);
  const [captureTarget, setCaptureTarget] = useState<CaptureTarget | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraErrorType, setCameraErrorType] = useState<CameraErrorType | null>(null);
  const [cameraRetryCount, setCameraRetryCount] = useState(0);
  const [cameraRetryNonce, setCameraRetryNonce] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imageProblems, setImageProblems] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Open the camera while the capture dialog is open; always release it on close.
  useEffect(() => {
    if (!captureTarget) return;
    let active = true;
    let opened: MediaStream | null = null;
    setCameraError(null);
    setCameraErrorType(null);
    setCameraReady(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      const errorType = CameraErrorType.NOT_SUPPORTED;
      setCameraErrorType(errorType);
      setCameraError(CAMERA_ERRORS[errorType]);
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: captureTarget === 'portrait' ? 'user' : 'environment' },
        audio: false,
      })
      .then((mediaStream) => {
        if (!active) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        opened = mediaStream;
        setStream(mediaStream);
        setCameraRetryCount(0); // Reset retry count on successful stream
      })
      .catch((error) => {
        if (active) {
          const errorType = classifyCameraError(error);
          setCameraErrorType(errorType);
          setCameraError(CAMERA_ERRORS[errorType]);
        }
      });

    return () => {
      active = false;
      opened?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [captureTarget, cameraRetryNonce]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);

  const handleCameraRetry = () => {
    if (cameraRetryCount < MAX_CAMERA_RETRIES) {
      setCameraRetryCount((prev) => prev + 1);
      setCameraRetryNonce((prev) => prev + 1);
    }
  };

  const openCamera = (target: CaptureTarget) => {
    setCameraRetryCount(0);
    setCaptureTarget(target);
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !captureTarget || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const target = captureTarget;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const photo = new File([blob], `${target}-photo.jpg`, { type: 'image/jpeg' });
        if (target === 'portrait') setSelfie(photo);
        else setIdentityDocument(photo);
        setUploadError(null);
        setImageProblems([]);
        setCaptureTarget(null);
      },
      'image/jpeg',
      0.92
    );
  };

  const getReasonCodeMessage = (reasonCode: string | undefined): string => {
    if (!reasonCode) return '';
    const messages: Record<string, string> = {
      DOCUMENT_NOT_GENUINE: 'Your document did not pass our security checks.',
      DOCUMENT_EXPIRED: 'Your document has expired.',
      FACE_NOT_MATCHED: 'The face in your photo does not match your document.',
      CHECK_NOT_DONE: 'We could not complete the verification. Please try again.',
      NAME_MISMATCH: 'The name on your document does not match your profile.',
      DATE_OF_BIRTH_MISMATCH: 'The date of birth on your document does not match your profile.',
    };
    return messages[reasonCode] || 'Verification could not be completed.';
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selfie || !identityDocument || isSubmitting) return;

    const enrolmentId = getCheckInEnrolment();
    if (!enrolmentId) {
      setUploadError('No active enrolment found. Please go back and try again.');
      setImageProblems([]);
      return;
    }

    setIsSubmitting(true);
    setUploadError(null);
    setImageProblems([]);

    try {
      // Step 1: Create upload forms
      const uploadForms = await createUploadForms(enrolmentId);

      // Step 2: Upload document image to S3
      await uploadToS3(
        uploadForms.documentUpload.presignedUrl,
        uploadForms.documentUpload.fields,
        identityDocument
      );

      // Step 3: Upload selfie to S3
      await uploadToS3(
        uploadForms.portraitUpload.presignedUrl,
        uploadForms.portraitUpload.fields,
        selfie
      );

      // Step 4: Submit verification
      const verificationResult = await submitVerification(enrolmentId, uploadForms.uploadId);
      setVerificationStatus(verificationResult);

      // Handle different verification statuses
      switch (verificationResult.status) {
        case IdentityVerificationStatus.VERIFIED:
          // Mark check-in as complete and navigate
          completeCheckIn(enrolmentId);
          navigate('/dashboard', { replace: true });
          break;

        case IdentityVerificationStatus.FAILED: {
          // Show failure reason and attempt count
          const reasonMsg = getReasonCodeMessage(verificationResult.reasonCode);
          const attemptsMsg =
            verificationResult.attemptsRemaining > 0
              ? `You have ${verificationResult.attemptsRemaining} attempt${verificationResult.attemptsRemaining === 1 ? '' : 's'} remaining.`
              : 'You have no attempts remaining.';
          setUploadError(`${reasonMsg} ${attemptsMsg}`);
          // Stay on page; allow retry if attempts remain
          break;
        }

        case IdentityVerificationStatus.PENDING_REVIEW: {
          // Show pending review message, do not navigate
          const reviewMsg = getReasonCodeMessage(verificationResult.reasonCode);
          setUploadError(
            `${reviewMsg} Your verification is under review. You'll be notified when it's complete.`
          );
          break;
        }

        default:
          // Should not reach here with valid backend response
          setUploadError('An unexpected verification status was returned.');
      }
    } catch (error: unknown) {
      console.error('Identity verification failed:', error);
      const formatted = formatIdentityVerificationError(error);
      setUploadError(formatted.message);
      setImageProblems(formatted.imageProblems);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="max-w-[860px] mx-auto pb-12 px-4 sm:px-6 md:px-4">
        <div className="flex items-center gap-4 mb-6 md:items-start">
          <div className="inline-flex items-center justify-center w-[46px] h-[46px] flex-shrink-0 rounded-[10px] bg-brand-primary text-white shadow-[0_6px_16px_rgba(235,121,0,0.2)]">
            <AppIcon name="identification" size={24} />
          </div>
          <div>
            <p className="mb-0.75 text-[10px] font-black text-brand-primary uppercase tracking-[0.09em]">Test check-in</p>
            <h1 className="mb-1 text-[26px] font-black text-ink md:text-[26px]">Verify your identity</h1>
            <span className="block text-[13px] text-slate">Take a clear photo of yourself and upload an accepted identity document.</span>
          </div>
        </div>

        <div className="relative grid grid-cols-2 gap-0 mb-6">
          <div className="absolute top-4 left-1/4 right-1/4 h-0.5 bg-border-alt z-0" />
          <div className="relative z-10 flex flex-col items-center gap-1.25 text-slate">
            <span className="inline-flex items-center justify-center w-8 h-8 border-2 border-transparent rounded-full bg-brand-primary text-white text-[11px] font-black">✓</span>
            <p className="text-[11px] font-bold">About you</p>
          </div>
          <div className="relative z-10 flex flex-col items-center gap-1.25 text-brand-primary">
            <span className="inline-flex items-center justify-center w-8 h-8 border-2 border-transparent rounded-full bg-brand-primary text-white text-[11px] font-black">2</span>
            <p className="text-[11px] font-bold">Identity check</p>
          </div>
        </div>

        <section className="border-[1.5px] border-brand-primary/24 rounded-[16px] bg-surface-brand shadow-none mb-5 px-6 py-5.5" aria-labelledby="checkin-instructions-title">
          <h2 id="checkin-instructions-title" className="mb-3.5 text-[14px] font-black text-ink">
            Before you proceed, please read the following instructions:
          </h2>
          <ul className="flex flex-col gap-2.75 pl-5 list-disc">
            <li className="text-brand-primary text-[12px] font-black pl-0.75">
              <strong>Photo of yourself</strong>
              <span className="block mt-0.5 text-slate font-normal leading-[1.55]">
                Remove glasses or face coverings and centre your face in the on-screen circle.
              </span>
            </li>
            <li className="text-brand-primary text-[12px] font-black pl-0.75">
              <strong>Photo of your Identity documents</strong>
              <span className="block mt-0.5 text-slate font-normal leading-[1.55]">
                Your original identity documents should be taken against a plain background.
              </span>
            </li>
          </ul>
        </section>

        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <UploadField
              id="identityDocument"
              icon="identification"
              title="Document image"
              cameraLabel="Take photo"
              retakeLabel="Retake photo"
              file={identityDocument}
              onTakePhoto={() => openCamera('document')}
              onFileChange={(selected) => {
                setIdentityDocument(selected);
                setUploadError(null);
                setImageProblems([]);
              }}
              onError={(err) => {
                setUploadError(err);
                setImageProblems([]);
              }}
            />
            <UploadField
              id="selfie"
              icon="user"
              title="Portrait image"
              cameraLabel="Take selfie"
              retakeLabel="Retake selfie"
              file={selfie}
              onTakePhoto={() => openCamera('portrait')}
              onFileChange={(selected) => {
                setSelfie(selected);
                setUploadError(null);
                setImageProblems([]);
              }}
              onError={(err) => {
                setUploadError(err);
                setImageProblems([]);
              }}
            />
          </div>

          <Modal
            isOpen={captureTarget !== null}
            onClose={() => setCaptureTarget(null)}
            title={captureTarget === 'portrait' ? 'Take a selfie' : 'Take a photo of your document'}
            className="max-w-xl!"
          >
            {cameraError ? (
              <div className="space-y-4">
                <p role="alert" className="text-sm text-error font-medium">
                  {cameraError}
                </p>
                {cameraErrorType !== CameraErrorType.NOT_SUPPORTED && cameraRetryCount < MAX_CAMERA_RETRIES && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate">
                      Attempt {cameraRetryCount + 1} of {MAX_CAMERA_RETRIES}
                    </p>
                    <Button variant="primary" fullWidth onClick={handleCameraRetry}>
                      Retry Camera
                    </Button>
                  </div>
                )}
                {cameraRetryCount >= MAX_CAMERA_RETRIES && (
                  <p className="text-xs text-slate font-medium">
                    Unable to access camera after {MAX_CAMERA_RETRIES} attempts. Please use file upload instead.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative bg-ink rounded-md overflow-hidden">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={() => setCameraReady(true)}
                    aria-label="Camera preview"
                    className={`w-full aspect-video bg-ink object-cover ${
                      captureTarget === 'portrait' ? '-scale-x-100' : ''
                    }`}
                  />
                  {/* Alignment frame overlay */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    {captureTarget === 'portrait' ? (
                      // Circular frame for selfie
                      <div className="relative w-48 h-48 border-4 border-brand-primary rounded-full opacity-40" />
                    ) : (
                      // Rectangular frame for document
                      <div className="relative w-56 h-80 border-4 border-brand-primary opacity-40">
                        <div className="absolute top-2 left-2 w-6 h-6 border-t-2 border-l-2 border-brand-primary" />
                        <div className="absolute top-2 right-2 w-6 h-6 border-t-2 border-r-2 border-brand-primary" />
                        <div className="absolute bottom-2 left-2 w-6 h-6 border-b-2 border-l-2 border-brand-primary" />
                        <div className="absolute bottom-2 right-2 w-6 h-6 border-b-2 border-r-2 border-brand-primary" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Guidance text */}
                <div className="bg-surface-brand border border-brand-primary/20 rounded-lg p-3">
                  {captureTarget === 'portrait' ? (
                    <div className="text-xs text-slate space-y-1">
                      <p className="font-semibold text-ink">Take a clear selfie:</p>
                      <ul className="list-disc list-inside space-y-0.5">
                        <li>Centre your face in the circle</li>
                        <li>Good lighting and no shadows</li>
                        <li>Remove glasses if possible</li>
                        <li>No face coverings</li>
                      </ul>
                    </div>
                  ) : (
                    <div className="text-xs text-slate space-y-1">
                      <p className="font-semibold text-ink">Take a clear photo of your document:</p>
                      <ul className="list-disc list-inside space-y-0.5">
                        <li>Align document within the frame</li>
                        <li>All four corners must be visible</li>
                        <li>Avoid glare and reflections</li>
                        <li>Use plain background</li>
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!cameraError && (
              <div className="flex justify-end gap-3 mt-4">
                <Button variant="secondary" onClick={() => setCaptureTarget(null)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={capturePhoto} disabled={!cameraReady}>
                  Capture photo
                </Button>
              </div>
            )}

            {cameraError && (
              <div className="flex justify-end gap-3 mt-4">
                <Button variant="secondary" onClick={() => setCaptureTarget(null)}>
                  Close
                </Button>
              </div>
            )}
          </Modal>

          {/* Error message display */}
          {uploadError && (
            <div
              role="alert"
              className="mb-4 px-4 py-3 rounded-lg bg-error/10 border border-error/20 text-error text-[13px]"
            >
              <p className="font-semibold">{uploadError}</p>
              {imageProblems.length > 0 && (
                <ul className="mt-2 list-disc list-inside space-y-1 text-[12px]">
                  {imageProblems.map((problem) => {
                    const guidance = getImageProblemGuidance(problem);
                    return <li key={problem}>{guidance ?? problem}</li>;
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Attempts remaining display for FAILED status */}
          {verificationStatus?.status === IdentityVerificationStatus.FAILED &&
            verificationStatus.attemptsRemaining > 0 && (
              <div className="mb-4 px-4 py-3 rounded-lg bg-warning/10 border border-warning/20 text-warning text-[13px]">
                {verificationStatus.attemptsRemaining} attempt{verificationStatus.attemptsRemaining === 1 ? '' : 's'}{' '}
                remaining.
              </div>
            )}

          <div className="flex items-start gap-2.25 mt-4 px-3.5 py-3 rounded-lg bg-surface-light text-slate text-[11px]">
            <span className="inline-flex items-center justify-center w-[17px] h-[17px] flex-shrink-0 rounded-full bg-slate text-white text-[10px] font-black">i</span>
            <p>Your photos are used only to verify your identity for this test.</p>
          </div>

          <div className="flex items-center justify-between gap-4 mt-7 pt-5.5 border-t border-border-alt md:flex-row flex-col-reverse md:items-center">
            <Link to="/check-in/about" className="text-slate text-[12px] font-bold no-underline">Back</Link>
            <button 
              type="submit" 
              disabled={!selfie || !identityDocument || isSubmitting || (verificationStatus?.status === IdentityVerificationStatus.FAILED && verificationStatus.attemptsRemaining === 0) || verificationStatus?.status === IdentityVerificationStatus.PENDING_REVIEW} 
              className="min-h-[42px] px-5 py-2.75 rounded-[10px] border-none bg-brand-primary text-white cursor-pointer text-[13px] font-black hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed disabled:saturate-55 w-full md:w-auto"
            >
              {isSubmitting ? 'Verifying...' : 'Complete check-in'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
