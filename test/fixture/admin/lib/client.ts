import axios from 'axios';
export async function listPurchases() { return axios.get('/orders'); }
export async function onePurchase(id: number) { return fetch(`/orders/${id}`); }
