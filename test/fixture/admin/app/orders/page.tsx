import { listPurchases } from '../../lib/client';
export default async function Page() { const r = await listPurchases(); return <div>{r.data[0].amount}</div>; }
