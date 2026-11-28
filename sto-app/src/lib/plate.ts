// Кирилиця, схожа на латиницю (так набирають номери з української розкладки) → латиниця
const LOOKALIKE: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', І: 'I', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X' };

/** «аа 1234 вв» → «AA1234BB» (тільки латиниця й цифри). */
export function normalizePlate(v: string): string {
  return String(v || '').toUpperCase().replace(/[АВСЕНІКМОРТХ]/g, (c) => LOOKALIKE[c]).replace(/[^A-Z0-9]/g, '');
}

/** Стандартний український номер: дві літери, чотири цифри, дві літери. */
export const isUaPlate = (p: string) => /^[A-Z]{2}\d{4}[A-Z]{2}$/.test(p);

/** «AA1234BB» → «AA 1234 BB»; інші формати — як є. */
export function prettyPlate(p: string): string {
  const n = normalizePlate(p);
  return isUaPlate(n) ? `${n.slice(0, 2)} ${n.slice(2, 6)} ${n.slice(6)}` : n;
}

export const validPlate = (p: string) => /^[A-Z0-9]{3,12}$/.test(p);
