// Shared HTTP JSON request helper.

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * The server takes a write only as JSON (tailscale-access.mjs answers 415 otherwise, against
 * cross-site forms): a write without a content type gets the JSON one, and a body „{}” when it has
 * none (a DELETE of a row). Pure (tested).
 */
export function jsonOptions(options) {
  const method = String(options?.method || 'GET').toUpperCase();
  if (!WRITES.has(method)) return options;
  const headers = { ...(options.headers || {}) };
  if (!Object.keys(headers).some((name) => name.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
  return { ...options, headers, body: options.body ?? '{}' };
}

export async function json(url, options, fetcher = fetch) {
  const response = await fetcher(url, jsonOptions(options));
  // A body that is not JSON (an empty reply, a proxy error page) still gets its HTTP code.
  let parsed = true;
  const data = await response.json().catch(() => ((parsed = false), null));
  if (!response.ok) throw Error(data?.error || `HTTP_${response.status}`);
  // JSON `null` is a valid reply (a route with nothing to return); only a body that is not JSON fails.
  if (!parsed) throw Error('INVALID_RESPONSE');
  return data;
}
