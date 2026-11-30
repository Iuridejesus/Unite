import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from './Icon';
import { useData } from '../lib/data';
import { fmtDate } from '../lib/calc';
import { supabase } from '../lib/supabase';

const NAV = [
  { to: '/', label: 'Client Home', icon: 'home' },
  { to: '/sessions', label: 'Session Tracker', icon: 'calcheck' },
  { to: '/onboarding', label: 'Client Onboarding', icon: 'onboard' },
  { to: '/programmes', label: 'Programme Builder', icon: 'programme' },
  { to: '/testing', label: 'Testing & Performance', icon: 'pulse' },
];

export function Layout() {
  const { data, error, reload } = useData();
  const [syncing, setSyncing] = useState(false);
  async function syncNow() {
    setSyncing(true);
    // Bookings are copied from Setmore by the scheduled morning/evening refresh; this just reloads the latest copy.
    await reload();
    setSyncing(false);
  }
  const sync = data?.lastSync;
  const syncedAt = sync?.finished_at ?? sync?.started_at;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Icon name="dumbbell" size={26} stroke={2.2} /></div>
          <div>
            <div className="brand-name">Client Tracker</div>
            <div className="brand-sub">Today: {fmtDate(new Date().toISOString())}</div>
          </div>
        </div>

        <nav className="side-nav" aria-label="Main">
          <h2 className="side-h"><Icon name="compass" size={16} />Navigation</h2>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => 'side-link' + (isActive ? ' active' : '')}>
              <Icon name={n.icon} />{n.label}
            </NavLink>
          ))}
        </nav>

        <div className="side-block hide-mobile">
          <h2 className="side-h"><Icon name="sync" size={16} />Setmore sync</h2>
          <div className="side-note">
            <span className="row-gap"><span className={'dot ' + (sync?.ok === false ? 'bad' : 'good')} />
              <strong>{sync ? (sync.ok === false ? 'Last sync failed' : 'Up to date') : 'Not synced yet'}</strong></span>
            {syncedAt && <span>Last synced {new Date(syncedAt).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'short', timeStyle: 'short' })}</span>}
            {sync?.ok === false && sync.message && <span>{sync.message}</span>}
          </div>
          <button type="button" className="side-link" style={{ background: 'rgba(255,255,255,0.12)', justifyContent: 'center' }}
            disabled={syncing} onClick={syncNow}><Icon name="sync" />{syncing ? 'Checking…' : 'Check for updates'}</button>
          <span className="side-small">Book, move and cancel in Setmore. Bookings are copied into this app every morning and evening.</span>
        </div>

        <button type="button" className="side-link signout" onClick={() => supabase.auth.signOut()}>
          <Icon name="logout" />Sign out
        </button>
      </aside>

      <main className="main">
        {error && <div className="banner bad"><Icon name="alert" />Couldn't load data: {error}</div>}
        {!data && !error && <div className="loading">Loading…</div>}
        {data && <Outlet />}
      </main>
    </div>
  );
}
