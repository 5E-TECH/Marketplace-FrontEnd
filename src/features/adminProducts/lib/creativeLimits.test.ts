import { describe, expect, it } from 'vitest';
import { checkMediaFile, CREATIVE_LIMITS, MEDIA_ACCEPT, mediaAccept } from './creativeLimits';

const file = (type: string, size = 1024) => ({ type, size });
const MB = 1024 * 1024;

describe('checkMediaFile (FE-25, QA 12-16)', () => {
  it('saqlangan mahsulot (kreativlar, BE-08): rasm va video qabul qilinadi, chegaralar bilan', () => {
    expect(checkMediaFile(file('image/jpeg'))).toEqual({ ok: true, type: 'IMAGE' });
    expect(checkMediaFile(file('image/webp'))).toEqual({ ok: true, type: 'IMAGE' });
    expect(checkMediaFile(file('video/mp4', 99 * MB))).toEqual({ ok: true, type: 'VIDEO' });
    expect(checkMediaFile(file('video/webm'), { allowVideo: true })).toEqual({ ok: true, type: 'VIDEO' });
    expect(checkMediaFile(file('video/mp4', 101 * MB))).toEqual({ ok: false, reason: 'size', limitMb: 100 });
    expect(checkMediaFile(file('image/png', 11 * MB))).toEqual({ ok: false, reason: 'size', limitMb: 10 });
    expect(checkMediaFile(file('image/heic'))).toEqual({ ok: false, reason: 'type' });
    expect(checkMediaFile(file('video/quicktime'))).toEqual({ ok: false, reason: 'type' });
  });

  it('yangi mahsulot: har qanday video — «video» (so‘rov ketmaydi), rasm — odatdagidek', () => {
    const fresh = { allowVideo: false };
    expect(checkMediaFile(file('video/mp4'), fresh)).toEqual({ ok: false, reason: 'video' });
    expect(checkMediaFile(file('video/webm', 200 * MB), fresh)).toEqual({ ok: false, reason: 'video' });
    // Backend ham har qanday `video/*` ni «saqlangach Kreativlar» xabari bilan rad etadi.
    expect(checkMediaFile(file('video/quicktime'), fresh)).toEqual({ ok: false, reason: 'video' });
    expect(checkMediaFile(file('image/jpeg'), fresh)).toEqual({ ok: true, type: 'IMAGE' });
    expect(checkMediaFile(file('image/png', 11 * MB), fresh)).toEqual({ ok: false, reason: 'size', limitMb: 10 });
    expect(checkMediaFile(file('application/pdf'), fresh)).toEqual({ ok: false, reason: 'type' });
  });

  it('fayl tanlash oynasi: yangi mahsulotda faqat rasm turlari', () => {
    expect(mediaAccept(false)).toBe(CREATIVE_LIMITS.IMAGE.accept);
    expect(mediaAccept(false)).not.toContain('video');
    expect(mediaAccept(true)).toBe(MEDIA_ACCEPT);
    expect(mediaAccept(true)).toContain('video/mp4');
  });
});
