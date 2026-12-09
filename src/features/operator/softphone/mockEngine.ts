import { EngineEvents, type SoftphoneEngine, type SoftphoneLink } from './engine';

declare global {
  interface Window {
    /** Mock softfon (`mock://` manzil, dev va e2e): aloqa uzilishi va tiklanmasligini ko'rsatish uchun. */
    __elchiSoftphone?: { drop: () => void; fail: () => void; restore: () => void; link: () => SoftphoneLink };
  }
}

const CONNECT_MS = 300;

/**
 * Provayder (EQ-02) tanlanguncha softfon o'rnidagi namuna: `mock://` manzilda ro'yxatdan o'tadi va ulangan turadi;
 * suhbat ovozi yo'q. `window.__elchiSoftphone` — aloqa uzildi (16), tiklanmadi (17) holatlarini ko'rsatish.
 */
export class MockSoftphoneEngine implements SoftphoneEngine {
  private readonly events = new EngineEvents();
  private link: SoftphoneLink = 'off';
  private timer: number | null = null;

  start(): void {
    this.set('connecting');
    this.later(() => this.set('connected'), CONNECT_MS);
    window.__elchiSoftphone = {
      drop: () => this.set('reconnecting'),
      fail: () => this.set('failed'),
      restore: () => this.set('connected'),
      link: () => this.link,
    };
  }

  stop(): void {
    this.clear();
    this.set('off');
    delete window.__elchiSoftphone;
  }

  reconnect(): void {
    this.set('connecting');
    this.later(() => this.set('connected'), CONNECT_MS * 2);
  }

  expectCall(): void {}
  hangup(): void {}
  setMuted(): void {}
  setAudio(): void {}

  on: SoftphoneEngine['on'] = (event, listener) => this.events.on(event, listener);

  private set(link: SoftphoneLink): void {
    if (link === this.link) return;
    this.link = link;
    this.events.emit('link', link, Date.now());
  }

  private later(run: () => void, ms: number): void {
    this.clear();
    this.timer = window.setTimeout(() => {
      this.timer = null;
      run();
    }, ms);
  }

  private clear(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }
}
