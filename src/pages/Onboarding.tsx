import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { save, useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import { bookingsFor, fmtDate, fmtDayTime, latestPackage, packageInfo, todayISO } from '../lib/calc';
import type { Client } from '../lib/types';
import { Avatar, Badge, Card, ErrorNote, Kpi } from '../components/ui';
import { AddClient } from '../components/AddClient';
import { Icon } from '../components/Icon';

const STEPS: { key: keyof Client; label: string; hint: string; action: string; short: string }[] = [
  { key: 'step_contact', label: 'Contact details complete', hint: 'Fill any gaps in Setmore', action: 'Mark done', short: 'Contact details' },
  { key: 'step_parq', label: 'Health questionnaire (PAR-Q) signed', hint: 'Send before the first session', action: 'Mark signed', short: 'PAR-Q' },
  { key: 'step_goal', label: 'Main goal agreed', hint: 'Saved with the client', action: 'Mark done', short: 'Agree goal' },
  { key: 'step_package', label: 'Package added', hint: 'Done automatically when you enter a package', action: 'Mark done', short: 'Add package' },
  { key: 'step_programme', label: 'Programme assigned', hint: 'Done automatically when you assign a template', action: 'Assign programme', short: 'Assign programme' },
];

function stepsDone(c: Client) { return STEPS.filter((s) => c[s.key]).length; }

export function Onboarding() {
  const { data, reload } = useData();
  const [selId, setSelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ start: '', size: '', goal: '', health: '' });

  const list = data ? data.clients
    .filter((c) => c.status === 'Onboarding' || (c.status === 'Active' && stepsDone(c) < STEPS.length))
    .map((c) => ({ c, p: packageInfo(data, c.id) }))
    .sort((a, b) => (a.p.next?.starts_at ?? '9').localeCompare(b.p.next?.starts_at ?? '9')) : [];
  const sel = list.find((x) => x.c.id === selId) ?? list[0];

  useEffect(() => {
    if (!sel || !data) return;
    const pkg = latestPackage(data, sel.c.id);
    const first = bookingsFor(data, sel.c.id)[0];
    setForm({
      start: sel.c.start_date ?? (first ? first.starts_at.slice(0, 10) : todayISO()),
      size: pkg ? String(pkg.sessions) : '',
      goal: sel.c.main_goal ?? '',
      health: sel.c.health_notes ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.c.id]);

  if (!data) return null;
  const waiting = data.clients.filter((c) => c.status === 'Onboarding').length;
  const missing = data.clients.filter((c) => c.status !== 'Finished' && (!c.has_email || !c.has_phone)).length;

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const toggle = (c: Client, key: keyof Client) => run(() => save(() => supabase.from('clients').update({ [key]: !c[key] }).eq('id', c.id), reload));

  const saveDetails = (c: Client, activate: boolean) => run(async () => {
    const patch: Partial<Client> = { start_date: form.start || null, main_goal: form.goal || null, health_notes: form.health || null };
    if (form.goal) patch.step_goal = true;
    if (activate) patch.status = 'Active';
    const pkg = latestPackage(data, c.id);
    const size = Number(form.size);
    if (form.size && Number.isInteger(size) && size > 0 && form.start) {
      const res = pkg
        ? await supabase.from('packages').update({ sessions: size }).eq('id', pkg.id)
        : await supabase.from('packages').insert({ client_id: c.id, sessions: size, start_date: form.start });
      if (res.error) throw new Error(res.error.message);
      patch.step_package = true;
    }
    await save(() => supabase.from('clients').update(patch).eq('id', c.id), reload);
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Client Onboarding</h1>
          <p className="page-sub">Clients come in from Setmore automatically, or add one yourself. Work through each one's next actions.</p>
        </div>
        <button type="button" className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" stroke={2.4} />Add client</button>
      </div>
      {adding && <AddClient onClose={() => setAdding(false)} />}

      <div className="grid-kpi">
        <Kpi label="Waiting to onboard" value={waiting} sub="not in the tracker yet" icon="onboard" />
        <Kpi label="Missing contact details" value={missing} sub="no email or no phone in Setmore" icon="alert" tone="red" />
        <Kpi label="Clients" value={data.clients.length} sub={`${data.clients.filter((c) => c.source === 'manual').length} added in the app`} icon="users" />
      </div>
      <ErrorNote error={error} />

      {list.length === 0 ? (
        <Card><div className="banner good"><Icon name="check" />Everyone is onboarded. New Setmore clients will appear here.</div></Card>
      ) : (
        <div className="cols">
          <Card className="col-wide" title="Clients to onboard" icon="onboard">
            <p className="muted small" style={{ margin: 0 }}>Sorted by next session. Pick a client to onboard them.</p>
            <div>
              {list.map(({ c, p }) => {
                const n = stepsDone(c);
                const nextStep = STEPS.find((s) => !c[s.key]);
                return (
                  <button type="button" key={c.id} className={'list-row' + (sel?.c.id === c.id ? ' on' : '')} onClick={() => setSelId(c.id)}>
                    <Avatar name={c.name} size={40} />
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span className="list-name">{c.name}</span>
                      <span className="muted small">Next: {p.next ? fmtDayTime(p.next.starts_at) : 'nothing booked'} · {p.ahead.length} booked</span>
                      {c.setmore_flag && <span className="small" style={{ color: '#A0461C', fontWeight: 500 }}>⚠ {c.setmore_flag}</span>}
                    </span>
                    {c.status === 'Active'
                      ? <Badge tone="amber">Next: {nextStep?.short}</Badge>
                      : n > 1 ? <Badge tone="blue">{n} / 5 done</Badge> : <Badge tone="grey">New</Badge>}
                  </button>
                );
              })}
            </div>
          </Card>

          {sel && (
            <Card className="col-side">
              <div className="row-gap" style={{ gap: 12 }}>
                <Avatar name={sel.c.name} size={52} />
                <div>
                  <div className="list-name" style={{ fontSize: 26 }}>{sel.c.name}</div>
                  <div className="muted small">Onboarding · {Math.round(stepsDone(sel.c) / STEPS.length * 100)}% complete</div>
                </div>
              </div>
              <div className="bar" style={{ height: 10 }}><div className="bar-fill" style={{ width: stepsDone(sel.c) / STEPS.length * 100 + '%' }} /></div>

              <h4 className="card-title" style={{ fontSize: 13 }}>{sel.c.source === 'manual' ? 'Added in the app' : 'From Setmore'}</h4>
              {sel.c.source === 'manual' && <div className="banner info small">Not in Setmore yet. When they book in Setmore under the same name, their sessions link here automatically.</div>}
              <div className="form-grid" style={{ background: 'var(--soft)', borderRadius: 6, padding: 12, fontSize: 13 }}>
                <span className="muted">Next session</span><strong>{sel.p.next ? fmtDayTime(sel.p.next.starts_at) : '–'}</strong>
                <span className="muted">Last session</span><strong>{sel.p.last ? fmtDate(sel.p.last.starts_at) : '–'}</strong>
                <span className="muted">Booked ahead</span><strong>{sel.p.ahead.length} sessions</strong>
                <span className="muted">Email on file</span><strong style={{ color: sel.c.has_email ? 'var(--green)' : 'var(--red)' }}>{sel.c.has_email ? '✓ Yes' : '✗ Missing'}</strong>
                <span className="muted">Phone on file</span><strong style={{ color: sel.c.has_phone ? 'var(--green)' : 'var(--red)' }}>{sel.c.has_phone ? '✓ Yes' : '✗ Missing'}</strong>
              </div>

              <h4 className="card-title" style={{ fontSize: 13 }}>Details</h4>
              <div className="form-grid">
                <label className="field">Start date<input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
                <label className="field">Package (sessions)<input type="number" min={1} value={form.size} placeholder="e.g. 10" onChange={(e) => setForm({ ...form, size: e.target.value })} /></label>
                <label className="field span2">Main goal<input value={form.goal} placeholder="e.g. Deadlift 100 kg by spring" onChange={(e) => setForm({ ...form, goal: e.target.value })} /></label>
                <label className="field span2">Health, injuries &amp; training history<textarea value={form.health} placeholder="Anything to work around, medication, previous training…" onChange={(e) => setForm({ ...form, health: e.target.value })} /></label>
              </div>
              <button type="button" className="btn small" disabled={busy} onClick={() => saveDetails(sel.c, false)}>Save details</button>

              <h4 className="card-title" style={{ fontSize: 13 }}>Next actions</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {STEPS.map((s, i) => {
                  const done = !!sel.c[s.key];
                  const hint = s.key === 'step_contact' && !done
                    ? (!sel.c.has_email ? 'Email missing in Setmore' : !sel.c.has_phone ? 'Phone number missing in Setmore' : s.hint) : s.hint;
                  return (
                    <div key={s.key} className={'step' + (done ? ' done' : '')}>
                      <span className="step-dot">{done ? '✓' : i + 1}</span>
                      <span style={{ flex: 1, minWidth: 0 }}><span className="step-label" style={{ fontWeight: 500 }}>{s.label}</span><br /><span className="muted small">{hint}</span></span>
                      {done
                        ? <button type="button" className="btn ghost small" style={{ color: 'var(--green)' }} disabled={busy} onClick={() => toggle(sel.c, s.key)} aria-label={`Undo ${s.label}`}>Done ✓</button>
                        : s.key === 'step_programme'
                          ? <Link className="btn blue small" to={`/programmes?client=${sel.c.id}`}>{s.action}</Link>
                          : <button type="button" className="btn small" disabled={busy} onClick={() => toggle(sel.c, s.key)}>{s.action}</button>}
                    </div>
                  );
                })}
              </div>

              {sel.c.status === 'Onboarding'
                ? <button type="button" className="btn primary big" disabled={busy} onClick={() => saveDetails(sel.c, true)}>Add to tracker</button>
                : <div className="banner good" style={{ justifyContent: 'space-between' }}><span>✓ In the tracker with their own dashboard</span><Link to={`/clients/${sel.c.id}`}>Open dashboard →</Link></div>}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
