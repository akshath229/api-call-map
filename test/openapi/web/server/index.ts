import express from 'express';
import axios from 'axios';
export const app = express();
app.get('/x', async () => (await axios.get('https://bank.example.com/rates')).data);
export const backendOnly = () => axios.get('/warehouse/stock');
