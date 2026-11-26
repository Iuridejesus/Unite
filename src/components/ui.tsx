import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { initials } from '../lib/calc';

export function Card({ title, icon, action, children, className, id }: {
  title?: ReactNode; icon?: string; action?: ReactNode; children: ReactNode; className?: string; id?: string;
}) {
  return (
    <section className={'card ' + (className ?? '')} id={id}>
      {(title || action) && (
        <div className="card-head">
          {title && <h3 className="card-title">{icon && <Icon name={icon} size={20} />}{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, icon, tone = 'blue' }: {
  label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: string; tone?: 'blue' | 'red' | 'amber' | 'green';
}) {
  return (
    <section className="card kpi">
      <div className="kpi-top">
        <h3 className="kpi-label">{label}</h3>
        {icon && <span className={'kpi-icon ' + tone}><Icon name={icon} size={20} /></span>}
      </div>
      <span className={'kpi-value ' + tone}>{value}</span>
      {sub && <span className="muted small">{sub}</span>}
    </section>
  );
}

export function Avatar({ name, size = 38, strong = true }: { name: string; size?: number; strong?: boolean }) {
  return (
    <span className={'avatar' + (strong ? ' strong' : '')} style={{ width: size, height: size, fontSize: Math.round(size * 0.37) }}>
      {initials(name)}
    </span>
  );
}

export function Badge({ tone, children, icon }: { tone: 'green' | 'blue' | 'grey' | 'amber' | 'red' | 'navy'; children: ReactNode; icon?: string }) {
  return <span className={'badge ' + tone}>{icon && <Icon name={icon} size={12} stroke={3} />}{children}</span>;
}

export function Bar({ pct, tone = 'blue', height = 8 }: { pct: number; tone?: 'blue' | 'red' | 'green'; height?: number }) {
  return (
    <div className="bar" style={{ height }}>
      <div className={'bar-fill ' + tone} style={{ width: Math.max(0, Math.min(100, pct)) + '%' }} />
    </div>
  );
}

export function Sparkline({ values, width = 110, height = 36 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="muted small">Not enough data</span>;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i * width / (values.length - 1)).toFixed(1)},${(height - 3 - (v - lo) / span * (height - 6)).toFixed(1)}`).join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function statusTone(status: string): 'green' | 'grey' | 'amber' | 'blue' {
  return status === 'Active' ? 'green' : status === 'Paused' ? 'amber' : status === 'Onboarding' ? 'blue' : 'grey';
}

/** Type any exercise; existing ones are suggested as you type. New names are added when you save. */
export function ExerciseInput({ value, onChange, names, id, placeholder = 'Type or pick an exercise', className = '', style }: {
  value: string; onChange: (v: string) => void; names: string[]; id: string; placeholder?: string; className?: string; style?: React.CSSProperties;
}) {
  const isNew = value.trim() !== '' && !names.some((n) => n.toLowerCase() === value.trim().toLowerCase());
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, ...style }}>
      <input className={className} list={id + '-list'} value={value} placeholder={placeholder} autoComplete="off"
        onChange={(e) => onChange(e.target.value)} aria-label="Exercise" />
      <datalist id={id + '-list'}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      {isNew && <span className="small" style={{ color: 'var(--green)', fontWeight: 500 }}>New – will be added to your exercise list</span>}
    </span>
  );
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="banner bad" role="alert"><Icon name="alert" />{error}</div>;
}
