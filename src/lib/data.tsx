import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { AppData } from './types';

interface DataCtx {
  data: AppData | null;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<DataCtx>({ data: null, error: null, loading: true, reload: async () => {} });

async function all<T>(table: string, order?: string): Promise<T[]> {
  let q = supabase.from(table).select('*');
  if (order) q = q.order(order);
  const { data, error } = await q;
  if (error) throw new Error(`${table}: ${error.message}`);
  return (data ?? []) as T[];
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const [clients, packages, bookings, bookingClients, exercises, goals, templates, templatePhases, templateItems,
        clientPhases, planItems, sessionLog, syncRuns] = await Promise.all([
        all<AppData['clients'][number]>('clients', 'name'),
        all<AppData['packages'][number]>('packages', 'start_date'),
        all<AppData['bookings'][number]>('bookings', 'starts_at'),
        all<AppData['bookingClients'][number]>('booking_clients'),
        all<AppData['exercises'][number]>('exercises', 'name'),
        all<AppData['goals'][number]>('goals', 'created_at'),
        all<AppData['templates'][number]>('templates', 'name'),
        all<AppData['templatePhases'][number]>('template_phases', 'position'),
        all<AppData['templateItems'][number]>('template_items'),
        all<AppData['clientPhases'][number]>('client_phases', 'start_date'),
        all<AppData['planItems'][number]>('client_plan_items'),
        all<AppData['sessionLog'][number]>('session_log', 'performed_on'),
        supabase.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(1)
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data ?? []; }),
      ]);
      setData({
        clients, packages, bookings: bookings.filter((b) => !b.removed_at), bookingClients, exercises, goals,
        templates, templatePhases, templateItems, clientPhases, planItems, sessionLog,
        lastSync: (syncRuns[0] as AppData['lastSync']) ?? null,
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  return <Ctx.Provider value={{ data, error, loading, reload }}>{children}</Ctx.Provider>;
}

export const useData = () => useContext(Ctx);

/** Run a Supabase write, then reload everything. Throws a readable error. */
export async function save(
  fn: () => PromiseLike<{ error: { message: string } | null }>,
  reload: () => Promise<void>,
) {
  const { error } = await fn();
  if (error) throw new Error(error.message);
  await reload();
}
