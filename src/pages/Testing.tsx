import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ensureExercise, save, useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import { addDays, currentPhase, exName, fmtDate, phaseEnd, todayISO } from '../lib/calc';
import {
  FORMULAS, HOW_TO, ZONES, dsi as calcDsi, epley, brzycki, lander, estimate1RM, powerWatts, rateDSI, rateEPR, rateRSI,
  round1, round25, rsi as calcRsi, trainingFocus, type Formula,
} from '../lib/strength';
import type { Test, TestLift } from '../lib/types';
import { Avatar, Badge, Card, ErrorNote, ExerciseInput } from '../components/ui';
import { Icon } from '../components/Icon';

interface LiftRow { exercise: string; weight: string; reps: string }
interface Form {
  tested_on: string; formula: Formula; lifts: LiftRow[];
  rsiH: string; rsiCt: string; cmj: string; imtp: string; load: string; vel: string; notes: string;
}
const DEFAULT_LIFTS = ['Back Squat', 'Bench Press', 'Deadlift', 'Power Clean'];
const blankForm = (): Form => ({
  tested_on: todayISO(), formula: 'avg', lifts: DEFAULT_LIFTS.map((e) => ({ exercise: e, weight: '', reps: '5' })),
  rsiH: '', rsiCt: '', cmj: '', imtp: '', load: '', vel: '', notes: '',
});
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const orNull = (n: number) => (isFinite(n) ? n : null);

