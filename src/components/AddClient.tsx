import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import { todayISO } from '../lib/calc';
import { Card } from './ui';
import { Icon } from './Icon';

/** Add a client straight into the app (not from Setmore). */
export function AddClient({ onClose }: { onClose: () => void }) {
  const { data, reload } = useData();
  const navigate = useNavigate();
  const [f, setF] = useState({ name: '', email: '', phone: '', status: 'Onboarding', start: todayISO(), sessions: '', goal: '', health: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const name = f.name.trim().replace(/\s+/g, ' ');
  const dupe = name ? data.clients.find((c) => c.name.toLowerCase() === name.toLowerCase()) : undefined;

  async function submit(openAfter: 'dashboard' | 'onboarding' | 'stay') {
    setBusy(true); setError(null);
    try {
      if (!name) throw new Error('Enter the client\'s name.');
      if (dupe) throw new Error(`${dupe.name} is already in the app.`);
      const email = f.email.trim(), phone = f.phone.trim();
      const { data: c, error: e1 } = await supabase.from('clients').insert({
        name, source: 'manual', status: f.status, start_date: f.start || null,
        email: email || null, phone: phone || null, has_email: !!email, has_phone: !!phone, step_contact: !!email && !!phone,
        main_goal: f.goal.trim() || null, step_goal: !!f.goal.trim(), health_notes: f.health.trim() || null, notes: f.notes.trim() || null,
      }).select('id').single();
      if (e1) throw new Error(e1.message);
      const n = Number(f.sessions);
      if (f.sessions && Number.isInteger(n) && n > 0) {
        const { error: e2 } = await supabase.from('packages').insert({ client_id: c.id, sessions: n, start_date: f.start || todayISO() });
        if (e2) throw new Error(e2.message);
        await supabase.from('clients').update({ step_package: true }).eq('id', c.id);
      }
      await reload();
      onClose();
      if (openAfter === 'dashboard') navigate(`/clients/${c.id}`);
      if (openAfter === 'onboarding') navigate('/onboarding');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Card title="Add a client" icon="onboard" action={<button type="button" className="btn ghost small" onClick={onClose}>Close</button>}>
      <p className="muted small" style={{ margin: 0 }}>
        For clients who aren't in Setmore yet, or don't book through it. If they book in Setmore later under the same name,
        their sessions link to this client automatically.
      </p>
      {error && <div className="banner bad" role="alert"><Icon name="alert" />{error}</div>}
      <div className="form-grid">
        <label className="field span2">Name *<input value={f.name} onChange={set('name')} autoFocus placeholder="First and last name" /></label>
        {dupe && <div className="banner warn span2"><Icon name="alert" />{dupe.name} is already in the app.</div>}
        <label className="field">Email<input type="email" value={f.email} onChange={set('email')} /></label>
        <label className="field">Phone<input type="tel" value={f.phone} onChange={set('phone')} /></label>
        <label className="field">Status
          <select value={f.status} onChange={set('status')}><option>Onboarding</option><option>Active</option><option>Paused</option></select></label>
        <label className="field">Start date<input type="date" value={f.start} onChange={set('start')} /></label>
        <label className="field">Package (sessions, optional)<input type="number" min={1} value={f.sessions} onChange={set('sessions')} placeholder="e.g. 10" /></label>
        <label className="field">Main goal (optional)<input value={f.goal} onChange={set('goal')} placeholder="e.g. Deadlift 100 kg" /></label>
        <label className="field span2">Health, injuries &amp; training history (optional)<textarea value={f.health} onChange={set('health')} /></label>
        <label className="field span2">Notes (optional)<input value={f.notes} onChange={set('notes')} /></label>
      </div>
      <div className="row-gap" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <button type="button" className="btn" disabled={busy} onClick={() => submit('onboarding')}>Save &amp; go to onboarding</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => submit('dashboard')}>Save &amp; open dashboard</button>
      </div>
    </Card>
  );
}
