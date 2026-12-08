import {api} from '@/lib/api';

/** Phone notifications on this device (T9). The server sends nothing unless VAPID keys are set. */
export type PushConfig = {enabled: boolean; publicKey: string | null};
export type PushState = 'unsupported' | 'ios-install' | 'blocked' | 'off' | 'on';

export const pushPaths = {config: '/api/push/config', subscriptions: '/api/me/push-subscriptions'};

/** What this browser can do before anyone taps anything. iPhones only get push once the app is on the Home Screen. */
export function deviceSupport(device: {ios: boolean; standalone: boolean; serviceWorker: boolean; pushManager: boolean; notification: boolean}): 'supported' | 'unsupported' | 'ios-install' {
  if (device.ios && !device.standalone) return 'ios-install';
  return device.serviceWorker && device.pushManager && device.notification ? 'supported' : 'unsupported';
}

/** The VAPID public key as the bytes pushManager.subscribe expects. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** True when a subscription was made with this key. A new server key means subscribing again. */
export function sameKey(subscriptionKey: ArrayBuffer | null | undefined, publicKey: string): boolean {
  if (!subscriptionKey) return false;
  const a = new Uint8Array(subscriptionKey), b = base64UrlToBytes(publicKey);
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** A short, readable name such as "Chrome on Android", so a member can tell devices apart later. */
export function deviceLabel(userAgent: string): string {
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox|FxiOS/.test(userAgent) ? 'Firefox' : /Chrome|CriOS/.test(userAgent) ? 'Chrome' : /Safari/.test(userAgent) ? 'Safari' : 'Browser';
  const system = /Android/.test(userAgent) ? 'Android' : /iPhone|iPad|iPod/.test(userAgent) ? 'iPhone' : /Windows/.test(userAgent) ? 'Windows' : /Mac OS X/.test(userAgent) ? 'Mac' : /Linux/.test(userAgent) ? 'Linux' : 'this device';
  return `${browser} on ${system}`;
}

export const savePushSubscription = (subscription: PushSubscription) => {
  const {endpoint, keys} = subscription.toJSON();
  return api.post(pushPaths.subscriptions, {endpoint, p256dh: keys?.p256dh, auth: keys?.auth, deviceLabel: deviceLabel(navigator.userAgent)});
};
export const removePushSubscription = (endpoint: string) => api.delete(pushPaths.subscriptions, {endpoint});
export const sendPushTest = (endpoint: string) => api.post(pushPaths.subscriptions + '/test', {endpoint});
