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
        clientPhases, planItems, sessionLog, tests, testLifts, syncRuns] = await Promise.all([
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
        all<AppData['tests'][number]>('tests', 'tested_on'),
        all<AppData['testLifts'][number]>('test_lifts'),
        supabase.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(1)
          .then(({ data, error }) => { if (error) throw new Error(error.message); return data ?? []; }),
      ]);
      setData({
        clients, packages, bookings: bookings.filter((b) => !b.removed_at), bookingClients, exercises, goals,
        templates, templatePhases, templateItems, clientPhases, planItems, sessionLog, tests, testLifts,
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

/** Find an exercise by name (any capitalisation), or add it to the list. Returns its id. */
export async function ensureExercise(data: AppData, typed: string): Promise<string> {
  const name = typed.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Type an exercise name.');
  const found = data.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const { data: row, error } = await supabase.from('exercises').insert({ name, is_main_lift: false }).select('id').single();
  if (error) throw new Error(`Couldn't add "${name}": ${error.message}`);
  return row.id as string;
}

/** Run a Supabase write, then reload everything. Throws a readable error. */
export async function save(
  fn: () => PromiseLike<{ error: { message: string } | null }>,
  reload: () => Promise<void>,
) {
  const { error } = await fn();
  if (error) throw new Error(error.message);
  await reload();
}
