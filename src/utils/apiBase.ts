import { Capacitor } from '@capacitor/core';

export const DEFAULT_NATIVE_API_ORIGIN = 'https://mynotifyjgja.vercel.app';

export function resolveApiBaseUrl(params?: {
  envBaseUrl?: string;
  isNative?: boolean;
}): string {
  const configured = (
    params?.envBaseUrl ??
    (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_BASE_URL : '') ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (configured) {
    return configured;
  }

  const isNative =
    params?.isNative ??
    (typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform());

  return isNative ? DEFAULT_NATIVE_API_ORIGIN : '';
}

export function resolveApiUrl(
  path: string,
  params?: { envBaseUrl?: string; isNative?: boolean }
): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${resolveApiBaseUrl(params)}${cleanPath}`;
}
