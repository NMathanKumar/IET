import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppIcon from '@components/AppIcon';
import { Button } from '@components/common/Button';
import { Modal } from '@components/common/Modal';
import { completeCheckIn, getCheckInEnrolment } from '@utils/checkIn';

type CaptureTarget = 'document' | 'portrait';

const CAMERA_UNAVAILABLE =
  'We could not open your camera. Allow camera access in your browser, or upload a file instead.';

function UploadField({
  id,
  icon,
  title,
  cameraLabel,
  retakeLabel,
  file,
  onTakePhoto,
  onFileChange,
}: {
  id: string;
  icon: 'identification' | 'user';
  title: string;
  cameraLabel: string;
  retakeLabel: string;
  file: File | null;
  onTakePhoto: () => void;
  onFileChange: (file: File | null) => void;
}) {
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
          <p className="mb-2.5 text-xs text-slate">No photo yet</p>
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
          accept="image/jpeg,image/png"
          onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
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
  const videoRef = useRef<HTMLVideoElement>(null);

  // Open the camera while the capture dialog is open; always release it on close.
  useEffect(() => {
    if (!captureTarget) return;
    let active = true;
    let opened: MediaStream | null = null;
    setCameraError(null);
    setCameraReady(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(CAMERA_UNAVAILABLE);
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
      })
      .catch(() => {
        if (active) setCameraError(CAMERA_UNAVAILABLE);
      });

    return () => {
      active = false;
      opened?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [captureTarget]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);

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
        setCaptureTarget(null);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selfie || !identityDocument) return;
    // Photos stay in the browser — they are not uploaded until an identity API exists.
    const enrolmentId = getCheckInEnrolment();
    if (enrolmentId) completeCheckIn(enrolmentId);
    navigate('/dashboard', { replace: true });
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
              onTakePhoto={() => setCaptureTarget('document')}
              onFileChange={setIdentityDocument}
            />
            <UploadField
              id="selfie"
              icon="user"
              title="Portrait image"
              cameraLabel="Take selfie"
              retakeLabel="Retake selfie"
              file={selfie}
              onTakePhoto={() => setCaptureTarget('portrait')}
              onFileChange={setSelfie}
            />
          </div>

          <Modal
            isOpen={captureTarget !== null}
            onClose={() => setCaptureTarget(null)}
            title={captureTarget === 'portrait' ? 'Take a selfie' : 'Take a photo of your document'}
            className="max-w-xl!"
          >
            {cameraError ? (
              <p role="alert" className="mb-4 text-sm text-error">
                {cameraError}
              </p>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => setCameraReady(true)}
                aria-label="Camera preview"
                className={`w-full aspect-video mb-4 rounded-md bg-ink object-cover ${
                  captureTarget === 'portrait' ? '-scale-x-100' : ''
                }`}
              />
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setCaptureTarget(null)}>
                Cancel
              </Button>
              {!cameraError && (
                <Button variant="primary" onClick={capturePhoto} disabled={!cameraReady}>
                  Capture photo
                </Button>
              )}
            </div>
          </Modal>

          <div className="flex items-start gap-2.25 mt-4 px-3.5 py-3 rounded-lg bg-surface-light text-slate text-[11px]">
            <span className="inline-flex items-center justify-center w-[17px] h-[17px] flex-shrink-0 rounded-full bg-slate text-white text-[10px] font-black">i</span>
            <p>Your photos are used only to verify your identity for this test.</p>
          </div>

          <div className="flex items-center justify-between gap-4 mt-7 pt-5.5 border-t border-border-alt md:flex-row flex-col-reverse md:items-center">
            <Link to="/check-in/about" className="text-slate text-[12px] font-bold no-underline">Back</Link>
            <button type="submit" disabled={!selfie || !identityDocument} className="min-h-[42px] px-5 py-2.75 rounded-[10px] border-none bg-brand-primary text-white cursor-pointer text-[13px] font-black hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed disabled:saturate-55 w-full md:w-auto">
              Complete check-in
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