function HowTo({ k, open, onToggle }: { k: string; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="info-btn" aria-expanded={open} aria-label="How to run this test" title="How to run this test" onClick={onToggle}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5h.01" /></svg>
      <span className="sr-only">{k}</span>
    </button>
  );
}
function HowToPanel({ k }: { k: string }) {
  const h = HOW_TO[k];
  return (
    <div className="howto">
      <strong>How to run it</strong>
      <ol>{h.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {h.kit && <div className="small muted"><strong>Equipment:</strong> {h.kit}</div>}
    </div>
  );
}

export function Testing() {
  const { data, reload } = useData();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(blankForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [info, setInfo] = useState<Record<string, boolean>>({});
  const [newLift, setNewLift] = useState('');
  const [zoneIdx, setZoneIdx] = useState(0);
  const [pct, setPct] = useState(0.75);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clients = useMemo(() => (data?.clients ?? []).filter((c) => c.status !== 'Finished').sort((a, b) => a.name.localeCompare(b.name)), [data]);
  const clientId = params.get('client') ?? clients[0]?.id ?? '';
  const client = clients.find((c) => c.id === clientId);
  useEffect(() => { setForm(blankForm()); setEditingId(null); setViewId(null); setStep(0); setNotice(null); }, [clientId]);

  if (!data) return null;
  if (!client) return <Card><p>No clients yet. <Link to="/onboarding">Onboard a client first →</Link></p></Card>;

  const tests: Test[] = data.tests.filter((t) => t.client_id === client.id)
    .sort((a, b) => b.tested_on.localeCompare(a.tested_on) || b.created_at.localeCompare(a.created_at));
  const liftsOf = (t: Test): TestLift[] => data.testLifts.filter((l) => l.test_id === t.id);
  const viewed = tests.find((t) => t.id === viewId) ?? tests[0] ?? null;
  const toggle = (k: string) => setInfo({ ...info, [k]: !info[k] });

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  // ---------- step 1: form ----------
  const setLift = (i: number, patch: Partial<LiftRow>) => setForm({ ...form, lifts: form.lifts.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  const liveLifts = form.lifts.map((l) => {
    const w = num(l.weight), r = num(l.reps);
    return { ...l, w, r, epley: epley(w, r), brzycki: brzycki(w, r), lander: lander(w, r), est: estimate1RM(w, r, form.formula) };
  });
  const onStyle = (f: Formula) => ({ color: form.formula === f || form.formula === 'avg' ? 'var(--text)' : '#9AA0A6', fontWeight: form.formula === f ? 700 : 400 });

  const addLift = () => {
    const n = newLift.trim();
    if (!n) return;
    if (form.lifts.some((l) => l.exercise.toLowerCase() === n.toLowerCase())) { setNewLift(''); return; }
    setForm({ ...form, lifts: [...form.lifts, { exercise: n, weight: '', reps: '5' }] });
    setNewLift('');
  };

  const saveTest = () => run(async () => {
    const rows = liveLifts.filter((l) => l.exercise.trim() && isFinite(l.w) && isFinite(l.r));
    const hasPower = [form.rsiH, form.rsiCt, form.cmj, form.imtp, form.load, form.vel].some((v) => v.trim() !== '');
    if (!rows.length && !hasPower) throw new Error('Enter at least one lift (weight and reps) or a power test result.');
    const fields = {
      client_id: client.id, tested_on: form.tested_on, formula: form.formula,
      rsi_jump_cm: orNull(num(form.rsiH)), rsi_contact_ms: orNull(num(form.rsiCt)), dsi_cmj_n: orNull(num(form.cmj)),
      dsi_imtp_n: orNull(num(form.imtp)), power_load_kg: orNull(num(form.load)), power_velocity: orNull(num(form.vel)),
      notes: form.notes.trim() || null,
    };
    let testId = editingId;
    if (testId) {
      const { error: e1 } = await supabase.from('tests').update(fields).eq('id', testId);
      if (e1) throw new Error(e1.message);
      const { error: e2 } = await supabase.from('test_lifts').delete().eq('test_id', testId);
      if (e2) throw new Error(e2.message);
    } else {
      const { data: t, error: e1 } = await supabase.from('tests').insert(fields).select('id').single();
      if (e1) throw new Error(e1.message);
      testId = t.id as string;
    }
    const liftRows = [];
    for (const l of rows) {
      liftRows.push({ test_id: testId, exercise_id: await ensureExercise(data, l.exercise), weight_kg: l.w, reps: l.r, est_1rm: Math.round(l.est * 10) / 10 });
    }
    if (liftRows.length) {
      const { error: e3 } = await supabase.from('test_lifts').insert(liftRows);
      if (e3) throw new Error(e3.message);
    }
    await reload();
    setNotice(`Test ${editingId ? 'updated' : 'saved'} to ${client.name}'s profile – it's in their test history below and ready to apply to their programme.`);
    setEditingId(null); setViewId(testId); setForm(blankForm()); setStep(1);
  });

  const editTest = (t: Test) => {
    const ls = liftsOf(t);
    setForm({
      tested_on: t.tested_on, formula: t.formula,
      lifts: ls.length ? ls.map((l) => ({ exercise: exName(data, l.exercise_id), weight: l.weight_kg?.toString() ?? '', reps: l.reps?.toString() ?? '' })) : blankForm().lifts,
      rsiH: t.rsi_jump_cm?.toString() ?? '', rsiCt: t.rsi_contact_ms?.toString() ?? '', cmj: t.dsi_cmj_n?.toString() ?? '',
      imtp: t.dsi_imtp_n?.toString() ?? '', load: t.power_load_kg?.toString() ?? '', vel: t.power_velocity?.toString() ?? '', notes: t.notes ?? '',
    });
    setEditingId(t.id); setNotice(null); setStep(0);
  };
  const deleteTest = (t: Test) => run(async () => {
    if (!window.confirm(`Delete the test from ${fmtDate(t.tested_on)}?`)) return;
    await save(() => supabase.from('tests').delete().eq('id', t.id), reload);
    if (viewId === t.id) setViewId(null);
  });

  // ---------- results for a saved test ----------
  function metrics(t: Test) {
    const ls = liftsOf(t);
    const oneRm = (name: string) => {
      const ex = data!.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
      const l = ex && ls.find((x) => x.exercise_id === ex.id);
      return l?.est_1rm != null ? Number(l.est_1rm) : NaN;
    };
    const r = t.rsi_jump_cm != null && t.rsi_contact_ms ? calcRsi(Number(t.rsi_jump_cm), Number(t.rsi_contact_ms)) : NaN;
    const d = t.dsi_cmj_n != null && t.dsi_imtp_n ? calcDsi(Number(t.dsi_cmj_n), Number(t.dsi_imtp_n)) : NaN;
    const sq = oneRm('Back Squat'), pc = oneRm('Power Clean');
    const e = sq / pc;
    const p = t.power_load_kg != null && t.power_velocity != null ? powerWatts(Number(t.power_load_kg), Number(t.power_velocity)) : NaN;
    return { ls, r, d, e, p, sq, bp: oneRm('Bench Press'), dl: oneRm('Deadlift') };
  }
  const m = viewed ? metrics(viewed) : null;
  const prev = viewed ? tests.find((t) => t.tested_on < viewed.tested_on) : undefined;
  const pm = prev ? metrics(prev) : null;
  const fmt2 = (n: number) => (isFinite(n) ? n.toFixed(2) : '–');
  const change = (a: number, b: number | undefined) => (isFinite(a) && b !== undefined && isFinite(b) ? `${a - b >= 0 ? '+' : ''}${round1(a - b)} since last test` : '');

  // ---------- apply ----------
  const targetPhase = currentPhase(data, client.id)
    ?? data.clientPhases.filter((p) => p.client_id === client.id && p.start_date > todayISO()).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  const zl = m?.ls[Math.min(zoneIdx, (m?.ls.length ?? 1) - 1)];
  const zlRm = zl?.est_1rm != null ? Number(zl.est_1rm) : NaN;
  const applyToProgramme = () => run(async () => {
    if (!targetPhase || !zl) return;
    const items = data.planItems.filter((i) => i.client_phase_id === targetPhase.id && i.exercise_id === zl.exercise_id);
    if (!items.length) throw new Error(`${exName(data, zl.exercise_id)} isn't in ${client.name}'s ${targetPhase.phase_name} phase. Add it to their plan first.`);
    const kg = round25(zlRm * pct);
    await save(() => supabase.from('client_plan_items').update({ start_kg: kg }).in('id', items.map((i) => i.id)), reload);
    setNotice(`${exName(data, zl.exercise_id)} Week 1 in ${client.name}'s ${targetPhase.phase_name} phase set to ${kg} kg (${Math.round(pct * 100)}% of ${round1(zlRm)} kg). Later weeks follow the weekly increase.`);
  });

  // volume (logged sessions, last 8 weeks)
  const monday = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return addDays(iso, -((d.getUTCDay() + 6) % 7)); };
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(monday(todayISO()), -7 * (7 - i)));
  const vol = weeks.map((w) => data.sessionLog.filter((s) => s.client_id === client.id && monday(s.performed_on) === w)
    .reduce((a, s) => a + (s.sets ?? 0) * (s.reps ?? 0) * Number(s.weight_kg ?? 0), 0));
  const maxVol = Math.max(1, ...vol);
  const focus = m ? trainingFocus(m.d, m.e) : null;

  const stepBtn = (i: number, label: string) => (
    <button type="button" key={i} className={'step-pill' + (step === i ? ' on' : '')} onClick={() => setStep(i)} aria-current={step === i ? 'step' : undefined}>
      <span className="step-num">{i + 1}</span>{label}</button>
  );

  return (
    <>
      <div className="page-head">
        <div className="row-gap" style={{ gap: 14 }}>
          <Avatar name={client.name} size={56} />
          <div>
            <span className="muted small">Testing &amp; performance</span>
            <label style={{ display: 'block' }}><span className="sr-only">Client being tested</span>
              <select className="client-select" value={client.id} onChange={(e) => navigate(`/testing?client=${e.target.value}`)}>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <span className="muted small">Results are saved to this client's profile · <Link to={`/clients/${client.id}`}>Open dashboard</Link></span>
          </div>
        </div>
        <div className="row-gap" style={{ flexWrap: 'wrap' }}>{stepBtn(0, editingId ? 'Edit test' : 'Test')}{stepBtn(1, 'Results')}{stepBtn(2, 'Apply to training')}</div>
      </div>
      <ErrorNote error={error} />
      {notice && <div className="banner good"><Icon name="check" />{notice}</div>}

      {step === 0 && (
        <>
          <Card title={<>Strength – rep-max test <HowTo k="strength" open={!!info.strength} onToggle={() => toggle('strength')} /></>} icon="dumbbell"
            action={<div className="row-gap" style={{ flexWrap: 'wrap' }}>
              <label className="row-gap small muted">Test date<input type="date" className="inp" value={form.tested_on} onChange={(e) => setForm({ ...form, tested_on: e.target.value })} /></label>
              <span className="row-gap small muted">Method <HowTo k="methods" open={!!info.methods} onToggle={() => toggle('methods')} /></span>
              <div className="seg" role="radiogroup" aria-label="1RM method">{FORMULAS.map((f) =>
                <button type="button" key={f.key} role="radio" aria-checked={form.formula === f.key} title={`${f.label} (${f.name}) – ${f.best}`}
                  className={form.formula === f.key ? 'on' : ''} onClick={() => setForm({ ...form, formula: f.key })}>{f.label}</button>)}</div>
            </div>}>
            {info.methods && <HowToPanel k="methods" />}
            {info.strength && <HowToPanel k="strength" />}
            <div className="table-wrap">
              <table className="t" style={{ minWidth: 820, fontSize: 13 }}>
                <thead><tr><th>Lift</th><th>Weight (kg)</th><th>Reps</th><th className="c">Standard<br /><span className="muted" style={{ fontWeight: 400 }}>(Epley)</span></th><th className="c">Cautious<br /><span className="muted" style={{ fontWeight: 400 }}>(Brzycki)</span></th><th className="c">Middle<br /><span className="muted" style={{ fontWeight: 400 }}>(Lander)</span></th><th className="c">Estimated 1RM<br /><span className="muted" style={{ fontWeight: 400 }}>({FORMULAS.find((f) => f.key === form.formula)?.label})</span></th><th><span className="sr-only">Remove</span></th></tr></thead>
                <tbody>
                  {liveLifts.map((l, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 700 }}>{l.exercise}</td>
                      <td><input className="inp yellow num" type="number" step="0.5" min="0" aria-label={`${l.exercise} weight`} value={l.weight} onChange={(e) => setLift(i, { weight: e.target.value })} /></td>
                      <td><input className="inp yellow num" style={{ width: 60 }} type="number" min="1" max="30" aria-label={`${l.exercise} reps`} value={l.reps} onChange={(e) => setLift(i, { reps: e.target.value })} /></td>
                      <td className="c" style={onStyle('epley')}>{round1(l.epley)}</td>
                      <td className="c" style={onStyle('brzycki')}>{round1(l.brzycki)}</td>
                      <td className="c" style={onStyle('lander')}>{round1(l.lander)}</td>
                      <td className="c"><span className="big-num">{round1(l.est)}</span> kg</td>
                      <td><button type="button" className="btn danger small" aria-label={`Remove ${l.exercise} from this test`} onClick={() => setForm({ ...form, lifts: form.lifts.filter((_, k) => k !== i) })}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="add-lift">
              <strong style={{ color: 'var(--blue)' }}>+ Add a lift to test</strong>
              <ExerciseInput id="test-add" className="inp" style={{ minWidth: 220 }} value={newLift}
                names={data.exercises.map((e) => e.name).filter((n) => !form.lifts.some((l) => l.exercise.toLowerCase() === n.toLowerCase()))} onChange={setNewLift} />
              <button type="button" className="btn blue small" onClick={addLift}>Add</button>
              <span className="muted small">Back Squat and Power Clean are used for the EPR.</span>
            </div>
            <div className="banner info small" style={{ display: 'block', lineHeight: 1.6 }}>
              <strong>How the estimate works:</strong> one hard set of 2–10 reps is turned into an estimated one-rep max, so the client never has to lift a true max.
              {' '}<strong>Standard</strong> is a good all-rounder · <strong>Cautious</strong> gives the lowest number (safest for newer lifters) ·
              {' '}<strong>Middle</strong> sits in between · <strong>Average</strong> uses all three and is recommended. Tap the ⓘ next to "Method" for how to test.
            </div>
          </Card>

          <Card title="Power, speed & reactivity" icon="zap">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
              {([
                ['rsi', 'Reactive Strength Index (RSI)', 'Drop jump: jump height ÷ ground contact time', [['Jump height (cm)', 'rsiH'], ['Contact time (ms)', 'rsiCt']]],
                ['dsi', 'Dynamic Strength Index (DSI)', 'Jump (CMJ) peak force ÷ isometric pull peak force', [['CMJ peak force (N)', 'cmj'], ['Isometric peak force (N)', 'imtp']]],
                ['epr', 'Explosive Power Ratio (EPR)', 'Back squat 1RM ÷ power clean 1RM – taken from the strength test', []],
                ['power', 'Power', 'Force × velocity, with force = load × 9.81', [['Load (kg)', 'load'], ['Mean bar speed (m/s)', 'vel']]],
              ] as [string, string, string, [string, keyof Form][]][]).map(([k, title, how, fields]) => (
                <div key={k} className="test-card">
                  <span className="test-title">{title}<HowTo k={k} open={!!info[k]} onToggle={() => toggle(k)} /></span>
                  <span className="muted small">{how}</span>
                  {info[k] && <HowToPanel k={k} />}
                  {fields.map(([label, f]) => (
                    <label key={f} className="test-field">{label}
                      <input className="inp yellow" style={{ width: 100, textAlign: 'right' }} type="number" step="any" value={form[f] as string}
                        onChange={(e) => setForm({ ...form, [f]: e.target.value })} /></label>
                  ))}
                </div>
              ))}
            </div>
            <label className="field">Notes (optional)<input value={form.notes} placeholder="e.g. tired after work, new shoes" onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
            <div className="row-gap" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {editingId && <button type="button" className="btn ghost" onClick={() => { setEditingId(null); setForm(blankForm()); }}>Cancel edit</button>}
              <button type="button" className="btn primary big" disabled={busy} onClick={saveTest}>{editingId ? 'Update test' : `Save to ${client.name}`} &amp; see results →</button>
            </div>
          </Card>
        </>
      )}

      {step === 1 && (
        !viewed || !m ? <Card><div className="banner info">No tests saved for {client.name} yet. <button type="button" className="btn small" onClick={() => setStep(0)}>Run a test</button></div></Card> : (
          <>
            <span className="muted">Showing the test from <strong>{fmtDate(viewed.tested_on)}</strong>{viewed.notes ? ` · ${viewed.notes}` : ''}</span>
            <div className="grid-kpi">
              {[
                { label: 'Back Squat 1RM', value: isFinite(m.sq) ? `${round1(m.sq)} kg` : '–', rate: change(m.sq, pm?.sq) || (isFinite(m.sq) ? 'First test' : 'Not tested'), tone: 'green' as const, note: 'Estimated from the rep-max test.' },
                { label: 'RSI (drop jump)', value: fmt2(m.r), rate: rateRSI(m.r)[0], tone: rateRSI(m.r)[1], note: 'Guide: 1.5 moderate · 2.0 good · 2.5+ excellent.' },
                { label: 'DSI', value: fmt2(m.d), rate: rateDSI(m.d)[0], tone: rateDSI(m.d)[1], note: 'Under 0.60: more explosive work. Over 0.80: more heavy strength.' },
                { label: 'EPR', value: fmt2(m.e), rate: rateEPR(m.e)[0], tone: rateEPR(m.e)[1], note: 'Target 1.5–1.6 (about 0.2 higher for full cleans).' },
                { label: 'Power (bar)', value: isFinite(m.p) ? `${Math.round(m.p)} W` : '–', rate: isFinite(m.p) ? `${viewed.power_velocity} m/s` : 'Not tested', tone: 'blue' as const, note: 'Load × 9.81 × bar speed.' },
              ].map((c) => (
                <section key={c.label} className="card kpi">
                  <h3 className="kpi-label">{c.label}</h3>
                  <span className="kpi-value">{c.value}</span>
                  <Badge tone={c.tone === 'blue' ? 'blue' : c.tone}>{c.rate}</Badge>
                  <span className="muted small">{c.note}</span>
                </section>
              ))}
            </div>
            {m.ls.length > 0 && (
              <Card title="Strength profile – estimated 1RM" icon="chart">
                {(() => { const top = Math.max(...m.ls.map((l) => Number(l.est_1rm ?? 0)), 1); return m.ls.map((l) => (
                  <div key={l.id} className="profile-row">
                    <strong>{exName(data, l.exercise_id)}</strong>
                    <div className="bar" style={{ height: 18 }}><div className="bar-fill" style={{ width: `${Number(l.est_1rm ?? 0) / top * 100}%` }} /></div>
                    <span className="big-num" style={{ fontSize: 15, textAlign: 'right' }}>{round1(Number(l.est_1rm))} kg</span>
                  </div>)); })()}
              </Card>
            )}
            <div className="row-gap" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn primary big" onClick={() => setStep(2)}>Apply to training →</button></div>
          </>
        )
      )}

      {step === 2 && (
        !viewed || !m || !focus ? <Card><div className="banner info">Save a test first, then apply it here.</div></Card> : (
          <>
            <section className={'card focus ' + focus.tone}>
              <span className="muted small" style={{ fontWeight: 700 }}>RECOMMENDED TRAINING FOCUS · test {fmtDate(viewed.tested_on)}</span>
              <span style={{ fontSize: 24, fontWeight: 900, color: 'var(--ink)' }}>{focus.title}</span>
              <span>{focus.why}</span>
              {focus.points.length > 0 && <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>{focus.points.map((p) => <li key={p}>{p}</li>)}</ul>}
            </section>
            <div className="cols">
              <Card className="col-wide" title="Working weights from 1RM" icon="target"
                action={m.ls.length > 0 && <div className="seg">{m.ls.map((l, i) => <button type="button" key={l.id} className={i === Math.min(zoneIdx, m.ls.length - 1) ? 'on' : ''} onClick={() => setZoneIdx(i)}>{exName(data, l.exercise_id)}</button>)}</div>}>
                {!zl ? <p className="muted" style={{ margin: 0 }}>This test has no lifts.</p> : (
                  <>
                    <span className="muted small">{exName(data, zl.exercise_id)} · estimated 1RM <strong style={{ color: 'var(--navy)' }}>{round1(zlRm)} kg</strong> · rounded to 2.5 kg</span>
                    <table className="t" style={{ fontSize: 13 }}>
                      <thead><tr><th>Zone</th><th>% of 1RM</th><th>Weight</th><th>Typical reps</th></tr></thead>
                      <tbody>{ZONES.map(([name, lo, hi, reps]) => (
                        <tr key={name} className={pct >= lo && pct <= hi && name !== 'Speed / power' ? 'sel' : ''}>
                          <td style={{ fontWeight: 700 }}>{name}</td><td>{Math.round(lo * 100)}–{Math.round(hi * 100)}%</td>
                          <td style={{ fontWeight: 900, color: 'var(--navy)' }}>{round25(zlRm * lo)}–{round25(zlRm * hi)} kg</td><td className="muted">{reps}</td></tr>))}</tbody>
                    </table>
                    {targetPhase ? (
                      <div className="row-gap" style={{ flexWrap: 'wrap', background: 'var(--soft)', borderRadius: 6, padding: 12 }}>
                        <span>Set Week 1 of the <strong>{targetPhase.phase_name}</strong> phase ({fmtDate(targetPhase.start_date)} – {fmtDate(phaseEnd(targetPhase))}) to</span>
                        <div className="seg">{[0.65, 0.7, 0.75, 0.8, 0.85].map((p) => <button type="button" key={p} className={pct === p ? 'on' : ''} onClick={() => setPct(p)}>{Math.round(p * 100)}%</button>)}</div>
                        <strong>= {round25(zlRm * pct)} kg</strong>
                        <button type="button" className="btn blue" disabled={busy} onClick={applyToProgramme}>Apply to programme</button>
                      </div>
                    ) : <div className="banner info">No current or upcoming programme for {client.name}. <Link to={`/programmes?client=${client.id}`}>Assign one →</Link></div>}
                  </>
                )}
              </Card>
              <Card className="col-side" title="Progression rule – double progression" icon="list">
                <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7, fontSize: 13 }}>
                  <li>Pick a rep range, e.g. 6–8, and start at the bottom (3 × 6).</li>
                  <li>Add reps each session until every set reaches the top (3 × 8).</li>
                  <li>Then add the smallest jump (e.g. 2.5 kg) and go back to 6 reps.</li>
                  <li>Every 4th–6th week, deload: same weight, about half the sets.</li>
                </ol>
                <div className="banner warn small">Stop the set early if bar speed drops sharply, or for any joint or nerve discomfort. Keep effort submaximal (RPE 7–8).</div>
              </Card>
            </div>
            <Card title="Training volume – sets × reps × load per week (logged sessions)" icon="chart">
              {vol.every((v) => v === 0) ? <p className="muted" style={{ margin: 0 }}>Nothing logged in the last 8 weeks. Log sessions on {client.name}'s dashboard to see volume.</p> : (
                <div className="vol-chart">
                  {vol.map((v, i) => (
                    <div key={weeks[i]} className="vol-col">
                      <span className="small" style={{ fontWeight: 700, color: 'var(--navy)' }}>{v ? `${(v / 1000).toFixed(1)}t` : ''}</span>
                      <div className="vol-bar" style={{ height: `${(v / maxVol) * 140}px` }} />
                      <span className="small muted">{fmtDate(weeks[i]).slice(0, 5)}</span>
                    </div>
                  ))}
                </div>
              )}
              <span className="muted small">Volume rising steadily, with planned drops in deload weeks, is what you want. Sudden jumps raise injury risk.</span>
            </Card>
          </>
        )
      )}

      <Card title={`Test history – ${client.name}`} icon="clock">
        {tests.length === 0 ? <p className="muted" style={{ margin: 0 }}>No tests saved yet.</p> : (
          <div className="table-wrap">
            <table className="t" style={{ minWidth: 820, fontSize: 13 }}>
              <thead><tr><th>Date</th><th>Squat 1RM</th><th>Bench 1RM</th><th>Deadlift 1RM</th><th>RSI</th><th>DSI</th><th>EPR</th><th>Power</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{tests.map((t) => {
                const x = metrics(t);
                return (
                  <tr key={t.id} className={viewed?.id === t.id ? 'sel' : ''}>
                    <td style={{ fontWeight: 700 }}>{fmtDate(t.tested_on)}</td>
                    <td>{round1(x.sq)}</td><td>{round1(x.bp)}</td><td>{round1(x.dl)}</td>
                    <td>{fmt2(x.r)}</td><td>{fmt2(x.d)}</td><td>{fmt2(x.e)}</td><td>{isFinite(x.p) ? `${Math.round(x.p)} W` : '–'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn ghost small" onClick={() => { setViewId(t.id); setStep(1); setNotice(null); }}>View</button>
                      <button type="button" className="btn ghost small" onClick={() => editTest(t)}>Edit</button>
                      <button type="button" className="btn danger small" aria-label={`Delete test from ${fmtDate(t.tested_on)}`} onClick={() => deleteTest(t)}><Icon name="trash" size={16} /></button>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
