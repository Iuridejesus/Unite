import { useState } from 'react';
import { ExerciseInput } from './ui';
import { Icon } from './Icon';

export interface RowValues {
  order: string;
  exercise: string; // exercise name
  sets: string;
  reps: string;
  inc: string;
  startKg?: string; // only for a client's plan
  notes: string;
}

/** One table row of inputs, used to add or edit an exercise in a template or a client's plan. */
export function EditRow({ initial, names, withStartKg, onSave, onCancel, saveLabel = 'Save', busy, idPrefix, extraCellsBefore = 0 }: {
  initial: RowValues; names: string[]; withStartKg?: boolean; busy?: boolean; idPrefix: string;
  onSave: (v: RowValues) => Promise<void> | void; onCancel?: () => void; saveLabel?: string; extraCellsBefore?: number;
}) {
  const [v, setV] = useState<RowValues>(initial);
  return (
    <tr className="edit-row">
      {Array.from({ length: extraCellsBefore }, (_, i) => <td key={i} />)}
      <td><input className="inp" style={{ width: 60 }} placeholder="A1" aria-label="Order" value={v.order} onChange={(e) => setV({ ...v, order: e.target.value })} /></td>
      <td><ExerciseInput id={idPrefix + '-ex'} className="inp" style={{ minWidth: 180 }} value={v.exercise} names={names}
        onChange={(x) => setV({ ...v, exercise: x })} /></td>
      <td><input className="inp" style={{ width: 56 }} aria-label="Sets" value={v.sets} onChange={(e) => setV({ ...v, sets: e.target.value })} /></td>
      <td><input className="inp" style={{ width: 64 }} aria-label="Reps" value={v.reps} onChange={(e) => setV({ ...v, reps: e.target.value })} /></td>
      {withStartKg && <td><input className="inp" style={{ width: 72 }} aria-label="Week 1 weight (kg)" placeholder="kg" value={v.startKg ?? ''}
        onChange={(e) => setV({ ...v, startKg: e.target.value })} /></td>}
      <td><input className="inp" style={{ width: 70 }} aria-label="Add each week (kg)" value={v.inc} onChange={(e) => setV({ ...v, inc: e.target.value })} /></td>
      <td><input className="inp" aria-label="Notes" placeholder="Notes" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <button type="button" className="btn blue small" disabled={busy} onClick={() => onSave(v)}>{saveLabel}</button>
        {onCancel && <button type="button" className="btn ghost small" onClick={onCancel} aria-label="Cancel"><Icon name="back" size={16} />Cancel</button>}
      </td>
    </tr>
  );
}

export function numOrNull(s: string | undefined): number | null {
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s);
  return isNaN(n) ? null : n;
}
