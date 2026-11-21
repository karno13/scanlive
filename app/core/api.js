// Shared HTTP JSON request helper.
export async function json(url, options, fetcher = fetch) {
  const response = await fetcher(url, options);
  // A body that is not JSON (an empty reply, a proxy error page) still gets its HTTP code.
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Error(data?.error || `HTTP_${response.status}`);
  if (data === null) throw Error('INVALID_RESPONSE');
  return data;
}
