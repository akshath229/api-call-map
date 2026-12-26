import axios from 'axios';
// request("POST", "/books", body): the method is a parameter
export async function send(method: string, path: string, body?: any) {
  const options = { method, headers: {} } as any;
  return (await fetch(`/api/v2${path}`, { method, body: JSON.stringify(body) })).json();
}
// the last part of the URL is a parameter
export const shelfData = (shelfId: string, endpoint: string) => axios.get(`/api/v2/shelves/${shelfId}${endpoint}`);
