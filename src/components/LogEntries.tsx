import { useState } from 'react';
import { ensureExercise, save, useData } from '../lib/data';
import { supabase } from '../lib/supabase';
import { exName, fmtDate, kg } from '../lib/calc';
import type { SessionLog } from '../lib/types';
import { Card, ExerciseInput } from './ui';
import { Icon } from './Icon';
import { numOrNull } from './EditRow';

/** Every logged entry for one exercise (or all), each editable and deletable. */
export function LogEntries({ clientName, entries, exerciseId, onClose }: {
  clientName: string; entries: SessionLog[]; exerciseId: string | null; onClose: () => void;
}) {
  const { data, reload } = useData();
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ date: '', exercise: '', sets: '', reps: '', weight: '', rpe: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const rows = entries.filter((e) => !exerciseId || e.exercise_id === exerciseId)
    .sort((a, b) => b.performed_on.localeCompare(a.performed_on) || (b.weight_kg ?? 0) - (a.weight_kg ?? 0));

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const startEdit = (e: SessionLog) => {
    setForm({ date: e.performed_on, exercise: exName(data, e.exercise_id), sets: e.sets?.toString() ?? '', reps: e.reps?.toString() ?? '',
      weight: e.weight_kg?.toString() ?? '', rpe: e.rpe?.toString() ?? '', notes: e.notes ?? '' });
    setEditId(e.id);
  };
  const saveEdit = (id: string) => run(async () => {
    if (!form.date) throw new Error('Choose a date.');
    const exercise_id = await ensureExercise(data, form.exercise);
    await save(() => supabase.from('session_log').update({
      performed_on: form.date, exercise_id, sets: numOrNull(form.sets), reps: numOrNull(form.reps),
      weight_kg: numOrNull(form.weight), rpe: numOrNull(form.rpe), notes: form.notes.trim() || null,
    }).eq('id', id), reload);
    setEditId(null);
  });
  const remove = (e: SessionLog) => run(async () => {
    if (!window.confirm(`Delete ${exName(data, e.exercise_id)} on ${fmtDate(e.performed_on)}${e.weight_kg != null ? ` (${kg(e.weight_kg)} kg)` : ''}?`)) return;
    await save(() => supabase.from('session_log').delete().eq('id', e.id), reload);
  });

  const title = exerciseId ? `${exName(data, exerciseId)} – logged entries` : 'All logged entries';
  return (
    <Card title={title} icon="list" action={<button type="button" className="btn ghost small" onClick={onClose}>Close</button>}>
      <p className="muted small" style={{ margin: 0 }}>
        Fix or delete anything entered by mistake for {clientName}. Main lifts, the chart and personal bests update straight away.
      </p>
      {error && <div className="banner bad" role="alert"><Icon name="alert" />{error}</div>}
      {rows.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing logged yet.</p> : (
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 760, fontSize: 13 }}>
            <thead><tr><th>Date</th>{!exerciseId && <th>Exercise</th>}<th className="c">Sets</th><th className="c">Reps</th><th className="c">Weight (kg)</th>
              <th className="c">RPE</th><th className="c">e1RM</th><th>Notes</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((e) => editId === e.id ? (
                <tr key={e.id} className="edit-row">
                  <td><input className="inp" type="date" aria-label="Date" value={form.date} onChange={(x) => setForm({ ...form, date: x.target.value })} /></td>
                  {!exerciseId && <td><ExerciseInput id={'le-' + e.id} className="inp" value={form.exercise} names={data.exercises.map((x) => x.name)}
                    onChange={(v) => setForm({ ...form, exercise: v })} /></td>}
                  <td><input className="inp" style={{ width: 56 }} aria-label="Sets" value={form.sets} onChange={(x) => setForm({ ...form, sets: x.target.value })} /></td>
                  <td><input className="inp" style={{ width: 56 }} aria-label="Reps" value={form.reps} onChange={(x) => setForm({ ...form, reps: x.target.value })} /></td>
                  <td><input className="inp" style={{ width: 76 }} aria-label="Weight (kg)" value={form.weight} onChange={(x) => setForm({ ...form, weight: x.target.value })} /></td>
                  <td><input className="inp" style={{ width: 56 }} aria-label="RPE" value={form.rpe} onChange={(x) => setForm({ ...form, rpe: x.target.value })} /></td>
                  <td className="c muted">auto</td>
                  <td><input className="inp" aria-label="Notes" value={form.notes} onChange={(x) => setForm({ ...form, notes: x.target.value })} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn blue small" disabled={busy} onClick={() => saveEdit(e.id)}>Save</button>
                    <button type="button" className="btn ghost small" onClick={() => setEditId(null)}>Cancel</button>
                  </td>
                </tr>
              ) : (
                <tr key={e.id}>
                  <td>{fmtDate(e.performed_on)}</td>
                  {!exerciseId && <td style={{ fontWeight: 700 }}>{exName(data, e.exercise_id)}</td>}
                  <td className="c">{e.sets ?? '–'}</td><td className="c">{e.reps ?? '–'}</td>
                  <td className="c" style={{ fontWeight: 700 }}>{e.weight_kg != null ? kg(e.weight_kg) : '–'}</td>
                  <td className="c">{e.rpe != null ? kg(e.rpe) : '–'}</td>
                  <td className="c muted">{e.e1rm != null ? kg(e.e1rm) : '–'}</td>
                  <td className="muted">{e.notes}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn ghost small" onClick={() => startEdit(e)}>Edit</button>
                    <button type="button" className="btn danger small" aria-label="Delete entry" disabled={busy} onClick={() => remove(e)}><Icon name="trash" size={16} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Rename, re-categorise, mark as a main lift, or delete exercises (delete only when unused). */
export function ManageExercises({ onClose }: { onClose: () => void }) {
  const { data, reload } = useData();
  const [edits, setEdits] = useState<Record<string, { name: string; main: boolean }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const used = (id: string) =>
    data.sessionLog.filter((s) => s.exercise_id === id).length + data.templateItems.filter((t) => t.exercise_id === id).length
    + data.planItems.filter((p) => p.exercise_id === id).length + data.goals.filter((g) => g.exercise_id === id).length;

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const saveRow = (id: string) => run(async () => {
    const v = edits[id];
    const name = v.name.trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('An exercise needs a name.');
    if (data.exercises.some((e) => e.id !== id && e.name.toLowerCase() === name.toLowerCase()))
      throw new Error(`"${name}" already exists. Use that one instead, then delete this one once it is no longer used.`);
    await save(() => supabase.from('exercises').update({ name, is_main_lift: v.main }).eq('id', id), reload);
    setEdits((x) => { const n = { ...x }; delete n[id]; return n; });
  });
  const remove = (id: string, name: string) => run(async () => {
    if (!window.confirm(`Delete the exercise "${name}"?`)) return;
    await save(() => supabase.from('exercises').delete().eq('id', id), reload);
  });

  return (
    <Card title="Exercises" icon="dumbbell" action={<button type="button" className="btn ghost small" onClick={onClose}>Close</button>}>
      <p className="muted small" style={{ margin: 0 }}>
        Rename an exercise to fix a typo (it updates everywhere it's used). Tick "Main lift" to show it on the chart and in Main lifts.
        An exercise can only be deleted once nothing uses it.
      </p>
      {error && <div className="banner bad" role="alert"><Icon name="alert" />{error}</div>}
      <div className="table-wrap">
        <table className="t" style={{ minWidth: 560, fontSize: 13 }}>
          <thead><tr><th>Exercise</th><th className="c">Main lift</th><th className="c">Used</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {[...data.exercises].sort((a, b) => a.name.localeCompare(b.name)).map((e) => {
              const v = edits[e.id] ?? { name: e.name, main: e.is_main_lift };
              const dirty = v.name !== e.name || v.main !== e.is_main_lift;
              const n = used(e.id);
              return (
                <tr key={e.id}>
                  <td><input className="inp" style={{ width: '100%', minWidth: 180 }} aria-label={`Name of ${e.name}`} value={v.name}
                    onChange={(x) => setEdits({ ...edits, [e.id]: { ...v, name: x.target.value } })} /></td>
                  <td className="c"><input type="checkbox" aria-label={`${e.name} is a main lift`} checked={v.main} style={{ width: 18, height: 18 }}
                    onChange={(x) => setEdits({ ...edits, [e.id]: { ...v, main: x.target.checked } })} /></td>
                  <td className="c muted">{n === 0 ? 'Not used' : `${n}×`}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {dirty && <button type="button" className="btn blue small" disabled={busy} onClick={() => saveRow(e.id)}>Save</button>}
                    <button type="button" className="btn danger small" disabled={busy || n > 0} title={n > 0 ? 'Still used – remove it from logs, plans and goals first' : 'Delete'}
                      aria-label={`Delete ${e.name}`} onClick={() => remove(e.id, e.name)}><Icon name="trash" size={16} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
