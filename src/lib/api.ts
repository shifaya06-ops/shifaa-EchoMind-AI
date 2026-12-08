import { auth } from './firebase.ts';

function sanitizeErrorMessage(raw: string, status: number): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return `Unable to complete the request (status ${status}). Please try again.`;
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const nested = parsed?.error?.message || parsed?.message || parsed?.error;
      if (typeof nested === 'string' && nested.trim()) {
        return sanitizeErrorMessage(nested, status);
      }
    } catch {
      // fall through to generic check
    }
    if (status === 503 || trimmed.includes('503')) {
      return 'The AI model is temporarily experiencing high demand. Please retry in a few seconds or switch providers.';
    }
    return 'The AI service returned an unexpected error. Please try again.';
  }
  if (trimmed.includes('503') && trimmed.toLowerCase().includes('high demand')) {
    return 'Gemini AI is temporarily experiencing high demand. Please retry in a few seconds or switch to Local AI.';
  }
  return trimmed;
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(sanitizeErrorMessage(String(payload?.error || ''), response.status));
  }
  return payload as T;
}
