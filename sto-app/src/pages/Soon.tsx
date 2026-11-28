import { Link } from 'react-router-dom';
import { Package, Search, MapPinOff } from 'lucide-react';

/** Розділи наступного етапу — чесно кажемо, що буде. */
export function Soon({ kind }: { kind: 'stock' | 'parts' | '404' }) {
  if (kind === '404') return (
    <div className="soon"><MapPinOff size={30} color="var(--muted)" /><h1>Такої сторінки немає</h1><p><Link to="/" className="back" style={{ display: 'inline-flex' }}>До нарядів</Link></p></div>
  );
  const stock = kind === 'stock';
  return (
    <div className="soon">
      {stock ? <Package size={30} color="var(--signal)" /> : <Search size={30} color="var(--signal)" />}
      <h1>{stock ? 'Склад' : 'Запчастини BM Parts'} — наступний етап</h1>
      <p>{stock ? 'Поки що запчастини вносяться прямо в наряд.' : 'Поки що запчастини вносяться в наряд вручну.'}</p>
      <ul>
        {stock ? (<>
          <li>залишки по полицях і «закінчується — дозамовити»;</li>
          <li>прихід, списання в наряд автоматично;</li>
          <li>за скільки купили й за скільки продаєте.</li>
        </>) : (<>
          <li>пошук за артикулом, назвою чи VIN;</li>
          <li>ваша ціна, наявність по складах BM Parts і коли привезуть;</li>
          <li>кнопка «В наряд» і замовлення в кошик BM Parts.</li>
        </>)}
      </ul>
    </div>
  );
}
