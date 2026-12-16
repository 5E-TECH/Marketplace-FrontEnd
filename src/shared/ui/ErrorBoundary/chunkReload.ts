const CHUNK_RELOAD_KEY = 'elchi_chunk_reload';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

export function isChunkLoadError(error: Error): boolean {
  return /ChunkLoadError|Loading chunk|dynamically imported module|module script/i.test(
    `${error.name} ${error.message}`,
  );
}

/**
 * Deploydan keyin ochiq tab eski hashli lazy chunkni so‘rashi mumkin. Rad etilgan import cache'da qoladi, shu sabab
 * yangi index va bundle bir marta olinadi. Cooldown doimiy tarmoq xatosida reload siklini to‘xtatadi.
 * Sahifa qayta yuklansa — `true`.
 */
export function reloadAfterChunkError(error: Error): boolean {
  if (!isChunkLoadError(error)) return false;

  try {
    const previousReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY));
    const now = Date.now();

    if (Number.isFinite(previousReload) && now - previousReload < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }

    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}
