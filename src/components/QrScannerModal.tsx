import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import jsQR from "jsqr";
import { Camera, ImagePlus, QrCode, X } from "lucide-react";

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDecoded: (qrText: string) => void;
}

export function QrScannerModal({ isOpen, onClose, onDecoded }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualText, setManualText] = useState("");

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const submitDecoded = useCallback(
    (rawValue: string) => {
      const cleaned = rawValue.trim();
      if (!cleaned || handledRef.current) return;
      handledRef.current = true;
      stopCamera();
      onDecoded(cleaned);
    },
    [onDecoded, stopCamera]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      handledRef.current = false;
      setCameraError(null);
      return;
    }

    handledRef.current = false;
    setCameraError(null);
    let cancelled = false;
    let scanTimer: number | null = null;
    let detector: BarcodeDetectorLike | null = null;

    if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
      try {
        detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
    }

    const startCameraAndScan = async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraError("Camera access is unavailable here. Upload a QR image or paste QR text below.");
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        const scanFrame = async () => {
          if (cancelled || handledRef.current) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;

          if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
            if (detector) {
              try {
                const hits = await detector.detect(video);
                const raw = hits.find((h) => Boolean(h.rawValue?.trim()))?.rawValue;
                if (raw) {
                  submitDecoded(raw);
                  return;
                }
              } catch {
                // Fall back to jsQR below
              }
            }

            const width = Math.min(640, video.videoWidth);
            const scale = width / video.videoWidth;
            const height = Math.max(1, Math.round(video.videoHeight * scale));
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, width, height);
              const imgData = ctx.getImageData(0, 0, width, height);
              const qr = jsQR(imgData.data, width, height, {
                inversionAttempts: "dontInvert",
              });
              if (qr?.data) {
                submitDecoded(qr.data);
                return;
              }
            }
          }

          if (!cancelled && !handledRef.current) {
            scanTimer = window.setTimeout(() => {
              void scanFrame();
            }, 180);
          }
        };

        scanTimer = window.setTimeout(() => {
          void scanFrame();
        }, 250);
      } catch {
        if (!cancelled) {
          setCameraError(
            "Camera permission blocked or no camera detected. Upload a QR image or paste QR data below."
          );
        }
      }
    };

    void startCameraAndScan();

    return () => {
      cancelled = true;
      if (scanTimer !== null) {
        window.clearTimeout(scanTimer);
      }
      stopCamera();
    };
  }, [isOpen, stopCamera, submitDecoded]);

  const handleUploadQrFile = async (file: File) => {
    setCameraError(null);
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = async () => {
      try {
        if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
          try {
            const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
            const hits = await detector.detect(img);
            const raw = hits.find((h) => Boolean(h.rawValue?.trim()))?.rawValue;
            if (raw) {
              submitDecoded(raw);
              return;
            }
          } catch {
            // Fall through to jsQR
          }
        }

        const canvas = document.createElement("canvas");
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const qr = jsQR(imgData.data, canvas.width, canvas.height, {
            inversionAttempts: "attemptBoth",
          });
          if (qr?.data) {
            submitDecoded(qr.data);
            return;
          }
        }
        setCameraError("Could not detect a QR code in that image. Try a clearer crop.");
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setCameraError("Failed to read the selected image.");
    };
    img.src = objectUrl;
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    const value = manualText.trim();
    setManualText("");
    submitDecoded(value);
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR Code Scanner"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--hud-surface)] border border-[var(--hud-border-accent)] overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[var(--hud-accent)]/20 border border-[var(--hud-border-accent)] flex items-center justify-center text-[var(--hud-accent-text)]">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                QR Scanner · P.I
              </h2>
              <p className="text-xs text-slate-400">
                Point camera or upload a QR image — P will read & respond
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close QR scanner"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-[var(--hud-bg)] border border-white/10 aspect-square max-h-64 w-full flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? "opacity-100" : "opacity-0"}`}
            />
            <canvas ref={canvasRef} className="hidden" />
            {cameraActive && (
              <div
                aria-hidden="true"
                className="absolute inset-8 border-2 border-[var(--hud-accent-text)]/80 rounded-2xl pointer-events-none"
              />
            )}
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <Camera className="w-6 h-6 text-[var(--hud-accent-text)]" />
                <span>Starting camera...</span>
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 p-4 flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-300">
                <Camera className="w-6 h-6 text-amber-300" />
                <p>{cameraError}</p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--hud-surface-alt)] hover:brightness-110 border border-white/10 text-xs font-medium text-white inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-[var(--hud-accent-text)]" />
              <span>Scan from QR Image</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadQrFile(file);
                e.target.value = "";
              }}
            />
          </div>

          <form onSubmit={handleManualSubmit} className="flex items-center gap-2 pt-2 border-t border-white/8">
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Or paste QR link / UPI / text..."
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[var(--hud-bg)] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent-text)]"
            />
            <button
              type="submit"
              disabled={!manualText.trim()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[var(--hud-accent)] hover:bg-[var(--hud-accent-hover)] disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
            >
              Analyze
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
