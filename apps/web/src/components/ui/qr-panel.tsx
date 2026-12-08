"use client";

import { QRCodeSVG } from "qrcode.react";
import { ExternalLink } from "lucide-react";
import { CopyField } from "./copy-field";

// A QR code with its real link and a Copy button. Used for checkpoint links and course
// enrolment links.
export function QrPanel({ url, title, note, qrTitle = "QR code", linkLabel = "Link", openLabel, size = 220, children }: {
  url: string;
  title?: string;
  note?: React.ReactNode;
  // Accessible name of the QR image, such as "Student checkpoint QR code".
  qrTitle?: string;
  linkLabel?: string;
  // Shows a button that opens the link in a new tab, such as "Open student page".
  openLabel?: string;
  size?: number;
  // Extra actions shown under the link.
  children?: React.ReactNode;
}) {
  return (
    <div className="qr-panel">
      <div className="qr-panel-code">
        <QRCodeSVG value={url} size={size} marginSize={2} level="M" title={qrTitle} />
      </div>
      {title && <h2>{title}</h2>}
      {note && <p>{note}</p>}
      <CopyField value={url} label={linkLabel} />
      {(openLabel || children) && (
        <div className="qr-panel-actions">
          {children}
          {openLabel && (
            <a className="button secondary" href={url} target="_blank" rel="noreferrer">
              {openLabel}
              <ExternalLink size={16} aria-hidden />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
