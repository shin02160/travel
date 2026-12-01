export async function lockTripEntry(tripId, fetcher = fetch) {
  const response = await fetcher(`/api/trips/${encodeURIComponent(tripId)}`, {
    method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
  });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json') || (await response.json()).locked !== true) {
    throw new Error('PIN 재확인을 준비하지 못했습니다. 잠시 후 여행을 다시 선택해 주세요.');
  }
}
