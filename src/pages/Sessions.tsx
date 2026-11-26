import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { save, useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import { fmtDate, fmtDayTime, isJoint, packageInfo, todayISO, type PackageInfo } from '../lib/calc';
import type { Client } from '../lib/types';
import { Avatar, Bar, Card, ErrorNote, Kpi } from '../components/ui';
import { Icon } from '../components/Icon';

function PackageInputs({ client, info, onError }: { client: Client; info: PackageInfo; onError: (e: string | null) => void }) {
  const { reload } = useData();
  const [size, setSize] = useState(info.pkg ? String(info.pkg.sessions) : '');
  const [start, setStart] = useState(info.pkg?.start_date ?? '');
  useEffect(() => { setSize(info.pkg ? String(info.pkg.sessions) : ''); setStart(info.pkg?.start_date ?? ''); }, [info.pkg]);

  async function commit(nextSize = size, nextStart = start) {
    const n = Number(nextSize);
    if (!nextStart || !Number.isInteger(n) || n < 1) return;
    if (info.pkg && info.pkg.sessions === n && info.pkg.start_date === nextStart) return;
    try {
      onError(null);
      await save(() => info.pkg
        ? supabase.from('packages').update({ sessions: n, start_date: nextStart }).eq('id', info.pkg.id)
        : supabase.from('packages').insert({ client_id: client.id, sessions: n, start_date: nextStart }), reload);
      if (!client.step_package) await supabase.from('clients').update({ step_package: true }).eq('id', client.id);
    } catch (e) { onError(`${client.name}: ${(e as Error).message}`); }
  }

  return (
    <>
      <td>
        <label><span className="sr-only">{client.name} package size</span>
          <input className="inp yellow num" type="number" min={1} placeholder="–" value={size}
            onChange={(e) => setSize(e.target.value)} onBlur={() => commit()} /></label>
      </td>
      <td>
        <label><span className="sr-only">{client.name} package start date</span>
          <input className="inp yellow" type="date" value={start}
            onChange={(e) => { setStart(e.target.value); commit(size, e.target.value); }} /></label>
      </td>
    </>
  );
}

export function Sessions() {
  const { data, reload } = useData();
  const [selId, setSelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;

  const clients = data.clients.filter((c) => c.status !== 'Finished').sort((a, b) => a.name.localeCompare(b.name));
  const rows = clients.map((c) => ({ c, p: packageInfo(data, c.id) }));
  const sel = rows.find((r) => r.c.id === selId) ?? rows[0];
  const now = new Date().toISOString();
  const month = todayISO().slice(0, 7);
  const doneMonth = data.bookings.filter((b) => b.starts_at <= now && b.starts_at.slice(0, 7) === month).length;
  const ahead = data.bookings.filter((b) => b.starts_at > now);
  const lastAhead = ahead[ahead.length - 1];
  const low = rows.filter(({ p }) => p.left !== null && p.left <= 2).length;
  const renew = rows.filter(({ p }) => p.unpaid > 0).length;

  async function newPackage() {
    if (!sel) return;
    const size = window.prompt(`New package for ${sel.c.name}: how many sessions?`, String(sel.p.pkg?.sessions ?? 10));
    if (!size) return;
    const start = window.prompt('Start date (YYYY-MM-DD)', todayISO());
    if (!start) return;
    try {
      setError(null);
      await save(() => supabase.from('packages').insert({ client_id: sel.c.id, sessions: Number(size), start_date: start }), reload);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Session Tracker</h1>
          <p className="page-sub">Sessions come from Setmore. You only type the package size and start date.</p>
        </div>
      </div>

      <div className="grid-kpi">
        <Kpi label="Sessions done this month" value={doneMonth} sub="from Setmore, all clients" icon="calcheck" />
        <Kpi label="Booked ahead" value={ahead.length} sub={lastAhead ? `up to ${fmtDate(lastAhead.starts_at)}` : 'nothing booked'} icon="calendar" />
        <Kpi label="Packages running low" value={low} sub="2 or fewer sessions left" icon="alert" tone="red" />
        <Kpi label="Booked past their package" value={renew} sub="need a new package" icon="alert" tone="amber" />
      </div>
      <ErrorNote error={error} />

      <div className="cols">
        <Card className="col-wide sessions-table" title="Client packages" icon="calcheck"
          action={<span className="muted small"><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--input-yellow)', border: '1px solid var(--input-yellow-line)', verticalAlign: -1 }} /> = you type it · the rest comes from Setmore</span>}>
          <div className="table-wrap">
            <table className="t" style={{ minWidth: 820 }}>
              <thead><tr><th>Client</th><th>Package</th><th>Start date</th><th className="c">Completed</th><th className="c">Left</th><th className="c">Booked ahead</th><th>Package ends</th></tr></thead>
              <tbody>
                {rows.map(({ c, p }) => {
                  const isLow = p.left !== null && p.left <= 2;
                  const pct = p.pkg ? (p.completed.length / p.pkg.sessions) * 100 : 0;
                  const ends = !p.pkg ? '–' : p.left !== null && p.left <= 0 ? 'Used up' : p.endsOn ? fmtDayTime(p.endsOn).split(',')[0] : 'Not yet booked';
                  const endsTone = !p.pkg ? 'var(--muted)' : (p.left ?? 0) <= 2 ? 'var(--red)' : p.unpaid > 0 ? 'var(--amber)' : 'var(--muted2)';
                  return (
                    <tr key={c.id} className={sel?.c.id === c.id ? 'sel' : ''}>
                      <td><button type="button" className="name-cell" onClick={() => setSelId(c.id)}><Avatar name={c.name} /><span>{c.name}</span></button></td>
                      <PackageInputs client={c} info={p} onError={setError} />
                      <td className="c">
                        {p.pkg ? <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                          <strong>{p.completed.length} / {p.pkg.sessions}</strong>
                          <div style={{ width: 70 }}><Bar pct={pct} tone={isLow ? 'red' : 'blue'} height={6} /></div>
                        </div> : <span className="muted">–</span>}
                      </td>
                      <td className={'c' + (isLow ? ' low' : '')}><span className={'big-num' + (isLow ? ' low' : '')}>{p.left ?? '–'}</span></td>
                      <td className="c">{p.ahead.length}</td>
                      <td style={{ fontWeight: 700, color: endsTone }}>{ends}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ margin: 0 }}>Completed counts Setmore sessions on or after the start date whose time has passed. Joint bookings count for both clients.</p>
        </Card>

        {sel && (
          <Card className="col-side">
            <div className="row-gap" style={{ gap: 12 }}>
              <Avatar name={sel.c.name} size={48} />
              <div>
                <Link to={`/clients/${sel.c.id}`} className="list-name" style={{ fontSize: 26, textDecoration: 'none' }}>{sel.c.name}</Link>
                <div className="muted small">
                  {sel.p.pkg ? `${sel.p.completed.length} completed · ${Math.max(sel.p.left ?? 0, 0)} left · ${sel.p.ahead.length} booked ahead`
                    : `No package yet · ${sel.p.ahead.length} booked ahead`}
                </div>
              </div>
            </div>
            {sel.p.unpaid > 0 && (
              <div className="banner bad"><Icon name="alert" />
                {sel.p.unpaid} booked session{sel.p.unpaid > 1 ? 's go' : ' goes'} past this package. Add their next package before then.</div>
            )}
            <button type="button" className="btn small" onClick={newPackage}><Icon name="plus" size={16} />New package (renewal)</button>
            <h4 className="card-title" style={{ fontSize: 13 }}>Sessions from Setmore</h4>
            <div>
              {sel.p.completed.slice(-4).map((b, i, arr) => {
                const n = sel.p.completed.length - arr.length + i + 1;
                return (
                  <div className="sess" key={b.setmore_id}>
                    <span className="sess-dot" style={{ background: '#2E7D32', color: '#fff' }}>✓</span>
                    <span style={{ flex: 1 }}><strong>{fmtDayTime(b.starts_at)}</strong><br />
                      <span className="muted small">Session {n} of {sel.p.pkg?.sessions}{isJoint(data, b.setmore_id) ? ' · joint session' : ''}</span></span>
                    <span className="badge green">Completed</span>
                  </div>
                );
              })}
              {sel.p.ahead.slice(0, 8).map((b, j) => {
                const n = sel.p.completed.length + j + 1;
                const covered = sel.p.pkg ? n <= sel.p.pkg.sessions : false;
                return (
                  <div className="sess" key={b.setmore_id}>
                    <span className="sess-dot" style={covered ? { background: 'var(--pale)', color: 'var(--navy)' } : { background: 'var(--red-bg)', color: 'var(--red)' }}>{n}</span>
                    <span style={{ flex: 1 }}><strong>{fmtDayTime(b.starts_at)}</strong><br />
                      <span className="muted small">{!sel.p.pkg ? 'No package entered' : covered ? `Session ${n} of ${sel.p.pkg.sessions}` : 'Beyond current package'}</span></span>
                    <span className={'badge ' + (covered ? 'blue' : 'red')}>{covered ? 'Booked' : 'Not covered'}</span>
                  </div>
                );
              })}
              {sel.p.completed.length + sel.p.ahead.length === 0 && <p className="muted">No Setmore sessions found for this client.</p>}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
