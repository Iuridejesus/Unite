import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ensureExercise, save, useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import { addDays, exName, fmtDate, isSuperset, kg, roundTo, supersetKeys, todayISO } from '../lib/calc';
import { PHASES, type TemplateItem, type TemplatePhase } from '../lib/types';
import { Card, ErrorNote, ExerciseInput, OrderLabel } from '../components/ui';
import { Icon } from '../components/Icon';

function nextMonday(): string {
  const t = todayISO();
  const dow = new Date(t + 'T12:00:00Z').getUTCDay();
  return addDays(t, ((8 - dow) % 7) || 7);
}

export function Programmes() {
  const { data, reload } = useData();
  const [params] = useSearchParams();
  const [tplId, setTplId] = useState<string | null>(null);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [day, setDay] = useState(1);
  const [extraDay, setExtraDay] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [row, setRow] = useState({ order: '', exercise: '', sets: '3', reps: '8', inc: '2.5', notes: '' });
  const [clientId, setClientId] = useState<string>(params.get('client') ?? '');
  const [start, setStart] = useState(nextMonday());
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [assigned, setAssigned] = useState<string | null>(null);

  const tpl = data?.templates.find((t) => t.id === tplId) ?? data?.templates[0];
  const phases: TemplatePhase[] = useMemo(() => data && tpl
    ? data.templatePhases.filter((p) => p.template_id === tpl.id).sort((a, b) => a.position - b.position) : [], [data, tpl]);
  const pi = Math.min(phaseIdx, Math.max(phases.length - 1, 0));
  const phase = phases[pi];
  const itemsOf = (phaseId: string): TemplateItem[] => (data?.templateItems ?? []).filter((i) => i.phase_id === phaseId)
    .sort((a, b) => a.day - b.day || a.order_label.localeCompare(b.order_label));
  const items = phase ? itemsOf(phase.id) : [];
  const ssKeys = supersetKeys(items);
  const days = Array.from(new Set([...items.map((i) => i.day), ...(extraDay ? [extraDay] : [])])).sort();
  if (!days.length) days.push(1);
  const curDay = days.includes(day) ? day : days[0];

  if (!data) return null;
  const clients = data.clients.filter((c) => c.status !== 'Finished').sort((a, b) => a.name.localeCompare(b.name));
  const client = clients.find((c) => c.id === clientId) ?? clients[0];

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const newTemplate = () => run(async () => {
    const name = window.prompt('Template name', 'New template');
    if (!name) return;
    const phaseName = window.prompt(`First phase (${PHASES.join(', ')})`, 'Foundation') || 'Foundation';
    const { data: t, error: e1 } = await supabase.from('templates').insert({ name }).select().single();
    if (e1) throw new Error(e1.message);
    await save(() => supabase.from('template_phases').insert({ template_id: t.id, position: 1, phase_name: phaseName, weeks: 6 }), reload);
    setTplId(t.id); setPhaseIdx(0);
  });

  const addPhase = () => run(async () => {
    if (!tpl) return;
    const name = window.prompt(`Phase name (${PHASES.join(', ')})`, 'Strength');
    if (!name) return;
    await save(() => supabase.from('template_phases').insert({ template_id: tpl.id, position: phases.length + 1, phase_name: name, weeks: 8 }), reload);
    setPhaseIdx(phases.length);
  });

  const removePhase = () => run(async () => {
    if (!phase || !window.confirm(`Remove the ${phase.phase_name} phase and its exercises from this template?`)) return;
    await save(() => supabase.from('template_phases').delete().eq('id', phase.id), reload);
    setPhaseIdx(0);
  });

  const setWeeks = (w: number) => run(() => save(() => supabase.from('template_phases').update({ weeks: w }).eq('id', phase!.id), reload));

  const addItem = () => run(async () => {
    if (!phase) return;
    if (!row.exercise.trim() || !row.order) throw new Error('Type an exercise and an order (e.g. A1).');
    const exerciseId = await ensureExercise(data, row.exercise);
    await save(() => supabase.from('template_items').insert({
      phase_id: phase.id, day: curDay, order_label: row.order.toUpperCase(), exercise_id: exerciseId,
      sets: row.sets ? Number(row.sets) : null, reps: row.reps || null, weekly_increase_kg: Number(row.inc) || 0, notes: row.notes || null,
    }), reload);
    setRow({ ...row, order: '', notes: '' });
    setExtraDay(0);
  });

  const delItem = (id: string) => run(() => save(() => supabase.from('template_items').delete().eq('id', id), reload));

  // ---------- assign ----------
  const phaseStarts = phases.reduce<string[]>((acc, p, i) => {
    acc.push(i === 0 ? start : addDays(acc[i - 1], phases[i - 1].weeks * 7));
    return acc;
  }, []);
  const totalWeeks = phases.reduce((a, p) => a + p.weeks, 0);
  const wKey = (phaseId: string, itemId: string) => `${client?.id}|${phaseId}|${itemId}`;
  function startWeight(k: number, item: TemplateItem): number | null {
    const v = weights[wKey(phases[k].id, item.id)];
    if (v !== undefined && v !== '' && !isNaN(Number(v))) return Number(v);
    return suggested(k, item);
  }
  function suggested(k: number, item: TemplateItem): number | null {
    for (let j = k - 1; j >= 0; j--) {
      const prev = itemsOf(phases[j].id).find((i) => i.exercise_id === item.exercise_id);
      if (prev) {
        const s = startWeight(j, prev);
        return s == null ? null : roundTo(s + prev.weekly_increase_kg * phases[j].weeks);
      }
    }
    return null;
  }

  const assign = () => run(async () => {
    if (!client || !tpl || !phases.length) return;
    for (let k = 0; k < phases.length; k++) {
      const p = phases[k];
      const { data: cp, error: e1 } = await supabase.from('client_phases').insert({
        client_id: client.id, template_id: tpl.id, position: k + 1, phase_name: p.phase_name, start_date: phaseStarts[k], weeks: p.weeks,
      }).select().single();
      if (e1) throw new Error(e1.message);
      const rows = itemsOf(p.id).map((i) => ({
        client_phase_id: cp.id, day: i.day, order_label: i.order_label, exercise_id: i.exercise_id, sets: i.sets, reps: i.reps,
        start_kg: i.weekly_increase_kg > 0 ? startWeight(k, i) : null, weekly_increase_kg: i.weekly_increase_kg, notes: i.notes,
      }));
      if (rows.length) {
        const { error: e2 } = await supabase.from('client_plan_items').insert(rows);
        if (e2) throw new Error(e2.message);
      }
    }
    await save(() => supabase.from('clients').update({ step_programme: true }).eq('id', client.id), reload);
    setAssigned(`${tpl.name} assigned to ${client.name}: ${phases.map((p, k) => `${p.phase_name} ${fmtDate(phaseStarts[k])}`).join(', ')}.`);
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Programme Builder</h1>
          <p className="page-sub">Build a template once, then assign it to any client with their own starting weights.</p>
        </div>
        <button type="button" className="btn primary" disabled={busy} onClick={newTemplate}><Icon name="plus" stroke={2.4} />New template</button>
      </div>
      <ErrorNote error={error} />

      <Card title="Programme templates" icon="programme">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
          {data.templates.map((t) => {
            const ps = data.templatePhases.filter((p) => p.template_id === t.id).sort((a, b) => a.position - b.position);
            const total = ps.reduce((a, p) => a + p.weeks, 0);
            return (
              <button type="button" key={t.id} className={'tpl-card' + (t.id === tpl?.id ? ' on' : '')}
                onClick={() => { setTplId(t.id); setPhaseIdx(0); setAssigned(null); }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--ink)' }}>{t.name}</span>
                  <strong style={{ color: 'var(--navy)' }}>{total} weeks</strong>
                </span>
                <span className="phase-bar">{ps.map((p) => <span key={p.id} className={p.phase_name} style={{ flex: `${p.weeks} 1 0` }}>{p.phase_name}</span>)}</span>
                <span className="muted small">{ps.map((p) => `${p.phase_name} ${p.weeks} wk`).join(' → ') || 'No phases yet'}</span>
              </button>
            );
          })}
        </div>
      </Card>

      {tpl && (
        <div className="cols">
          <Card className="col-wide">
            <div><span className="muted small">Editing template</span><div className="list-name" style={{ fontSize: 24 }}>{tpl.name}</div></div>
            <h4 className="card-title" style={{ fontSize: 13 }}>Phases, in order</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {phases.map((p, k) => (
                <button type="button" key={p.id} className={'chip' + (k === pi ? ' on' : '')} onClick={() => { setPhaseIdx(k); setExtraDay(0); }}>
                  <span className="muted small" style={{ fontWeight: 700 }}>PHASE {k + 1}</span>
                  <span style={{ fontSize: 16, fontWeight: 900, color: 'var(--ink)' }}>{p.phase_name}</span>
                  <span className="muted small">{p.weeks} weeks · {itemsOf(p.id).length} exercises</span>
                </button>
              ))}
              <button type="button" className="chip" style={{ borderStyle: 'dashed', borderColor: 'var(--blue)', color: 'var(--blue)', fontWeight: 700, justifyContent: 'center' }} onClick={addPhase}>+ Add phase</button>
            </div>

            {phase && (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, background: 'var(--soft)', borderRadius: 6, padding: '10px 12px' }}>
                  <strong style={{ color: 'var(--navy)' }}>Phase {pi + 1}: {phase.phase_name}</strong>
                  <div className="row-gap">
                    <span className="muted small">Length</span>
                    <div className="seg">{[4, 6, 8].map((w) => <button type="button" key={w} className={w === phase.weeks ? 'on' : ''} onClick={() => setWeeks(w)}>{w} weeks</button>)}</div>
                    <button type="button" className="btn danger small" onClick={removePhase}><Icon name="trash" size={16} />Remove</button>
                  </div>
                </div>

                <div className="tabs">
                  {days.map((d) => <button type="button" key={d} className={d === curDay ? 'on' : ''} onClick={() => setDay(d)}>Day {d}</button>)}
                  {days.length < 7 && <button type="button" style={{ color: 'var(--blue)' }} onClick={() => { const n = Math.max(...days) + 1; setExtraDay(n); setDay(n); }}>+ Add day</button>}
                </div>

                <div className="table-wrap">
                  <table className="t" style={{ minWidth: 640 }}>
                    <thead><tr><th className="c">Order</th><th>Exercise</th><th className="c">Sets</th><th className="c">Reps</th><th className="c">Add each week</th><th>Notes</th><th><span className="sr-only">Remove</span></th></tr></thead>
                    <tbody>
                      {items.filter((i) => i.day === curDay).map((i) => (
                        <tr key={i.id} className={'plan-row' + (i.order_label.charCodeAt(0) % 2 === 1 ? ' shade' : '')}>
                          <td className="c"><OrderLabel label={i.order_label} superset={isSuperset(ssKeys, i)} /></td>
                          <td style={{ fontWeight: 700 }}>{exName(data, i.exercise_id)}</td>
                          <td className="c">{i.sets ?? '–'}</td>
                          <td className="c">{i.reps ?? '–'}</td>
                          <td className="c" style={{ color: 'var(--green)', fontWeight: 700 }}>{i.weekly_increase_kg ? `+${kg(i.weekly_increase_kg)} kg` : '–'}</td>
                          <td className="muted">{i.notes}</td>
                          <td><button type="button" className="btn danger small" aria-label={`Remove ${exName(data, i.exercise_id)}`} onClick={() => delItem(i.id)}><Icon name="trash" size={16} /></button></td>
                        </tr>
                      ))}
                      <tr>
                        <td><input className="inp" style={{ width: 60 }} placeholder="A1" aria-label="Order" value={row.order} onChange={(e) => setRow({ ...row, order: e.target.value })} /></td>
                        <td><ExerciseInput id="tpl-ex" className="inp" style={{ minWidth: 190 }} value={row.exercise}
                          names={data.exercises.map((e) => e.name)} onChange={(v) => setRow({ ...row, exercise: v })} /></td>
                        <td><input className="inp" style={{ width: 56 }} aria-label="Sets" value={row.sets} onChange={(e) => setRow({ ...row, sets: e.target.value })} /></td>
                        <td><input className="inp" style={{ width: 64 }} aria-label="Reps" value={row.reps} onChange={(e) => setRow({ ...row, reps: e.target.value })} /></td>
                        <td><input className="inp" style={{ width: 70 }} aria-label="Add each week (kg)" value={row.inc} onChange={(e) => setRow({ ...row, inc: e.target.value })} /></td>
                        <td><input className="inp" aria-label="Notes" placeholder="Notes" value={row.notes} onChange={(e) => setRow({ ...row, notes: e.target.value })} /></td>
                        <td><button type="button" className="btn blue small" disabled={busy} onClick={addItem}>Add</button></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <span className="muted small">A1 on its own = single exercise. A1 + A2 = superset, done back to back (shown with the merge arrow).</span>
              </>
            )}
          </Card>

          <Card className="col-side" title="Assign to a client" icon="onboard">
            <div className="form-grid">
              <label className="field">Client
                <select value={client?.id ?? ''} onChange={(e) => { setClientId(e.target.value); setAssigned(null); }}>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></label>
              <label className="field">Start date<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            </div>

            <h4 className="card-title" style={{ fontSize: 13 }}>Timeline · {totalWeeks} weeks</h4>
            {phases.map((p, k) => (
              <button type="button" key={p.id} className={'chip' + (k === pi ? ' on' : '')} style={{ minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }} onClick={() => setPhaseIdx(k)}>
                <span className="step-dot">{k + 1}</span>
                <span style={{ flex: 1 }}><strong style={{ color: 'var(--navy)' }}>{p.phase_name} · {p.weeks} weeks</strong><br />
                  <span className="muted small">{fmtDate(phaseStarts[k])} – {fmtDate(addDays(phaseStarts[k], p.weeks * 7 - 1))}</span></span>
              </button>
            ))}

            {phase && (
              <>
                <h4 className="card-title" style={{ fontSize: 13 }}>Starting weights – Phase {pi + 1}: {phase.phase_name}</h4>
                {pi > 0 && <div className="banner info">Suggestions follow on from the phase before. Leave blank to fill in later.</div>}
                {items.map((i) => {
                  const loaded = i.weekly_increase_kg > 0;
                  const sug = suggested(pi, i);
                  const key = wKey(phase.id, i.id);
                  const s = startWeight(pi, i);
                  return (
                    <div key={i.id} className="sess">
                      <span style={{ flex: 1, minWidth: 0 }}><strong>Day {i.day} · {i.order_label} {exName(data, i.exercise_id)}</strong><br />
                        <span className="muted small">{!loaded ? `${i.sets ?? ''} × ${i.reps ?? ''} every week`
                          : s != null ? `Week 1 → ${phase.weeks}: ${kg(s)} → ${kg(s + i.weekly_increase_kg * (phase.weeks - 1))} kg`
                          : `${i.sets} × ${i.reps}, +${kg(i.weekly_increase_kg)} kg a week`}</span></span>
                      {loaded
                        ? <label className="row-gap small muted"><span className="sr-only">{exName(data, i.exercise_id)} starting weight</span>
                            <input className="inp num" type="number" step="0.5" min="0" placeholder={sug != null ? kg(sug) : '–'} value={weights[key] ?? ''}
                              onChange={(e) => setWeights({ ...weights, [key]: e.target.value })} />kg</label>
                        : <span className="muted small">No load</span>}
                    </div>
                  );
                })}
              </>
            )}

            {assigned
              ? <div className="banner good" style={{ flexDirection: 'column' }}><strong>✓ {assigned}</strong>
                  {client && <Link to={`/clients/${client.id}`}>Open {client.name}'s dashboard →</Link>}</div>
              : <button type="button" className="btn primary big" disabled={busy || !client || !phases.length} onClick={assign}>
                  Assign {tpl.name} to {client?.name}</button>}
          </Card>
        </div>
      )}
    </>
  );
}
