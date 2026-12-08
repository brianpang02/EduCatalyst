"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { LoaderCircle, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Course } from "@/lib/types";
import { Dialog, ErrorNotice, useToast } from "../../ui";

// Today's delete confirmation, shared by the course home's More menu and Settings.
export function DeleteCourseDialog({ course, onClose }: { course: Course; onClose: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const { mutate } = useSWRConfig();
  const router = useRouter();
  const toast = useToast();

  async function remove() {
    setDeleting(true);
    setError("");
    try {
      await api(`/api/instructor/courses/${course.id}`, { method: "DELETE" });
      void mutate("/api/instructor/courses");
      toast(`${course.code} deleted`);
      router.replace("/instructor");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t delete the course. Try again.");
      setDeleting(false);
    }
  }

  return (
    <Dialog title="Delete course?" onClose={onClose} busy={deleting}>
      <div className="form-body">
        <p>
          Delete &quot;{course.name}&quot; and all its documents? Original files and extracted content will be permanently removed. This cannot be undone.
        </p>
        {error && <ErrorNotice message={error} />}
      </div>
      <div className="dialog-footer">
        <button className="button secondary" disabled={deleting} onClick={onClose} autoFocus data-autofocus>
          Cancel
        </button>
        <button className="button danger" disabled={deleting} onClick={() => void remove()}>
          {deleting ? <LoaderCircle size={17} className="animate-spin" /> : <Trash2 size={17} />}
          {deleting ? "Deleting…" : "Delete course"}
        </button>
      </div>
    </Dialog>
  );
}
