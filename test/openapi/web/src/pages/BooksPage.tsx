import useSWR from 'swr';
import { send, shelfData } from '../client/request';
import { getBook, removeBook } from '../client/generated';
export function BooksPage(props: any) {
  const { data } = useSWR('/api/v2/books?page=2');
  const add = async () => { const b = await send('POST', '/books', { name: 'A', cost: 5 }); alert(b.author.name); alert(b.sequel.sequel.isbn); alert(b.detail); };
  const shelf = async () => { const r = await shelfData('7', '/books'); alert(r.data[0].name); };
  const notes = async () => { const r = await shelfData('7', '/notes'); alert(r.data.anything); };
  const one = () => getBook({ path: { bookId: 1 } });
  const other = () => props.removeBook(4);
  return <div onClick={add}>{data.items.map((x: any) => <i onClick={() => removeBook(x.id)}>{x.title}{x.name}</i>)}{data.count}
    {data.count}</div>;
}
