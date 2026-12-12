import axiosClient from "./axiosClient";

export type StoredFile = {
  id: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
};

// Must match MAX_FILE_BYTES in backend/src/files/file-types.ts.
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`;
}

// Found before uploading; the server checks the size and real type again.
export function fileProblem(file: { name: string; size: number }) {
  if (!file.size) return `"${file.name}" is empty.`;
  if (file.size > MAX_FILE_BYTES)
    return `"${file.name}" is ${formatFileSize(file.size)}. The limit is ${formatFileSize(MAX_FILE_BYTES)}.`;
  return "";
}

export async function uploadFile(
  file: File,
  onProgress: (percent: number) => void,
): Promise<StoredFile> {
  const body = new FormData();
  body.append("file", file);
  const response = await axiosClient.post<StoredFile>("/files", body, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: ({ loaded, total }) =>
      onProgress(total ? Math.round((loaded / total) * 100) : 0),
  });
  return response.data;
}

// Files need the session token, so pages load them here instead of using the
// API address directly in a link or an <audio> element.
export async function loadFile(
  id: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await axiosClient.get<Blob>(
    `/files/${encodeURIComponent(id)}`,
    { responseType: "blob", signal },
  );
  return response.data;
}
