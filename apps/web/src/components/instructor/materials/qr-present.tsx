"use client";

import { useEffect, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { X } from "lucide-react";

// The QR code filling the screen, for projecting in a lecture theatre. Escape or Close ends it.
export function QrPresent({ url, title, caption, onClose }: { url: string; title: string; caption?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = ref.current;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="qr-present"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button type="button" className="button secondary qr-present-close" onClick={onClose}>
        <X size={17} aria-hidden />
        Close
      </button>
      <h2>{title}</h2>
      <div className="qr-present-code">
        <QRCodeSVG value={url} size={560} marginSize={2} level="M" title={title} />
      </div>
      {caption && <p>{caption}</p>}
      <p className="qr-present-url">{url}</p>
    </dialog>
  );
}
