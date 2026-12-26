import { apiClient, Endpoints } from '../../core/client';
export async function viaParams(edit: boolean) {
  const params: Record<string, any> = { note: 'x' };
  if (edit) { params.count = 1; }
  return apiClient.post<{ total: number; nope: string }>(Endpoints.buy, {}, { params });
}
