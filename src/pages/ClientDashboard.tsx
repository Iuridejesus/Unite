import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ensureExercise, save, useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import {
  addDays, bookingsFor, currentPhase, isSuperset, supersetKeys, exName, fmtDate, fmtDayTime, kg, londonDate, packageInfo, phaseEnd, phaseWeek, todayISO,
} from '../lib/calc';
import { PHASES, type ClientPhase, type ClientStatus, type SessionLog } from '../lib/types';
import { EditRow, numOrNull, type RowValues } from '../components/EditRow';
import { Avatar, Badge, Bar, Card, ErrorNote, ExerciseInput, OrderLabel, Sparkline, statusTone } from '../components/ui';
import { Icon } from '../components/Icon';
import { LogEntries, ManageExercises } from '../components/LogEntries';

function LiftChart({ series }: { series: { name: string; pts: { d: string; v: number }[] }[] }) {
  const all = series.flatMap((s) => s.pts);
  if (all.length < 2) return <div className="banner info">Log a few sessions with main lifts and the chart appears here.</div>;
  const dates = all.map((p) => p.d).sort();
  const d0 = new Date(dates[0]).getTime(), d1 = new Date(dates[dates.length - 1]).getTime() || d0 + 1;
  const lo = Math.floor(Math.min(...all.map((p) => p.v)) / 10) * 10, hi = Math.ceil(Math.max(...all.map((p) => p.v)) / 10) * 10 || lo + 10;
  const W = 640, H = 240, x = (d: string) => 44 + ((new Date(d).getTime() - d0) / Math.max(d1 - d0, 1)) * (W - 140);
  const y = (v: number) => 20 + (1 - (v - lo) / Math.max(hi - lo, 1)) * (H - 50);
  const colours = ['#1B2F5B', '#D9822B', '#2F5FAF', '#2E7D32', '#7B3FA0', '#B3261E', '#1F6F8B', '#5C4400'];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Estimated one-rep max over time for each main lift">
      {[0, 1, 2, 3, 4].map((i) => { const v = lo + (hi - lo) * i / 4; return (
        <g key={i}><line x1={44} x2={W - 96} y1={y(v)} y2={y(v)} stroke="#EEF1F5" />
          <text x={38} y={y(v) + 4} fontSize="11" textAnchor="end" fill="#5F6368">{Math.round(v)}</text></g>); })}
      <text x={44} y={H - 8} fontSize="11" fill="#5F6368">{fmtDate(dates[0])}</text>
      <text x={W - 96} y={H - 8} fontSize="11" fill="#5F6368" textAnchor="end">{fmtDate(dates[dates.length - 1])}</text>
      {series.map((s, i) => {
        const pts = [...s.pts].sort((a, b) => a.d.localeCompare(b.d));
        if (!pts.length) return null;
        const last = pts[pts.length - 1];
        return (
          <g key={s.name}>
            <polyline points={pts.map((p) => `${x(p.d)},${y(p.v)}`).join(' ')} fill="none" stroke={colours[i % 8]} strokeWidth="2.5" strokeLinejoin="round" />
            {pts.map((p) => <circle key={p.d} cx={x(p.d)} cy={y(p.v)} r="3" fill={colours[i % 8]} />)}
            <text x={x(last.d) + 8} y={y(last.v) + 4} fontSize="11" fontWeight="700" fill={colours[i % 8]}>{s.name}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function ClientDashboard() {
  const { id } = useParams();
  const { data, reload } = useData();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewPhaseId, setViewPhaseId] = useState<string | null>(null);
  const [log, setLog] = useState({ date: todayISO(), exercise: '', sets: '3', reps: '8', weight: '', rpe: '', notes: '' });
  const [goal, setGoal] = useState({ title: '', exercise: '', target: '', date: '' });
  const [planEdit, setPlanEdit] = useState(false);
  const [editPlanItemId, setEditPlanItemId] = useState<string | null>(null);
  const [phaseForm, setPhaseForm] = useState({ name: '', start: '', weeks: '', focus: '', shift: true });
  const [newDay, setNewDay] = useState(1);
  const [entriesFor, setEntriesFor] = useState<string | 'all' | null>(null);
  const [manageEx, setManageEx] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const openEntries = (id: string | 'all') => { setEntriesFor(id); setTimeout(() => document.getElementById('entries')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };

  const client = data?.clients.find((c) => c.id === id);
  const entries: SessionLog[] = useMemo(() => (data?.sessionLog ?? []).filter((s) => s.client_id === id), [data, id]);
  if (!data) return null;
  if (!client) return <Card><p>Client not found. <Link to="/">Back to Client Home</Link></p></Card>;

  const p = packageInfo(data, client.id);
  const cur = currentPhase(data, client.id);
  const phases = data.clientPhases.filter((x) => x.client_id === client.id).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const shown = phases.find((x) => x.id === viewPhaseId) ?? cur ?? phases[0] ?? null;
  const plan = shown ? data.planItems.filter((i) => i.client_phase_id === shown.id).sort((a, b) => a.day - b.day || a.order_label.localeCompare(b.order_label)) : [];
  const week = shown && shown.id === cur?.id ? phaseWeek(shown) : null;
  const planSs = supersetKeys(plan);
  const progress = cur ? Math.min(1, Math.max(0, (new Date(todayISO()).getTime() - new Date(cur.start_date).getTime()) / (cur.weeks * 7 * 86400000))) : 0;

  const mainLifts = data.exercises.filter((e) => e.is_main_lift);
  const series = mainLifts.map((e) => {
    const byDay = new Map<string, number>();
    entries.filter((s) => s.exercise_id === e.id && s.e1rm != null).forEach((s) => byDay.set(s.performed_on, Math.max(byDay.get(s.performed_on) ?? 0, Number(s.e1rm))));
    return { name: e.name, id: e.id, pts: [...byDay].map(([d, v]) => ({ d, v })).sort((a, b) => a.d.localeCompare(b.d)) };
  });
  const pbs = [...new Set(entries.map((s) => s.exercise_id))].map((exId) => {
    const rows = entries.filter((s) => s.exercise_id === exId);
    const bestE = rows.reduce<SessionLog | null>((b, s) => (s.e1rm != null && (!b || Number(s.e1rm) > Number(b.e1rm)) ? s : b), null);
    const bestW = Math.max(...rows.map((s) => Number(s.weight_kg ?? 0)));
    return { exId, name: exName(data, exId), bestW, bestE };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const goals = data.goals.filter((g) => g.client_id === client.id);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const addLog = () => run(async () => {
    if (!log.exercise.trim()) throw new Error('Type or pick an exercise.');
    const exerciseId = await ensureExercise(data, log.exercise);
    const booking = p.completed.concat(p.ahead).find((b) => londonDate(b.starts_at) === log.date);
    const ph = phases.find((x) => x.start_date <= log.date && phaseEnd(x) >= log.date);
    await save(() => supabase.from('session_log').insert({
      client_id: client.id, performed_on: log.date, exercise_id: exerciseId, setmore_id: booking?.setmore_id ?? null,
      phase_name: ph?.phase_name ?? null, sets: log.sets ? Number(log.sets) : null, reps: log.reps ? Number(log.reps) : null,
      weight_kg: log.weight ? Number(log.weight) : null, rpe: log.rpe ? Number(log.rpe) : null, notes: log.notes || null,
    }), reload);
    setLog({ ...log, weight: '', rpe: '', notes: '' });
  });

  const addGoal = () => run(async () => {
    if (!goal.title) throw new Error('Give the goal a name, e.g. "Squat 100 kg".');
    const goalExerciseId = goal.exercise.trim() ? await ensureExercise(data, goal.exercise) : null;
    await save(() => supabase.from('goals').insert({
      client_id: client.id, title: goal.title, exercise_id: goalExerciseId,
      target_kg: goal.target ? Number(goal.target) : null, target_date: goal.date || null,
    }), reload);
    setGoal({ title: '', exercise: '', target: '', date: '' });
  });

  // ---------- editing an assigned programme ----------
  function openPlanEdit(p: ClientPhase) {
    setPhaseForm({ name: p.phase_name, start: p.start_date, weeks: String(p.weeks), focus: p.focus ?? '', shift: true });
    setPlanEdit(true);
  }
  const planFields = async (v: RowValues) => {
    if (!v.exercise.trim() || !v.order.trim()) throw new Error('Choose an exercise and an order (e.g. A1).');
    return {
      order_label: v.order.trim().toUpperCase(), exercise_id: await ensureExercise(data, v.exercise), sets: numOrNull(v.sets),
      reps: v.reps.trim() || null, start_kg: numOrNull(v.startKg), weekly_increase_kg: numOrNull(v.inc) ?? 0, notes: v.notes.trim() || null,
    };
  };
  const savePlanItem = (itemId: string, v: RowValues) => run(async () => {
    const f = await planFields(v);
    await save(() => supabase.from('client_plan_items').update(f).eq('id', itemId), reload);
    setEditPlanItemId(null);
  });
  const addPlanItem = (phaseId: string, v: RowValues) => run(async () => {
    const f = await planFields(v);
    await save(() => supabase.from('client_plan_items').insert({ client_phase_id: phaseId, day: newDay, ...f }), reload);
  });
  const deletePlanItem = (itemId: string) => run(() => save(() => supabase.from('client_plan_items').delete().eq('id', itemId), reload));
  const saveClientPhase = (p: ClientPhase) => run(async () => {
    const weeks = Number(phaseForm.weeks);
    if (!phaseForm.name.trim()) throw new Error('Give the phase a name.');
    if (!phaseForm.start) throw new Error('Choose a start date.');
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 16) throw new Error('Length must be 1 to 16 weeks.');
    const { error: e1 } = await supabase.from('client_phases')
      .update({ phase_name: phaseForm.name.trim(), start_date: phaseForm.start, weeks, focus: phaseForm.focus.trim() || null }).eq('id', p.id);
    if (e1) throw new Error(e1.message);
    if (phaseForm.shift) {
      const later = phases.filter((x) => x.id !== p.id && x.start_date > p.start_date);
      let next = addDays(phaseForm.start, weeks * 7);
      for (const x of later) {
        const { error: e2 } = await supabase.from('client_phases').update({ start_date: next }).eq('id', x.id);
        if (e2) throw new Error(e2.message);
        next = addDays(next, x.weeks * 7);
      }
    }
    await reload();
  });
  const deleteClientPhase = (p: ClientPhase) => run(async () => {
    if (!window.confirm(`Delete the ${p.phase_name} phase and its exercises from ${client.name}'s programme?`)) return;
    await save(() => supabase.from('client_phases').delete().eq('id', p.id), reload);
    setPlanEdit(false); setViewPhaseId(null);
  });

  const delLog = (logId: string) => run(() => save(() => supabase.from('session_log').delete().eq('id', logId), reload));
  const setStatus = (s: ClientStatus) => run(() => save(() => supabase.from('clients').update({ status: s }).eq('id', client.id), reload));

  const nowIso = new Date().toISOString();
  const history = bookingsFor(data, client.id).filter((b) => b.starts_at <= nowIso)
    .map((b) => ({ key: b.setmore_id, date: b.starts_at }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <div className="page-head">
        <div className="row-gap" style={{ gap: 14 }}>
          <Avatar name={client.name} size={56} />
          <div>
            <Link to="/" className="small" style={{ textDecoration: 'none' }}>← Client Home</Link>
            <h1 className="page-title" style={{ fontSize: 30 }}>{client.name}</h1>
            <div className="row-gap"><Badge tone={statusTone(client.status)}>{client.status}</Badge>
              {client.main_goal && <span className="muted small">Goal: {client.main_goal}</span>}</div>
          </div>
        </div>
        <label className="field" style={{ minWidth: 160 }}>Status
          <select value={client.status} onChange={(e) => setStatus(e.target.value as ClientStatus)} disabled={busy}>
            {['Onboarding', 'Active', 'Paused', 'Finished'].map((s) => <option key={s}>{s}</option>)}
          </select></label>
      </div>
      <ErrorNote error={error} />

      <div className="grid-kpi">
        <section className="card kpi"><h3 className="kpi-label">Sessions left <span className="muted small">(current package)</span></h3>
          {p.pkg ? <>
            <span><span className={'kpi-value' + ((p.left ?? 0) <= 2 ? ' red' : '')}>{Math.max(p.left ?? 0, 0)}</span> <span className="muted">of {p.pkg.sessions}</span></span>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(p.pkg.sessions, 24)}, minmax(0,1fr))`, gap: 3, marginTop: 6 }} aria-hidden="true">
              {Array.from({ length: Math.min(p.pkg.sessions, 24) }, (_, i) => <div key={i} style={{ height: 18, borderRadius: 2, background: i < p.completed.length ? '#9DB7E3' : 'var(--blue)' }} />)}
            </div>
            <span className="muted small">Bought {fmtDate(p.pkg.start_date)}{p.unpaid > 0 ? ` · ${p.unpaid} booked beyond it` : ''}</span>
          </> : <><span className="kpi-value">–</span><Link className="small" to="/sessions">Add a package in Session Tracker</Link></>}
        </section>
        <section className="card kpi"><h3 className="kpi-label">Phase progress {cur && <span className="muted small">({cur.phase_name})</span>}</h3>
          {cur ? <div className="row-gap" style={{ gap: 16 }}>
            <svg width="76" height="76" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="32" fill="none" stroke="#DCE6F7" strokeWidth="14" />
              <circle cx="42" cy="42" r="32" fill="none" stroke="var(--blue)" strokeWidth="14" strokeDasharray={`${progress * 201} 201`} transform="rotate(-90 42 42)" /></svg>
            <div><span className="kpi-value">{Math.round(progress * 100)}%</span><br /><span className="muted">Week {phaseWeek(cur)} of {cur.weeks}</span></div>
          </div> : <><span className="kpi-value">–</span><Link className="small" to={`/programmes?client=${client.id}`}>Assign a programme</Link></>}
        </section>
        <section className="card kpi"><h3 className="kpi-label">Next session</h3>
          <span style={{ fontSize: 22, fontWeight: 900, color: 'var(--navy)' }}>{p.next ? fmtDayTime(p.next.starts_at) : '–'}</span>
          <span className="muted small">Last: {p.last ? fmtDate(p.last.starts_at) : '–'} · {p.ahead.length} booked ahead</span>
        </section>
      </div>

      <div className="cols">
        <Card className="col-wide" title="Estimated 1RM by lift (kg)" icon="chart"><LiftChart series={series} /></Card>
        <Card className="col-side" title="Main lifts" icon="dumbbell"
          action={<button type="button" className="btn ghost small" onClick={() => setManageEx(!manageEx)}>Manage exercises</button>}>
          {series.map((s) => {
            const first = s.pts[0]?.v, best = s.pts.length ? Math.max(...s.pts.map((x) => x.v)) : undefined;
            return (
              <div key={s.name} className="sess" style={{ justifyContent: 'space-between' }}>
                <span><strong style={{ color: 'var(--blue)' }}>{s.name}</strong><br />
                  <span style={{ fontSize: 24, fontWeight: 900, color: 'var(--navy)' }}>{best != null ? kg(best) : '–'}</span>
                  {first && best ? <span className="small" style={{ color: 'var(--green)', fontWeight: 700 }}> ↑ {Math.round((best / first - 1) * 100)}%</span> : null}</span>
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <Sparkline values={s.pts.map((x) => x.v)} />
                  {s.pts.length > 0 && <button type="button" className="btn ghost small" style={{ minHeight: 28 }} onClick={() => openEntries(s.id)}>Edit entries</button>}
                </span>
              </div>
            );
          })}
        </Card>
      </div>
      {manageEx && <ManageExercises onClose={() => setManageEx(false)} />}
      {entriesFor && <div id="entries"><LogEntries clientName={client.name} entries={entries}
        exerciseId={entriesFor === 'all' ? null : entriesFor} onClose={() => setEntriesFor(null)} /></div>}

      <Card title="Log a session" icon="plus">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, alignItems: 'end' }}>
          <label className="field">Date<input type="date" value={log.date} onChange={(e) => setLog({ ...log, date: e.target.value })} /></label>
          <div className="field" style={{ gridColumn: 'span 2' }}>Exercise
            <ExerciseInput id="log-ex" value={log.exercise} names={data.exercises.map((e) => e.name)}
              onChange={(v) => setLog({ ...log, exercise: v })} /></div>
          <label className="field">Sets<input type="number" min={1} value={log.sets} onChange={(e) => setLog({ ...log, sets: e.target.value })} /></label>
          <label className="field">Reps<input type="number" min={1} value={log.reps} onChange={(e) => setLog({ ...log, reps: e.target.value })} /></label>
          <label className="field">Weight (kg)<input type="number" step="0.25" min={0} value={log.weight} onChange={(e) => setLog({ ...log, weight: e.target.value })} /></label>
          <label className="field">RPE<input type="number" step="0.5" min={1} max={10} value={log.rpe} onChange={(e) => setLog({ ...log, rpe: e.target.value })} /></label>
          <label className="field" style={{ gridColumn: 'span 2' }}>Notes<input value={log.notes} onChange={(e) => setLog({ ...log, notes: e.target.value })} /></label>
          <button type="button" className="btn primary" disabled={busy} onClick={addLog}>Add to log</button>
        </div>
      </Card>

      <Card id="plan" title="Programme plan" icon="list" action={
        <div className="row-gap" style={{ flexWrap: 'wrap' }}>
          <button type="button" className={'btn small' + (showHistory ? ' blue' : '')} onClick={() => setShowHistory(!showHistory)}>
            <Icon name="clock" size={16} />Programme history{phases.length ? ` (${phases.length})` : ''}</button>
          <Link className="btn primary small" to={`/programmes?client=${client.id}`}><Icon name="plus" size={16} stroke={2.4} />Assign programme</Link>
        </div>}>
        {showHistory && (
          <div style={{ border: '1px solid var(--line2)', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h4 className="card-title" style={{ fontSize: 14 }}><Icon name="clock" size={16} />Programme history</h4>
            {phases.length === 0 ? <p className="muted" style={{ margin: 0 }}>No programmes assigned yet.</p> : (
              <div className="table-wrap">
                <table className="t" style={{ minWidth: 760, fontSize: 13 }}>
                  <thead><tr><th>Phase</th><th>From template</th><th>Dates</th><th className="c">Weeks</th><th className="c">Exercises</th>
                    <th className="c">Sessions</th><th className="c">Logged</th><th>Status</th><th><span className="sr-only">View</span></th></tr></thead>
                  <tbody>
                    {[...phases].sort((a, b) => b.start_date.localeCompare(a.start_date)).map((x) => {
                      const end = phaseEnd(x);
                      const t = todayISO();
                      const status = x.start_date > t ? 'Upcoming' : end < t ? 'Completed' : 'Current';
                      const nowIso = new Date().toISOString();
                      const sessions = bookingsFor(data, client.id).filter((b) => { const d = londonDate(b.starts_at); return d >= x.start_date && d <= end && b.starts_at <= nowIso; }).length;
                      const logged = new Set(entries.filter((e) => e.performed_on >= x.start_date && e.performed_on <= end).map((e) => e.performed_on)).size;
                      const tplName = data.templates.find((tp) => tp.id === x.template_id)?.name ?? '–';
                      return (
                        <tr key={x.id} className={x.id === shown?.id ? 'sel' : ''}>
                          <td style={{ fontWeight: 900, color: 'var(--ink)' }}>{x.phase_name}</td>
                          <td className="muted">{tplName}</td>
                          <td>{fmtDate(x.start_date)} – {fmtDate(end)}</td>
                          <td className="c">{x.weeks}</td>
                          <td className="c">{data.planItems.filter((i) => i.client_phase_id === x.id).length}</td>
                          <td className="c">{sessions}</td>
                          <td className="c">{logged}</td>
                          <td><Badge tone={status === 'Current' ? 'navy' : status === 'Completed' ? 'green' : 'grey'}>{status}</Badge></td>
                          <td><button type="button" className="btn ghost small" onClick={() => { setViewPhaseId(x.id); setPlanEdit(false); setEditPlanItemId(null); }}>
                            {x.id === shown?.id ? 'Showing' : 'View plan'}</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <span className="muted small">Sessions = Setmore sessions completed during the phase. Logged = days with exercises logged in the app.</span>
          </div>
        )}
        {phases.length > 1 && (
          <div className="seg">{phases.filter((x) => x.id === shown?.id || phaseEnd(x) >= todayISO()).map((x) => (
            <button type="button" key={x.id} className={x.id === shown?.id ? 'on' : ''} onClick={() => { setViewPhaseId(x.id); setPlanEdit(false); setEditPlanItemId(null); }}>
              {x.phase_name}{x.id === cur?.id ? ' (current)' : phaseEnd(x) < todayISO() ? ' (past)' : ''}</button>))}</div>
        )}
        {!shown ? <div className="banner info">No programme yet. <Link to={`/programmes?client=${client.id}`}>Assign one in the Programme Builder →</Link></div> : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="muted small">{shown.phase_name}: {fmtDate(shown.start_date)} – {fmtDate(phaseEnd(shown))} · {shown.weeks} weeks</span>
              {!planEdit && <button type="button" className="btn small" onClick={() => openPlanEdit(shown)}>Edit this phase</button>}
            </div>
            {planEdit && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, border: '2px solid var(--blue)', borderRadius: 8, padding: 14 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 }}>
                  <label className="field">Phase name
                    <input list="client-phase-names" value={phaseForm.name} onChange={(e) => setPhaseForm({ ...phaseForm, name: e.target.value })} />
                    <datalist id="client-phase-names">{PHASES.map((n) => <option key={n} value={n} />)}</datalist></label>
                  <label className="field">Start date<input type="date" value={phaseForm.start} onChange={(e) => setPhaseForm({ ...phaseForm, start: e.target.value })} /></label>
                  <label className="field">Length (weeks)<input type="number" min={1} max={16} style={{ width: 90 }} value={phaseForm.weeks} onChange={(e) => setPhaseForm({ ...phaseForm, weeks: e.target.value })} /></label>
                  <label className="field" style={{ flex: '1 1 160px' }}>Focus<input value={phaseForm.focus} placeholder="e.g. Heavy 3–5 reps" onChange={(e) => setPhaseForm({ ...phaseForm, focus: e.target.value })} /></label>
                </div>
                <label className="row-gap small"><input type="checkbox" checked={phaseForm.shift} onChange={(e) => setPhaseForm({ ...phaseForm, shift: e.target.checked })} />
                  Move later phases so they still follow on straight after this one</label>
                <div className="row-gap" style={{ flexWrap: 'wrap' }}>
                  <button type="button" className="btn blue small" disabled={busy} onClick={() => saveClientPhase(shown)}>Save phase details</button>
                  <button type="button" className="btn ghost small" onClick={() => { setPlanEdit(false); setEditPlanItemId(null); }}>Done editing</button>
                  <button type="button" className="btn danger small" disabled={busy} onClick={() => deleteClientPhase(shown)}><Icon name="trash" size={16} />Delete phase</button>
                </div>

                <h4 className="card-title" style={{ fontSize: 13 }}>Exercises</h4>
                <div className="table-wrap">
                  <table className="t" style={{ minWidth: 820, fontSize: 13 }}>
                    <thead><tr><th>Day</th><th className="c">Order</th><th>Exercise</th><th className="c">Sets</th><th className="c">Reps</th><th className="c">Week 1 kg</th><th className="c">Add each week</th><th>Notes</th><th><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {plan.map((i) => editPlanItemId === i.id ? (
                        <EditRow key={i.id} idPrefix={'plan-' + i.id} busy={busy} withStartKg extraCellsBefore={1} names={data.exercises.map((e) => e.name)}
                          initial={{ order: i.order_label, exercise: exName(data, i.exercise_id), sets: i.sets?.toString() ?? '', reps: i.reps ?? '',
                            startKg: i.start_kg?.toString() ?? '', inc: String(i.weekly_increase_kg ?? 0), notes: i.notes ?? '' }}
                          onSave={(v) => savePlanItem(i.id, v)} onCancel={() => setEditPlanItemId(null)} />
                      ) : (
                        <tr key={i.id}>
                          <td className="muted">Day {i.day}</td>
                          <td className="c"><OrderLabel label={i.order_label} superset={isSuperset(planSs, i)} /></td>
                          <td style={{ fontWeight: 700 }}>{exName(data, i.exercise_id)}</td>
                          <td className="c">{i.sets ?? '–'}</td><td className="c">{i.reps ?? '–'}</td>
                          <td className="c">{i.start_kg != null ? kg(i.start_kg) : '–'}</td>
                          <td className="c" style={{ color: 'var(--green)', fontWeight: 700 }}>{i.weekly_increase_kg ? `+${kg(i.weekly_increase_kg)} kg` : '–'}</td>
                          <td className="muted">{i.notes}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <button type="button" className="btn ghost small" onClick={() => setEditPlanItemId(i.id)}>Edit</button>
                            <button type="button" className="btn danger small" aria-label={`Remove ${exName(data, i.exercise_id)}`} onClick={() => deletePlanItem(i.id)}><Icon name="trash" size={16} /></button>
                          </td>
                        </tr>
                      ))}
                      <EditRow key={'new-' + plan.length} idPrefix="plan-new" busy={busy} withStartKg extraCellsBefore={1} names={data.exercises.map((e) => e.name)}
                        initial={{ order: '', exercise: '', sets: '3', reps: '8', startKg: '', inc: '2.5', notes: '' }}
                        saveLabel="Add" onSave={(v) => addPlanItem(shown.id, v)} />
                    </tbody>
                  </table>
                </div>
                <label className="row-gap small">New exercises go on
                  <select className="inp" value={newDay} onChange={(e) => setNewDay(Number(e.target.value))}>
                    {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>Day {d}</option>)}</select></label>
              </div>
            )}
            <div className="table-wrap">
              <table className="t" style={{ minWidth: 900, fontSize: 13 }}>
                <thead><tr><th>Day</th><th className="c">Order</th><th>Exercise</th><th className="c">Sets</th><th className="c">Reps</th>
                  {Array.from({ length: shown.weeks }, (_, w) => <th key={w} className={'c' + (week === w + 1 ? ' thisweek' : '')}>Week {w + 1}</th>)}<th>Notes</th></tr></thead>
                <tbody>
                  {plan.map((i, idx) => (
                    <tr key={i.id} className={'plan-row' + (i.order_label.charCodeAt(0) % 2 === 1 ? ' shade' : '') + (idx > 0 && plan[idx - 1].day !== i.day ? ' daybreak' : '')}>
                      <td className="muted">Day {i.day}</td>
                      <td className="c"><OrderLabel label={i.order_label} superset={isSuperset(planSs, i)} /></td>
                      <td style={{ fontWeight: 700 }}>{exName(data, i.exercise_id)}</td>
                      <td className="c">{i.sets ?? '–'}</td><td className="c">{i.reps ?? '–'}</td>
                      {Array.from({ length: shown.weeks }, (_, w) => (
                        <td key={w} className={'c' + (week === w + 1 ? ' thisweek' : '')}>
                          {i.start_kg != null ? kg(Number(i.start_kg) + Number(i.weekly_increase_kg) * w) : i.weekly_increase_kg > 0 ? '–' : ''}</td>))}
                      <td className="muted">{i.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {plan.some((i) => i.weekly_increase_kg > 0 && i.start_kg == null) &&
              <div className="banner warn"><Icon name="alert" />Some starting weights are still blank for this phase.</div>}
          </>
        )}
      </Card>

      <div className="cols">
        <Card className="col-wide" title="Goals" icon="target">
          {goals.length === 0 && <p className="muted" style={{ margin: 0 }}>No goals yet.</p>}
          {goals.map((g) => {
            const best = g.exercise_id ? Math.max(0, ...entries.filter((s) => s.exercise_id === g.exercise_id).map((s) => Number(s.weight_kg ?? 0))) : 0;
            const pct = g.target_kg ? Math.min(100, (best / Number(g.target_kg)) * 100) : 0;
            return (
              <div key={g.id} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>{g.title}</strong>
                  <span className="muted small">{g.target_kg ? `${kg(best)} / ${kg(g.target_kg)} kg` : ''}{g.target_date ? ` · by ${fmtDate(g.target_date)}` : ''}</span></div>
                {g.target_kg ? <Bar pct={pct} height={14} /> : null}
              </div>
            );
          })}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, alignItems: 'end' }}>
            <label className="field" style={{ gridColumn: 'span 2' }}>New goal<input placeholder="e.g. Squat 100 kg" value={goal.title} onChange={(e) => setGoal({ ...goal, title: e.target.value })} /></label>
            <div className="field">Exercise (optional)
              <ExerciseInput id="goal-ex" value={goal.exercise} names={data.exercises.map((e) => e.name)} placeholder="e.g. Deadlift"
                onChange={(v) => setGoal({ ...goal, exercise: v })} /></div>
            <label className="field">Target kg<input type="number" value={goal.target} onChange={(e) => setGoal({ ...goal, target: e.target.value })} /></label>
            <label className="field">By<input type="date" value={goal.date} onChange={(e) => setGoal({ ...goal, date: e.target.value })} /></label>
            <button type="button" className="btn small" disabled={busy} onClick={addGoal}>Add goal</button>
          </div>
        </Card>
        <Card className="col-side" id="pbs" title="Personal bests" icon="trophy"
          action={pbs.length > 0 && <button type="button" className="btn ghost small" onClick={() => openEntries('all')}>Edit all entries</button>}>
          {pbs.length === 0 ? <p className="muted" style={{ margin: 0 }}>Log sessions to see personal bests.</p> : (
            <div className="table-wrap"><table className="t" style={{ fontSize: 13 }}>
              <thead><tr><th>Exercise</th><th>Best kg</th><th>Best e1RM</th><th>Date</th><th><span className="sr-only">Edit</span></th></tr></thead>
              <tbody>{pbs.map((b) => <tr key={b.exId}><td style={{ fontWeight: 700 }}>{b.name}</td><td style={{ fontWeight: 700, color: 'var(--navy)' }}>{kg(b.bestW)}</td>
                <td>{b.bestE ? `${kg(b.bestE.e1rm)} (${kg(b.bestE.weight_kg)} × ${b.bestE.reps})` : '–'}</td><td className="muted">{b.bestE ? fmtDate(b.bestE.performed_on) : '–'}</td>
                <td><button type="button" className="btn ghost small" style={{ minHeight: 28 }} onClick={() => openEntries(b.exId)}>Edit</button></td></tr>)}</tbody>
            </table></div>)}
        </Card>
      </div>

      <Card id="history" title="Session history" icon="clock">
        {history.length === 0 && entries.length === 0 && <p className="muted" style={{ margin: 0 }}>No sessions yet.</p>}
        {history.slice(0, 30).map((h) => {
          const day = londonDate(h.date);
          const logged = entries.filter((s) => s.performed_on === day);
          return (
            <div key={h.key} className="sess" style={{ alignItems: 'flex-start' }}>
              <span className="sess-dot" style={{ background: '#2E7D32', color: '#fff' }}>✓</span>
              <div style={{ flex: 1 }}>
                <strong>{fmtDayTime(h.date)}</strong>
                {logged.length === 0 ? <div className="muted small">Nothing logged for this session</div> : (
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {logged.map((s) => <li key={s.id} className="small">{exName(data, s.exercise_id)}: {s.sets ?? '?'} × {s.reps ?? '?'}{s.weight_kg != null ? ` @ ${kg(s.weight_kg)} kg` : ''}{s.rpe ? ` · RPE ${kg(s.rpe)}` : ''}{s.notes ? ` · ${s.notes}` : ''}
                      {' '}<button type="button" className="btn ghost small" style={{ minHeight: 24, padding: '0 6px' }} onClick={() => openEntries(s.exercise_id)}>Edit</button>
                      <button type="button" className="btn danger small" style={{ minHeight: 24, padding: '0 6px' }} aria-label="Delete entry"
                        onClick={() => { if (window.confirm(`Delete ${exName(data, s.exercise_id)} on ${fmtDate(s.performed_on)}?`)) delLog(s.id); }}><Icon name="trash" size={14} /></button></li>)}
                  </ul>)}
              </div>
            </div>
          );
        })}
        {entries.filter((s) => !history.some((h) => londonDate(h.date) === s.performed_on)).length > 0 && (
          <div className="muted small">Also logged on days without a Setmore booking: {[...new Set(entries.filter((s) => !history.some((h) => londonDate(h.date) === s.performed_on)).map((s) => fmtDate(s.performed_on)))].join(', ')}</div>
        )}
        <span className="muted small">Sessions come from Setmore. Log what was done in each one with "Log a session" above.</span>
      </Card>
    </>
  );
}
