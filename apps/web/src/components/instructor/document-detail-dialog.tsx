"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { ChevronLeft, ChevronRight, FileText, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import type { DocumentDetail, DocumentRun } from "@/lib/types";
import { Dialog, ErrorNotice, SkeletonText } from "../ui";
import { RichText } from "@/components/ui/rich-text";
import { readableError, typeLabel, unitLabel } from "./materials/document-status";

type Unit = NonNullable<DocumentDetail["extraction"]>["units"][number];

// PDFs are read page by page, text files in line ranges, and images as one block of text.
function unitHeading(unit: Unit) {
  if (unit.locator.page) return `Page ${unit.locator.page}`;
  if (unit.locator.line_start) return `Lines ${unit.locator.line_start}-${unit.locator.line_end}`;
  return "Image text";
}

export function DocumentDetailDialog({ courseId, document, onClose }: { courseId: string; document: DocumentRun; onClose: () => void }) {
  const { data, error, isLoading, mutate } = useSWR<DocumentDetail>(`/api/instructor/courses/${courseId}/documents/${document.document_id}`, api);
  const units = data?.extraction?.units ?? [];
  const meta = [
    document.metadata.week ? `Week ${document.metadata.week}` : "No week",
    typeLabel(document.metadata.kind),
    unitLabel(document.filename, data?.extraction ? units.length : document.unit_count),
  ].filter(Boolean).join(" · ");

  return (
    <Dialog title={document.filename} eyebrow={meta} onClose={onClose} wide>
      <div className="document-detail">
        {isLoading ? (
          <SkeletonText lines={8} label="Loading document" />
        ) : error ? (
          <ErrorNotice message={error.message} onRetry={() => void mutate()} />
        ) : data?.extraction ? (
          <>
            {data.extraction.warnings.length > 0 && (
              <details className="extraction-notes">
                <summary>Extraction notes ({data.extraction.warnings.length})</summary>
                <ul>
                  {data.extraction.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              </details>
            )}
            {units.length === 0 ? (
              <p className="py-8 text-muted">No text was found in this document.</p>
            ) : (
              <>
                {units.length > 1 && <UnitPager units={units} />}
                {units.map((unit) => (
                  <section className="source-unit" key={unit.id} id={`unit-${unit.id}`}>
                    <h3>
                      <FileText size={15} aria-hidden />
                      {unitHeading(unit)}
                    </h3>
                    {unit.warnings.map((warning, index) => (
                      <p className="unit-warning" key={index}>
                        <TriangleAlert size={14} aria-hidden /> {warning}
                      </p>
                    ))}
                    {unit.text ? <RichText text={unit.text} block /> : <p>No text extracted.</p>}
                  </section>
                ))}
              </>
            )}
          </>
        ) : (
          <ErrorNotice
            message={
              data?.run.status === "processing"
                ? "This document is still processing."
                : readableError(data?.run.error ?? null) || "This file could not be processed. Upload it again to retry."
            }
          />
        )}
      </div>
      <div className="dialog-footer">
        <button className="button secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}

/**
 * One bar pinned to the top of the viewer: previous, a dropdown of every page (or line range) and next.
 * Every unit still scrolls below. The dropdown follows the unit at the top as you scroll.
 */
function UnitPager({ units }: { units: Unit[] }) {
  const ref = useRef<HTMLElement>(null);
  const jumpedAt = useRef(0);
  const [current, setCurrent] = useState(0);
  // "Page 14 of 61" when every page has text. When some pages are missing, count the entries instead ("3 of 5").
  const everyPage = units.every((unit, i) => Number(unit.locator.page) === i + 1);

  useEffect(() => {
    const bar = ref.current;
    const scroller = bar?.closest("dialog");
    if (!bar || !scroller) return;
    const onScroll = () => {
      // A jump scrolls smoothly; let it land on the chosen page rather than following it on the way.
      if (Date.now() - jumpedAt.current < 800) return;
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      const line = bar.getBoundingClientRect().bottom + 8;
      let index = 0;
      units.forEach((unit, i) => {
        const section = window.document.getElementById(`unit-${unit.id}`);
        if (section && section.getBoundingClientRect().top <= line) index = i;
      });
      setCurrent(atEnd ? units.length - 1 : index);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [units]);

  const go = (index: number) => {
    const target = Math.min(units.length - 1, Math.max(0, index));
    jumpedAt.current = Date.now();
    setCurrent(target);
    window.document.getElementById(`unit-${units[target].id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <nav className="unit-pager" aria-label="Jump to" ref={ref}>
      <button type="button" className="icon-button" aria-label="Previous" disabled={current === 0} onClick={() => go(current - 1)}>
        <ChevronLeft size={18} />
      </button>
      <select aria-label="Go to" value={current} onChange={(event) => go(Number(event.target.value))}>
        {units.map((unit, i) => (
          <option key={unit.id} value={i}>
            {unitHeading(unit)}
          </option>
        ))}
      </select>
      <span className="unit-pager-count">{everyPage ? `of ${units.length}` : `${current + 1} of ${units.length}`}</span>
      <button type="button" className="icon-button" aria-label="Next" disabled={current === units.length - 1} onClick={() => go(current + 1)}>
        <ChevronRight size={18} />
      </button>
    </nav>
  );
}
