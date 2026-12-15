export async function marketRequest(path, signal) {
  const response = await fetch('/api/market/' + path, { signal });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The market data service is unavailable.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Market data could not be loaded.');
  return data;
}
