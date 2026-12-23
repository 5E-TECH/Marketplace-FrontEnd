/**
 * Tanlangan video faylning davomiyligi (soniya) — brauzer metama’lumotidan, dars formasidagi «Davomiyligi» ni oldindan
 * to'ldirish uchun. O'qib bo'lmasa (buzuq fayl, kodek yo'q) yoki 5 s da javob bo'lmasa — null; admin o'zi kiritadi.
 */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof URL.createObjectURL !== 'function') {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    const done = (value: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = window.setTimeout(() => done(null), 5000);
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) && video.duration >= 0.5 ? Math.round(video.duration) : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}
