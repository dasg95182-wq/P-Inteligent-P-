import { useState } from "react";
import { Check, Download, Share2 } from "lucide-react";

interface EditedImageCardProps {
  dataUrl: string;
  mimeType?: string;
  alt?: string;
}

function mimeToExtension(mimeType?: string): string {
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function dataUrlToBlob(dataUrl: string, fallbackMime = "image/png"): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header?.match(/data:([^;]+);base64/);
  const mime = mimeMatch?.[1] || fallbackMime;
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function EditedImageCard({
  dataUrl,
  mimeType = "image/png",
  alt = "Edited image from Philos",
}: EditedImageCardProps) {
  const [shareNote, setShareNote] = useState<string | null>(null);

  const ext = mimeToExtension(mimeType);
  const fileName = `philos-edited-${Date.now()}.${ext}`;

  const handleDownload = () => {
    try {
      const blob = dataUrlToBlob(dataUrl, mimeType);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  const handleShare = async () => {
    try {
      const blob = dataUrlToBlob(dataUrl, mimeType);
      const file = new File([blob], fileName, { type: blob.type || mimeType });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          title: "Philos Edited Photo",
          files: [file],
        });
        setShareNote("Shared");
        window.setTimeout(() => setShareNote(null), 2000);
        return;
      }

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: "Philos Edited Photo",
          text: "Edited with Philos",
        });
        setShareNote("Shared");
        window.setTimeout(() => setShareNote(null), 2000);
        return;
      }

      handleDownload();
      setShareNote("Saved");
      window.setTimeout(() => setShareNote(null), 2200);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      handleDownload();
      setShareNote("Saved");
      window.setTimeout(() => setShareNote(null), 2200);
    }
  };

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#121212] inline-block max-w-full">
        <img
          src={dataUrl}
          alt={alt}
          className="block max-h-[380px] w-auto max-w-[min(100%,340px)] object-contain"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          className="min-h-[34px] px-3.5 py-1.5 rounded-full bg-white text-black hover:bg-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download</span>
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="min-h-[34px] px-3.5 py-1.5 rounded-full bg-[#1a1a1a] border border-white/20 text-white hover:bg-white/12 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          {shareNote ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
          <span>{shareNote || "Share"}</span>
        </button>
      </div>
    </div>
  );
}
