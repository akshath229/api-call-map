import { client } from './core';
export const getBook = (options: any) => (options.client ?? client).get({ url: '/books/{bookId}', ...options });
export const removeBook = (id: number) => client.request({ method: 'DELETE', url: `/books/${id}` });
