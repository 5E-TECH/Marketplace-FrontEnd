import { useEffect, useRef, useState } from 'react';
import { useUploadProductImageMutation } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import type { ProductDraftImage } from '../../../features/wholesalerCabinet/lib/productDraft';
import { getApiErrorMessage } from '../../../shared/api/apiError';

/** Backend (`POST /wholesaler/products/media`): JPEG, PNG, WEBP, 10 MB gacha. */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export interface PendingImage {
  id: string;
  file: File;
  progress: number;
  status: 'uploading' | 'failed' | 'invalid';
  problem: 'type' | 'size' | 'network' | null;
  reason: string | null;
}

/**
 * Rasm yuklash navbati (optovik-taklif 1.3): fayllar navbat bilan yuklanadi (foiz bilan); yuklangani formaga qo'shiladi,
 * yiqilgani — «Qayta urinish», noto'g'ri turi yoki hajmi — tushuntirish bilan. Sahifadan chiqsa yuklash to'xtaydi.
 */
export function useImageUploads(onUploaded: (image: ProductDraftImage) => void) {
  const upload = useUploadProductImageMutation();
  const [pending, setPending] = useState<PendingImage[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const uploaded = useRef(onUploaded);
  useEffect(() => {
    uploaded.current = onUploaded;
  }, [onUploaded]);
  useEffect(() => {
    const active = controllers.current;
    return () => active.forEach((controller) => controller.abort());
  }, []);

  const patch = (id: string, change: Partial<PendingImage>) => setPending((items) => items.map((item) => (item.id === id ? { ...item, ...change } : item)));

  // Navbat bilan (bittadan): rasmlar tanlangan tartibda qo'shiladi — birinchisi «Asosiy» bo'lib qoladi.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const start = (item: PendingImage) => {
    const controller = new AbortController();
    controllers.current.set(item.id, controller);
    queue.current = queue.current.then(() => {
      if (controller.signal.aborted) return undefined;
      return upload
        .mutateAsync({ file: item.file, signal: controller.signal, onProgress: (progress) => patch(item.id, { progress }) })
        .then((result) => {
          setPending((items) => items.filter((entry) => entry.id !== item.id));
          uploaded.current({ url: result.url, fileName: result.fileName || item.file.name });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          patch(item.id, { status: 'failed', problem: 'network', reason: getApiErrorMessage(error) });
        })
        .finally(() => controllers.current.delete(item.id));
    });
  };

  return {
    pending,
    uploading: pending.some((item) => item.status === 'uploading'),
    add: (files: readonly File[]) => {
      const items = files.map((file): PendingImage => {
        const problem = !IMAGE_TYPES.includes(file.type) ? 'type' : file.size > IMAGE_MAX_BYTES ? 'size' : null;
        return { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, file, progress: 0, status: problem ? 'invalid' : 'uploading', problem, reason: null };
      });
      setPending((current) => [...current, ...items]);
      items.filter((item) => item.status === 'uploading').forEach(start);
    },
    retry: (id: string) => {
      const item = pending.find((entry) => entry.id === id);
      if (!item || item.status !== 'failed') return;
      const next = { ...item, status: 'uploading' as const, progress: 0, problem: null, reason: null };
      patch(id, next);
      start(next);
    },
    remove: (id: string) => {
      controllers.current.get(id)?.abort();
      setPending((items) => items.filter((item) => item.id !== id));
    },
  };
}
