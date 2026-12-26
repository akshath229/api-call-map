import { apiClient, Endpoints } from '../../core/client';
export async function nestedSend(count: string) {
  const payload: Record<string, any> = {};
  if (count) { payload.count = count; }
  const r = await withPin({ run: (pin: string) => apiClient.post(Endpoints.buy, { ...payload }) });
  const q = await apiClient.post(Endpoints.quote, { count: 1 });
  return q.dataMap?.retry_at;
}
