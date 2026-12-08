"use client";

import { createContext, useContext, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { errorMessage } from "@/lib/api";
import { useToast } from "../ui/toast";
import type { DocumentRun } from "@/lib/types";

export type UploadItem = {
  id: string;
  courseId: string;
  file: File;
  kind: string;
  week: number | null;
  createdAt: string;
  phase: "queued" | "uploading" | "processing" | "failed";
  progress: number;
  error?: string;
};

type UploadQueue = {
  items: UploadItem[];
  enqueue: (
    courseId: string,
    files: File[],
    kind: string,
    week: number | null,
  ) => void;
  retry: (id: string) => void;
  dismiss: (id: string) => void;
};

const UploadContext = createContext<UploadQueue | null>(null);

export function UploadQueueProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const queue = useRef<UploadItem[]>([]);
  const running = useRef(false);
  const { mutate } = useSWRConfig();
  const toast = useToast();

  function save(next: UploadItem[]) {
    queue.current = next;
    setItems(next);
  }

  function update(id: string, change: Partial<UploadItem>) {
    save(
      queue.current.map((item) =>
        item.id === id ? { ...item, ...change } : item,
      ),
    );
  }

  function upload(item: UploadItem) {
    return new Promise<DocumentRun>((resolve, reject) => {
      const params = new URLSearchParams({
        filename: item.file.name,
        kind: item.kind,
      });
      if (item.week !== null) params.set("week", String(item.week));
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/instructor/courses/${item.courseId}/documents?${params}`);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.timeout = 600_000;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable)
          update(item.id, {
            progress: Math.round((event.loaded / event.total) * 100),
          });
      };
      xhr.upload.onload = () =>
        update(item.id, { phase: "processing", progress: 100 });
      xhr.onload = () => {
        try {
          const result = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300) resolve(result);
          else reject(new Error(errorMessage(result)));
        } catch {
          reject(new Error("Upload failed. Try again."));
        }
      };
      xhr.onerror = () =>
        reject(new Error("Connection interrupted. Try again."));
      xhr.ontimeout = () =>
        reject(
          new Error(
            "The request timed out. Processing may still finish, so dismiss this upload and check the materials list before you retry.",
          ),
        );
      xhr.send(item.file);
    });
  }

  async function run() {
    if (running.current) return;
    running.current = true;
    try {
      let item: UploadItem | undefined;
      while ((item = queue.current.find((entry) => entry.phase === "queued"))) {
        const uploadId = item.id;
        update(item.id, { phase: "uploading", progress: 0, error: undefined });
        const path = `/api/instructor/courses/${item.courseId}`;
        try {
          const result = await upload(item);
          if (result.status === "failed")
            throw new Error(result.error || "Extraction failed.");
          const completed = { ...result, size_bytes: item.file.size };
          await mutate<DocumentRun[]>(
            `${path}/documents`,
            (current = []) => [
              completed,
              ...current.filter(
                (doc) => doc.document_id !== completed.document_id,
              ),
            ],
            { revalidate: false },
          );
          void mutate(`${path}/documents/${result.document_id}`);
          save(queue.current.filter((entry) => entry.id !== uploadId));
          // Uploads carry on across pages, so say when each one lands.
          if (result.status === "needs_review") toast(`${item.file.name} needs review`, "info");
          else toast(`${item.file.name} is ready`);
        } catch (cause) {
          update(item.id, {
            phase: "failed",
            error: cause instanceof Error ? cause.message : "Upload failed.",
          });
          toast(`Couldn't add ${item.file.name}`, "danger");
        }
        void mutate(path);
        void mutate("/api/instructor/courses");
      }
    } finally {
      running.current = false;
    }
  }

  function enqueue(
    courseId: string,
    files: File[],
    kind: string,
    week: number | null,
  ) {
    if (
      files.some((file) =>
        queue.current.some(
          (item) => item.courseId === courseId && item.file.name === file.name,
        ),
      )
    )
      throw new Error(
        "A selected file is already in the upload queue. Retry or dismiss it in the materials list first.",
      );
    save([
      ...queue.current,
      ...files.map((file): UploadItem => ({
        id: crypto.randomUUID(),
        courseId,
        file,
        kind,
        week,
        createdAt: new Date().toISOString(),
        phase: "queued",
        progress: 0,
      })),
    ]);
    void run();
  }

  function retry(id: string) {
    if (
      !queue.current.some((item) => item.id === id && item.phase === "failed")
    )
      return;
    update(id, { phase: "queued", error: undefined });
    void run();
  }

  function dismiss(id: string) {
    const item = queue.current.find(
      (entry) => entry.id === id && entry.phase === "failed",
    );
    if (!item) return;
    save(queue.current.filter((entry) => entry.id !== id));
    void mutate(`/api/instructor/courses/${item.courseId}/documents`);
  }

  return (
    <UploadContext.Provider value={{ items, enqueue, retry, dismiss }}>
      {children}
    </UploadContext.Provider>
  );
}

export function useUploadQueue() {
  const queue = useContext(UploadContext);
  if (!queue) throw new Error("UploadQueueProvider is missing.");
  return queue;
}
