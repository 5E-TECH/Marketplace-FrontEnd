/** «512 KB», «14 MB» — hujjat va rasm qatorlarida (optovik-royxat 4-qadam, optovik-yopiq). */
export function fileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024)).toString()} KB`;
  const mb = bytes / (1024 * 1024);
  return `${(mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)).toString()} MB`;
}

export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Yopiq hujjat (KYC, sertifikat): PDF, JPEG, PNG, 10 MB gacha (BE-30). Xato bo'lsa — sabab. */
export function checkDocumentFile(file: File): 'type' | 'size' | null {
  if (!(DOCUMENT_TYPES as readonly string[]).includes(file.type)) return 'type';
  if (file.size > DOCUMENT_MAX_BYTES) return 'size';
  return null;
}
