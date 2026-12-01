import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AddClient } from '../components/AddClient';
import { useData } from '../lib/data';
import { fmtDate, packageInfo, phaseLabel } from '../lib/calc';
import { Avatar, Badge, Card, Kpi, statusTone } from '../components/ui';
import { Icon } from '../components/Icon';

export function Home() {
  const { data } = useData();
  const [adding, setAdding] = useState(false);
  if (!data) return null;
  const order: Record<string, number> = { Active: 0, Paused: 1, Onboarding: 2, Finished: 3 };
  const clients = data.clients.filter((c) => c.status !== 'Finished')
    .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const rows = clients.map((c) => ({ c, p: packageInfo(data, c.id) }));
  const active = data.clients.filter((c) => c.status === 'Active').length;
  const onboarding = data.clients.filter((c) => c.status === 'Onboarding').length;
  const low = rows.filter(({ p }) => p.left !== null && p.left <= 2).length;
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const now = new Date().toISOString();
  const week = data.bookings.filter((b) => b.starts_at >= weekAgo && b.starts_at <= now).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Client Home</h1>
          <p className="page-sub">Click a client's name to open their dashboard.</p>
        </div>
        <div className="row-gap" style={{ flexWrap: 'wrap' }}>
          <Link to="/onboarding" className="btn">Onboarding</Link>
          <button type="button" className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" stroke={2.4} />Add client</button>
        </div>
      </div>

      {adding && <AddClient onClose={() => setAdding(false)} />}
      <div className="grid-kpi">
        <Kpi label="Active clients" value={active} sub={`${onboarding} waiting to onboard`} icon="users" />
        <Kpi label="Packages running low" value={low} sub="2 or fewer sessions left" icon="alert" tone="red" />
        <Kpi label={<>Sessions <span className="muted small">(last 7 days)</span></>} value={week} sub="from Setmore" icon="dumbbell" />
      </div>

      <Card title="Clients" icon="users">
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 760 }}>
            <thead><tr><th>Client</th><th>Status</th><th>Current phase</th><th className="c">Sessions left</th><th>Last session</th><th>Next session</th></tr></thead>
            <tbody>
              {rows.map(({ c, p }) => {
                const isLow = p.left !== null && p.left <= 2;
                return (
                  <tr key={c.id}>
                    <td><Link to={`/clients/${c.id}`} className="name-cell"><Avatar name={c.name} /><span>{c.name}</span></Link></td>
                    <td><span className="row-gap" style={{ flexWrap: 'wrap', gap: 4 }}><Badge tone={statusTone(c.status)} icon={c.status === 'Active' ? 'check' : undefined}>{c.status}</Badge>
                      {c.source === 'manual' && <Badge tone="grey">Added in app</Badge>}</span></td>
                    <td>{phaseLabel(data, c)}</td>
                    <td className={'c' + (isLow ? ' low' : '')}>
                      {p.left === null ? <span className="muted small">No package</span>
                        : <span className={'big-num row-gap' + (isLow ? ' low' : '')}>{isLow && <Icon name="alert" size={15} />}{p.left}</span>}
                    </td>
                    <td><span className="row-gap"><Icon name="calendar" size={15} style={{ color: 'var(--muted)' }} />{p.last ? fmtDate(p.last.starts_at) : '–'}</span></td>
                    <td>{p.next ? fmtDate(p.next.starts_at) : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
