import { apiClient, Endpoints } from '../../core/client';
export default function BooksPage() {
  const save = async (editing: boolean) => {
    const r = await apiClient.post(editing ? Endpoints.buy : Endpoints.quote, { count: 1 });
    if (r.isSuccess) show(r.dataMap?.sum);
    await fetch('/api/session', { method: 'DELETE' });
  };
  return <button onClick={() => save(true)} />;
}
