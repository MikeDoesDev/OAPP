import {describe, expect, it} from 'vitest';
import {base64UrlToBytes, deviceLabel, deviceSupport, sameKey} from './push';

const device = {ios: false, standalone: false, serviceWorker: true, pushManager: true, notification: true};
// The RFC 8291 Appendix A browser key: 65 bytes, uncompressed point.
const KEY = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';

describe('deviceSupport', () => {
  it('needs a service worker, PushManager and Notification', () => {
    expect(deviceSupport(device)).toBe('supported');
    expect(deviceSupport({...device, pushManager: false})).toBe('unsupported');
    expect(deviceSupport({...device, serviceWorker: false})).toBe('unsupported');
    expect(deviceSupport({...device, notification: false})).toBe('unsupported');
  });
  it('asks iPhones to add the app to the Home Screen first', () => {
    expect(deviceSupport({...device, ios: true, pushManager: false, notification: false})).toBe('ios-install');
    expect(deviceSupport({...device, ios: true, standalone: true})).toBe('supported');
  });
});

describe('keys', () => {
  it('decodes base64url without padding', () => {
    const bytes = base64UrlToBytes(KEY);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(4);
    expect([...base64UrlToBytes('-_8')]).toEqual([0xfb, 0xff]);
  });
  it('recognizes a subscription made with the same server key', () => {
    expect(sameKey(base64UrlToBytes(KEY).buffer, KEY)).toBe(true);
    const other = base64UrlToBytes(KEY);
    other[64] ^= 1;
    expect(sameKey(other.buffer, KEY)).toBe(false);
    expect(sameKey(null, KEY)).toBe(false);
  });
});

describe('deviceLabel', () => {
  it.each([
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', 'Chrome on Android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'Safari on iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0', 'Edge on Windows'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:133.0) Gecko/20100101 Firefox/133.0', 'Firefox on Mac'],
    ['curl/8', 'Browser on this device'],
  ])('%s', (agent, label) => expect(deviceLabel(agent)).toBe(label));
});
