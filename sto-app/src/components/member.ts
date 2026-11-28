import { createContext, useContext } from 'react';
import type { Member } from '../api/types';

export const MemberCtx = createContext<Member | null>(null);
/** Хто зараз працює в програмі (власник чи компаньйон). */
export function useMe(): Member {
  const m = useContext(MemberCtx);
  if (!m) throw new Error('useMe outside AuthGate');
  return m;
}
