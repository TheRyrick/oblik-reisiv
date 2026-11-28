import { createMemoryApi } from './memoryApi';
import { createSupabaseApi } from './supabaseApi';
import type { StoApi } from './types';

/** Демо-режим (vite --mode mock) — дані в пам'яті; інакше — справжня база Supabase. */
export const isMock = import.meta.env.MODE === 'mock';
export const api: StoApi = isMock ? createMemoryApi() : createSupabaseApi();
