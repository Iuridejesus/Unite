// Setmore → Client Tracker sync (read-only from Setmore).
// Runs every 10 minutes (pg_cron) and from the app's "Sync now" button.
//
// Needs one secret, set in Supabase: Edge Functions › Secrets
//   SETMORE_REFRESH_TOKEN = the API refresh token from your Setmore account
//
// NOTE: Setmore's API docs could not be checked from the build environment. The URLs and field names
// below follow Setmore's public REST API v1 as commonly documented, and the code reads several possible
// field names. If Setmore answers differently, the run is recorded as failed with Setmore's own message,
// shown in the app's sidebar, so it can be corrected.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const API = 'https://developer.setmore.com/api/v1';
const DAY = 86400000;

type Json = Record<string, unknown>;
const pick = (o: Json | undefined, ...keys: string[]): unknown => {
  for (const k of keys) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  return undefined;
};
const ddmmyyyy = (d: Date) =>
  `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;

async function setmoreJson(url: string, token?: string): Promise<Json> {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const text = await res.text();
  let body: Json;
  try { body = JSON.parse(text); } catch { throw new Error(`Setmore replied ${res.status}: ${text.slice(0, 200)}`); }
  if (!res.ok || body.response === false) {
    throw new Error(`Setmore replied ${res.status}: ${String(pick(body, 'msg', 'message', 'error') ?? text.slice(0, 200))}`);
  }
  return body;
}

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  await db.from('sync_runs').delete().lt('started_at', new Date(Date.now() - 7 * DAY).toISOString()); // keep a week of history
  const { data: run } = await db.from('sync_runs').insert({}).select().single();
  const finish = async (ok: boolean, fields: Json) => {
    await db.from('sync_runs').update({ ok, finished_at: new Date().toISOString(), ...fields }).eq('id', run!.id);
    return new Response(JSON.stringify({ ok, ...fields }), { status: ok ? 200 : 500, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const refresh = Deno.env.get('SETMORE_REFRESH_TOKEN');
    if (!refresh) return await finish(false, { message: 'Setmore is not connected yet: add the SETMORE_REFRESH_TOKEN secret in Supabase.' });

    // 1. Access token
    const tok = await setmoreJson(`${API}/o/oauth2/token?refreshToken=${encodeURIComponent(refresh)}`);
    const access = String(pick((tok.data as Json)?.token as Json, 'access_token') ?? pick(tok.data as Json, 'access_token') ?? '');
    if (!access) throw new Error('Setmore did not return an access token.');

    // 2. Appointments from 35 days ago to 60 days ahead (all pages)
    const from = new Date(Date.now() - 35 * DAY), to = new Date(Date.now() + 60 * DAY);
    const appts: Json[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 50; page++) {
      const q = new URLSearchParams({ startDate: ddmmyyyy(from), endDate: ddmmyyyy(to), customerDetails: 'true' });
      if (cursor) q.set('cursor', cursor);
      const body = await setmoreJson(`${API}/bookingapi/appointments?${q}`, access);
      const data = (body.data ?? {}) as Json;
      appts.push(...((data.appointments as Json[]) ?? []));
      cursor = pick(data, 'cursor') as string | undefined;
      if (!cursor) break;
    }

    // 3. Known Setmore customers → clients
    const { data: links } = await db.from('setmore_customers').select('setmore_customer_id, client_id');
    const clientFor = new Map((links ?? []).map((l) => [l.setmore_customer_id, l.client_id as string | null]));

    let added = 0, updated = 0;
    const seen = new Set<string>();
    for (const a of appts) {
      const id = String(pick(a, 'key', 'appointment_key', 'id') ?? '');
      const start = pick(a, 'start_time', 'startTime') as string | undefined;
      const end = pick(a, 'end_time', 'endTime') as string | undefined;
      if (!id || !start) continue;
      seen.add(id);
      const cust = (a.customer ?? {}) as Json;
      const custKey = String(pick(a, 'customer_key') ?? pick(cust, 'key') ?? '');
      const custName = [pick(cust, 'first_name'), pick(cust, 'last_name')].filter(Boolean).join(' ').trim() || 'Setmore customer';

      // New customer → new client waiting in Onboarding
      if (custKey && !clientFor.has(custKey)) {
        const hasEmail = !!pick(cust, 'email_id', 'email');
        const hasPhone = !!pick(cust, 'cell_phone', 'phone', 'work_phone');
        const { data: c, error } = await db.from('clients').insert({
          name: custName, status: 'Onboarding', has_email: hasEmail, has_phone: hasPhone, step_contact: hasEmail && hasPhone,
          setmore_flag: !hasEmail ? 'No email in Setmore.' : !hasPhone ? 'No phone number in Setmore.' : null,
        }).select('id').single();
        if (error) throw new Error(error.message);
        await db.from('setmore_customers').insert({ setmore_customer_id: custKey, client_id: c.id, setmore_name: custName });
        clientFor.set(custKey, c.id);
      }

      const row = {
        setmore_id: id,
        title: `${custName} for ${String(pick(a, 'service_name', 'label') ?? 'Personal Training')}`,
        service: (pick(a, 'service_name', 'service_key') as string) ?? null,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(end ?? start).toISOString(),
        removed_at: null,
        last_seen_at: new Date().toISOString(),
      };
      const { data: existing } = await db.from('bookings').select('setmore_id, starts_at, ends_at, removed_at').eq('setmore_id', id).maybeSingle();
      if (!existing) added++;
      else if (+new Date(existing.starts_at) !== +new Date(row.starts_at) || +new Date(existing.ends_at) !== +new Date(row.ends_at) || existing.removed_at) updated++;
      const { error: upErr } = await db.from('bookings').upsert(row);
      if (upErr) throw new Error(upErr.message);
      const clientId = clientFor.get(custKey);
      if (clientId) await db.from('booking_clients').upsert({ setmore_id: id, client_id: clientId }, { ignoreDuplicates: true });
    }

    // 4. Anything in the window that Setmore no longer has = cancelled / deleted
    const { data: inWindow } = await db.from('bookings').select('setmore_id')
      .is('removed_at', null).gte('starts_at', from.toISOString()).lte('starts_at', to.toISOString());
    // Safety: if Setmore returned nothing at all, don't treat every booking as cancelled.
    if (seen.size === 0 && (inWindow ?? []).length > 0) {
      return await finish(false, { message: 'Setmore returned no appointments for the next 60 days, so nothing was removed. Check the Setmore connection.' });
    }
    const gone = (inWindow ?? []).map((b) => b.setmore_id).filter((id) => !seen.has(id));
    if (gone.length) await db.from('bookings').update({ removed_at: new Date().toISOString() }).in('setmore_id', gone);

    return await finish(true, { added, updated, removed: gone.length, message: `${appts.length} appointments checked` });
  } catch (e) {
    return await finish(false, { message: e instanceof Error ? e.message : String(e) });
  }
});
