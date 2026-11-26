import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../components/Icon';

export function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ tone: 'bad' | 'good'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    if (mode === 'up') {
      const up = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
      if (up.error) {
        setBusy(false);
        const closed = /database error|sign-ups are closed/i.test(up.error.message);
        setMsg({ tone: 'bad', text: closed ? 'This email is not allowed to use this app.' : up.error.message });
        return;
      }
      if (up.data.session) { setBusy(false); return; }
    }
    // Approved emails are confirmed automatically, so sign straight in
    const res = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (res.error) setMsg({ tone: 'bad', text: res.error.message });
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="brand" style={{ color: 'var(--ink)' }}>
          <div className="brand-mark" style={{ background: 'var(--sidebar)', color: '#fff' }}><Icon name="dumbbell" size={26} stroke={2.2} /></div>
          <div>
            <div className="brand-name">Client Tracker</div>
            <div className="muted small">{mode === 'in' ? 'Sign in to continue' : 'Create your login'}</div>
          </div>
        </div>
        <label className="field">Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">Password
          <input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={8} required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {msg && <div className={'banner ' + msg.tone} role="status">{msg.text}</div>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create login'}</button>
        <button type="button" className="btn ghost small" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null); }}>
          {mode === 'in' ? 'First time here? Create your login' : 'Already have a login? Sign in'}
        </button>
      </form>
    </div>
  );
}
