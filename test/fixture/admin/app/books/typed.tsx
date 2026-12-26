import { apiClient, Endpoints } from '../../core/client';
async function post<T = unknown>(endpoint: string, body: Record<string, unknown>) {
  const response = await apiClient.post(endpoint, body);
  if (!response.isSuccess) throw new Error('x');
  return response.getData<T>();
}
export async function typedHelper() {
  const r = await post<{ total: number; colour: string }>(Endpoints.quote, { count: 1 });
  return r.total + r.shade;
}
