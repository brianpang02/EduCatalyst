"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { CheckCircle2, CircleAlert, FolderOpen, Search, Trash2, Upload, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Course, DocumentRun } from "@/lib/types";
import { Dialog, EmptyState, ErrorNotice, PageHeader, Segmented, SkeletonHeader, SkeletonRows, useToast } from "../ui";
import { DocumentDetailDialog } from "./document-detail-dialog";
import { UploadDocumentsDialog } from "./upload-documents-dialog";
import { useUploadQueue } from "./upload-queue";
import { MATERIAL_TYPES } from "./materials/document-status";
import { MaterialRow, type LibraryDocument } from "./materials/material-row";

type Group = { week: number | null; documents: LibraryDocument[] };

// Weeks in increasing order, then the files without a week, which drafting never reads.
function groupByWeek(documents: LibraryDocument[]): Group[] {
  const groups = new Map<number | null, LibraryDocument[]>();
  for (const document of documents) {
    const week = document.metadata.week ?? null;
    groups.set(week, [...(groups.get(week) ?? []), document]);
  }
  return [...groups.entries()]
    .map(([week, documents]) => ({
      week,
      // Uploads in progress first, then files by name.
      documents: documents.sort((a, b) => Number(!a.upload) - Number(!b.upload) || a.filename.localeCompare(b.filename)),
    }))
    .sort((a, b) => (a.week ?? 99) - (b.week ?? 99));
}

