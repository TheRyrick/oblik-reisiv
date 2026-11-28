import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { useToast, humanError } from '../components/ui';

export const qk = {
  me: ['me'] as const,
  members: ['members'] as const,
  settings: ['settings'] as const,
  board: ['board'] as const,
  month: ['month'] as const,
  order: (id: string) => ['order', id] as const,
  clients: ['clients'] as const,
  templates: ['templates'] as const,
};

export const useMembers = () => useQuery({ queryKey: qk.members, queryFn: api.members, staleTime: 5 * 60_000 });
export const useSettings = () => useQuery({ queryKey: qk.settings, queryFn: api.settings, staleTime: 5 * 60_000 });
export const useBoard = () => useQuery({ queryKey: qk.board, queryFn: api.boardOrders });
export const useOrder = (id: string) => useQuery({ queryKey: qk.order(id), queryFn: () => api.order(id) });
export const useClients = () => useQuery({ queryKey: qk.clients, queryFn: api.clients });
export const useTemplates = () => useQuery({ queryKey: qk.templates, queryFn: api.workTemplates, staleTime: 60_000 });
export const useMonthDone = () => useQuery({
  queryKey: qk.month,
  queryFn: () => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return api.doneSince(d.toISOString()); },
});

/** Зміна даних: показує помилку людською мовою і оновлює екрани. */
export function useSave<A>(fn: (a: A) => Promise<unknown>, orderId?: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onError: (e) => toast(humanError(e), true),
    onSettled: async () => {
      await Promise.all([
        orderId ? qc.invalidateQueries({ queryKey: qk.order(orderId) }) : Promise.resolve(),
        qc.invalidateQueries({ queryKey: qk.board }),
        qc.invalidateQueries({ queryKey: qk.month }),
        qc.invalidateQueries({ queryKey: qk.clients }),
      ]);
    },
  });
}
