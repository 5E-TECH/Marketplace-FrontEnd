import { useRef, useState } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useUploadDocumentMutation } from '../api/cabinetQueries';
import type { CabinetDocument, DocumentKind } from '../model/cabinetTypes';
import { checkDocumentFile } from './fileSize';

export type UploadItem =
  | { id: string; file: File; status: 'invalid'; reason: 'type' | 'size' }
  | { id: string; file: File; status: 'pending' }
  | { id: string; file: File; status: 'uploading'; progress: number }
  | { id: string; file: File; status: 'failed'; message: string }
  | { id: string; file: File; status: 'done'; document: CabinetDocument };

let uploadSeq = 0;

/**
 * Yopiq hujjat yuklash navbati (optovik-royxat 4-qadam, optovik-yopiq): tur va hajm oldindan tekshiriladi, keyin
 * policy → yopiq joy → tasdiqlash. `auto` — tanlangan zahoti yuklanadi; aks holda `start()` («Yuklash» tugmasi).
 */
export function useDocumentUploads({ kind, productId, auto = true, onUploaded }: { kind: DocumentKind; productId?: string; auto?: boolean; onUploaded?: (document: CabinetDocument) => void }) {
  const upload = useUploadDocumentMutation();
  const [items, setItems] = useState<UploadItem[]>([]);
  const controllers = useRef(new Map<string, AbortController>());

  const patch = (id: string, next: UploadItem) => setItems((current) => current.map((item) => (item.id === id ? next : item)));

  const run = (id: string, file: File, documentKind: DocumentKind = kind) => {
    const controller = new AbortController();
    controllers.current.set(id, controller);
    patch(id, { id, file, status: 'uploading', progress: 0 });
    // mutateAsync: bir nechta fayl parallel — har biri o'z natijasini oladi (mutate callback'i faqat oxirgisiga).
    upload
      .mutateAsync({ kind: documentKind, file, productId, signal: controller.signal, onProgress: (progress) => patch(id, { id, file, status: 'uploading', progress }) })
      .then((document) => {
        patch(id, { id, file, status: 'done', document });
        onUploaded?.(document);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) patch(id, { id, file, status: 'failed', message: getApiErrorMessage(error) });
      })
      .finally(() => controllers.current.delete(id));
  };

  const add = (files: File[]) => {
    const added: UploadItem[] = files.map((file) => {
      uploadSeq += 1;
      const id = `upload-${uploadSeq.toString()}`;
      const reason = checkDocumentFile(file);
      return reason ? { id, file, status: 'invalid', reason } : { id, file, status: 'pending' };
    });
    setItems((current) => (auto ? [...current, ...added] : added));
    if (auto) added.forEach((item) => item.status === 'pending' && run(item.id, item.file));
  };

  const remove = (id: string) => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const retry = (id: string) => {
    const item = items.find((entry) => entry.id === id);
    if (item) run(id, item.file);
  };

  /** «Yuklash» (oyna): kutayotgan fayllar tanlangan tur bilan. */
  const start = (documentKind: DocumentKind = kind) => items.forEach((item) => (item.status === 'pending' || item.status === 'failed') && run(item.id, item.file, documentKind));

  const reset = () => {
    controllers.current.forEach((controller) => controller.abort());
    controllers.current.clear();
    setItems([]);
  };

  return { items, add, remove, retry, start, reset, uploading: items.some((item) => item.status === 'uploading') };
}