export function MaterialsPage({ courseId }: { courseId: string }) {
  const base = `/api/instructor/courses/${courseId}`;
  const { data: course, error, isLoading, mutate: refreshCourse } = useSWR<Course>(base, api);
  const { data: documents = [], error: documentError, isLoading: loadingDocuments, mutate: refreshDocuments } = useSWR<DocumentRun[]>(
    course ? `${base}/documents` : null,
    api,
    { refreshInterval: (data) => (data?.some((document) => document.status === "processing") ? 3000 : 0) },
  );
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const { items, retry, dismiss } = useUploadQueue();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const linkedWeek = Number(params.get("week")) || null;

  const [uploading, setUploading] = useState(false);
  const [uploadWeek, setUploadWeek] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [selected, setSelected] = useState<DocumentRun | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRun | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // "Add materials for Week 6" links here with ?week=6: open the upload with that week chosen.
  // "Upload materials" on the course home uses ?upload=1. Either way the parameter is then
  // dropped so a refresh doesn't open it again.
  const linkedUpload = params.get("upload") === "1";
  useEffect(() => {
    if ((!linkedWeek && !linkedUpload) || !course) return;
    setUploadWeek(linkedWeek);
    setUploading(true);
    router.replace(pathname, { scroll: false });
  }, [linkedWeek, linkedUpload, course, router, pathname]);

  const uploads = items.filter((item) => item.courseId === courseId);
  const library: LibraryDocument[] = [
    ...uploads.map((item) => ({
      id: item.id, document_id: "", filename: item.file.name, created_at: item.createdAt,
      revision: 0, status: item.phase, size_bytes: item.file.size, error: item.error ?? null,
      metadata: { title: item.file.name, kind: item.kind, week: item.week }, upload: item,
    })),
    ...documents.filter((document) => !uploads.some((item) => item.file.name === document.filename)),
  ];
  const query = search.trim().toLowerCase();
  const filtered = library.filter(
    (document) => document.filename.toLowerCase().includes(query) && (!kind || document.metadata.kind === kind),
  );
  const activeUploads = uploads.filter((item) => item.phase !== "failed");
  // Failed and unreadable files both need a look, as counted on the course home and home cards.
  const reviewCount = documents.filter((document) => document.status === "needs_review" || document.status === "failed").length;
  const readyCount = documents.filter((document) => document.status === "extracted").length;

  function openUpload(week: number | null = null) {
    setUploadWeek(week);
    setUploading(true);
  }

  async function deleteDocument() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError("");
    const path = `${base}/documents/${deleteTarget.document_id}`;
    try {
      await api(path, { method: "DELETE" });
      await mutate(path, undefined, { revalidate: false });
      void refreshDocuments();
      void refreshCourse();
      void mutate("/api/instructor/courses");
      toast(`${deleteTarget.filename} deleted`);
      setDeleteTarget(null);
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : "Couldn't delete this document. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <section className="page materials-page">
        <SkeletonHeader label="Loading materials" />
        <SkeletonRows rows={6} label="Loading materials" />
      </section>
    );
  }
  if (error || !course) {
    return (
      <section className="page materials-page">
        <ErrorNotice message={error?.message ?? "Couldn't load this course."} onRetry={() => void refreshCourse()} />
      </section>
    );
  }

  return (
    <section className="page materials-page">
      <PageHeader
        title="Materials"
        meta={
          <>
            <span>
              {library.length} {library.length === 1 ? "file" : "files"} · lectures with a week are used to draft questions and personal reviews
            </span>
            {readyCount > 0 && (
              <span className="materials-ready-count">
                <CheckCircle2 size={15} aria-hidden />
                {readyCount} ready
              </span>
            )}
            {reviewCount > 0 && (
              <span className="materials-review-count">
                <CircleAlert size={15} aria-hidden />
                {reviewCount} {reviewCount === 1 ? "needs" : "need"} review
              </span>
            )}
          </>
        }
        actions={
          <button className="button primary" onClick={() => openUpload()}>
            <Upload size={17} aria-hidden />
            Upload materials
          </button>
        }
      />

      {activeUploads.length > 0 && (
        <div className="banner banner-info materials-upload-banner" role="status">
          <span className="chip-spinner" aria-hidden />
          <span>
            {activeUploads.length === 1 ? "1 file is uploading" : `${activeUploads.length} files are uploading`}. Keep this tab open until uploads finish. You can use
            other pages meanwhile.
          </span>
        </div>
      )}

      {library.length > 0 && (
        <div className="materials-toolbar">
          <label className="search-field">
            <Search size={17} aria-hidden />
            <input aria-label="Search materials" placeholder="Search materials" value={search} onChange={(event) => setSearch(event.target.value)} />
            {search && (
              <button className="icon-button small" aria-label="Clear search" onClick={() => setSearch("")}>
                <X size={15} />
              </button>
            )}
          </label>
          <div className="materials-types">
            <Segmented
              label="Filter by material type"
              value={kind}
              onChange={setKind}
              options={[{ value: "", label: "All" }, ...MATERIAL_TYPES.map((type) => ({ value: type.value as string, label: type.label }))]}
            />
          </div>
          <span className="materials-toolbar-count muted" aria-live="polite">
            {filtered.length} {filtered.length === 1 ? "file" : "files"}
          </span>
        </div>
      )}

      {documentError ? (
        <ErrorNotice message={documentError.message} onRetry={() => void refreshDocuments()} />
      ) : loadingDocuments && !uploads.length ? (
        <SkeletonRows rows={6} label="Loading materials" />
      ) : library.length === 0 ? (
        <EmptyState
          icon={<FolderOpen size={28} strokeWidth={1.5} />}
          title="No materials yet"
          body="Upload each week's lecture slides and give them their week. EduCatalyst drafts that week's checkpoint questions from them."
          action={
            <button className="button primary" onClick={() => openUpload()}>
              <Upload size={17} aria-hidden />
              Upload first materials
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={26} />}
          title="No matching materials"
          action={
            <button className="button secondary" onClick={() => { setSearch(""); setKind(""); }}>
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="card materials-list">
          <div className="material-head" aria-hidden>
            <span />
            <span>Name</span>
            <span>Type</span>
            <span>Added</span>
            <span>Status</span>
            <span />
          </div>
          {groupByWeek(filtered).map((group) => (
            <section key={group.week ?? "none"} className="material-group" aria-label={group.week ? `Week ${group.week}` : "No week"}>
              <header className={`material-group-head ${group.week === null ? "is-unused" : ""}`}>
                <h2>
                  {group.week ? `Week ${group.week}` : "No week"}
                  <span className="muted"> · {group.documents.length} {group.documents.length === 1 ? "file" : "files"}</span>
                </h2>
                {group.week === null ? (
                  <span className="material-group-note">
                    <CircleAlert size={14} aria-hidden />
                    Not used for drafting
                  </span>
                ) : (
                  <button className="button ghost small" onClick={() => openUpload(group.week)}>
                    <Upload size={15} aria-hidden />
                    Add to Week {group.week}
                  </button>
                )}
              </header>
              {group.documents.map((document) => (
                <MaterialRow
                  key={document.id}
                  document={document}
                  onView={() => setSelected(document as DocumentRun)}
                  onDelete={() => {
                    setDeleteError("");
                    setDeleteTarget(document as DocumentRun);
                  }}
                  onRetry={() => retry(document.id)}
                  onDismiss={() => dismiss(document.id)}
                />
              ))}
            </section>
          ))}
        </div>
      )}

      {uploading && <UploadDocumentsDialog course={course} week={uploadWeek} onClose={() => setUploading(false)} />}
      {selected && <DocumentDetailDialog courseId={courseId} document={selected} onClose={() => setSelected(null)} />}
      {deleteTarget && (
        <Dialog title="Delete document?" onClose={() => setDeleteTarget(null)} busy={deleting}>
          <div className="form-body">
            <p>
              Delete “{deleteTarget.filename}” and all its revisions? Original files and extracted content will be permanently removed. This
              cannot be undone.
            </p>
            {deleteError && <ErrorNotice message={deleteError} />}
          </div>
          <div className="dialog-footer">
            <button className="button secondary" disabled={deleting} onClick={() => setDeleteTarget(null)} autoFocus data-autofocus>
              Cancel
            </button>
            <button className="button danger" disabled={deleting} onClick={() => void deleteDocument()}>
              <Trash2 size={17} aria-hidden />
              {deleting ? "Deleting…" : "Delete document"}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
