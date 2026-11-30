// Strength & power formulas used by the Testing screen.
export type Formula = 'avg' | 'epley' | 'brzycki' | 'lander';

export const epley = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30));
export const brzycki = (w: number, r: number) => (r >= 37 ? NaN : w * 36 / (37 - r));
export const lander = (w: number, r: number) => 100 * w / (101.3 - 2.67123 * r);

/** Estimated 1RM. With "avg", a 10-rep set uses the 10RM ÷ 0.75 quick estimate. */
export function estimate1RM(w: number, r: number, f: Formula): number {
  if (!w || !r) return NaN;
  if (r === 1) return w;
  if (f === 'epley') return epley(w, r);
  if (f === 'brzycki') return brzycki(w, r);
  if (f === 'lander') return lander(w, r);
  if (r === 10) return w / 0.75;
  return (epley(w, r) + brzycki(w, r) + lander(w, r)) / 3;
}

export const FORMULAS: { key: Formula; label: string; name: string; best: string }[] = [
  { key: 'avg', label: 'Average', name: 'all three', best: 'Recommended – smooths out the differences' },
  { key: 'epley', label: 'Standard', name: 'Epley', best: 'Good all-rounder for 2–10 reps' },
  { key: 'brzycki', label: 'Cautious', name: 'Brzycki', best: 'Gives the lowest number; most accurate around 3–6 reps' },
  { key: 'lander', label: 'Middle', name: 'Lander', best: 'Sits between the other two' },
];

export const rsi = (jumpCm: number, contactMs: number) => (jumpCm / 100) / (contactMs / 1000);
export const dsi = (cmjN: number, imtpN: number) => cmjN / imtpN;
export const powerWatts = (kg: number, ms: number) => kg * 9.81 * ms;

export const round1 = (n: number) => (isFinite(n) ? (Math.round(n * 10) / 10).toFixed(1) : '–');
export const round25 = (n: number) => Math.round(n / 2.5) * 2.5;

type Tone = 'green' | 'amber' | 'red' | 'blue';
export function rateRSI(v: number): [string, Tone] {
  if (!isFinite(v)) return ['Not tested', 'blue'];
  return v >= 2.5 ? ['Excellent', 'green'] : v >= 2 ? ['Good', 'green'] : v >= 1.5 ? ['Moderate', 'amber'] : ['Low', 'red'];
}
export function rateDSI(v: number): [string, Tone] {
  if (!isFinite(v)) return ['Not tested', 'blue'];
  return v < 0.6 ? ['Low – needs explosive work', 'red'] : v <= 0.8 ? ['Balanced', 'green'] : ['High – needs more max strength', 'amber'];
}
export function rateEPR(v: number): [string, Tone] {
  if (!isFinite(v)) return ['Not tested', 'blue'];
  return v > 1.6 ? ['Strength ahead of power', 'amber'] : v >= 1.5 ? ['On target (1.5–1.6)', 'green'] : ['Power ahead of strength', 'amber'];
}

export function trainingFocus(d: number, e: number): { title: string; why: string; points: string[]; tone: Tone } {
  const ds = isFinite(d) ? d.toFixed(2) : '–', es = isFinite(e) ? e.toFixed(2) : '–';
  if ((isFinite(d) && d < 0.6) || (isFinite(e) && e > 1.6)) return {
    tone: 'amber', title: 'Prioritise power & speed',
    why: `Strength is ahead of how quickly they can use it (DSI ${ds}, EPR ${es}). More strength alone won't carry over – make it faster.`,
    points: ['2–3 plyometric or ballistic exercises at the start of each session (jumps, med-ball throws, cleans)',
      'Main lifts at 30–60% 1RM moved as fast as possible, 3–5 reps', 'Keep one heavy exposure a week at 80–85% to maintain strength'],
  };
  if ((isFinite(d) && d > 0.8) || (isFinite(e) && e < 1.5)) return {
    tone: 'blue', title: 'Prioritise maximal strength',
    why: `They are explosive relative to how strong they are (DSI ${ds}, EPR ${es}). Raising the strength ceiling will lift power too.`,
    points: ['Main lifts at 80–90% 1RM, 3–5 reps, full rest', 'Keep 1–2 explosive drills as a primer', 'Retest after the block'],
  };
  if (!isFinite(d) && !isFinite(e)) return {
    tone: 'blue', title: 'Add DSI or EPR to get a recommendation',
    why: 'Test the power clean alongside the back squat (EPR), or jump and isometric pull forces (DSI).', points: [],
  };
  return {
    tone: 'green', title: 'Balanced – develop both', why: `Strength and power are in proportion (DSI ${ds}, EPR ${es}).`,
    points: ['Alternate heavy (80–85%) and speed (40–60%) days', 'Plyometrics twice a week', 'Retest in 8 weeks'],
  };
}

export const ZONES: [string, number, number, string][] = [
  ['Warm-up / technique', 0.5, 0.6, '8–12'],
  ['Hypertrophy / endurance', 0.6, 0.75, '8–15'],
  ['Strength', 0.75, 0.85, '4–6'],
  ['Maximal strength', 0.85, 0.95, '1–3'],
  ['Speed / power', 0.3, 0.6, '3–5, fast'],
];

export const HOW_TO: Record<string, { steps: string[]; kit?: string }> = {
  methods: {
    steps: [
      'All four methods use the same test: one hard set of 2–10 reps. You never need to lift a true maximum.',
      'Standard (Epley): a good all-rounder. Best when the set was 2–10 reps.',
      'Cautious (Brzycki): gives the lowest estimate. Best for sets of about 3–6 reps, or for newer lifters where you want to play safe.',
      'Middle (Lander): sits between the other two.',
      'Average (recommended): uses all three, so one formula being off doesn\'t skew the result. A set of exactly 10 reps uses the quick "10-rep max ÷ 0.75" estimate.',
      'Fewer reps = more accurate. Above 10 reps every method gets less reliable.',
      'Pick one method and stick with it for each client, so retests compare like for like.',
    ],
  },
  strength: {
    steps: ['Warm up 5–10 min, then 2–3 lighter sets of the lift, building up.',
      'Pick a weight they can lift for 3–10 good reps (5 is ideal).',
      'One all-out set: stop when form breaks or the bar slows right down. Record only clean reps.',
      'Rest 3–5 min between lifts. Test the hardest lifts first while fresh.',
      'Retest with the same lift, rep target and method each time so results compare.'],
    kit: 'Barbell, plates, rack with safety bars; a spotter for bench and squat.',
  },
  rsi: {
    steps: ['Box about 30 cm high (20–40 cm). Hands on hips.', 'Step off – don\'t jump off – and land on both feet.',
      'Spring straight back up as high and as fast as possible ("the floor is hot").',
      '3 attempts, 60 s rest. Record the best jump height (cm) and its contact time (ms).'],
    kit: 'Jump mat, force plate or a validated jump app.',
  },
  dsi: {
    steps: ['Countermovement jump on force plates: hands on hips, dip and jump as high as possible. Record peak force (N).',
      'Isometric mid-thigh pull: bar fixed at mid-thigh, pull as hard as possible for 3–5 s. Record peak force (N).',
      '2–3 attempts of each with 1–2 min rest; use the best.', 'DSI = jump peak force ÷ pull peak force.'],
    kit: 'Force plates and an isometric rack. Without these, skip DSI and use EPR.',
  },
  epr: {
    steps: ['Test Back Squat and Power Clean in the strength test.',
      'Power clean = caught above parallel. For full (squat) cleans, add about 0.2 to the target.',
      'EPR = squat 1RM ÷ power clean 1RM. Target about 1.5–1.6.'],
  },
  power: {
    steps: ['Use a moderate load, e.g. 40–60% 1RM on a squat or jump squat.', 'Do 3 reps, each as fast as possible on the way up.',
      'Record the load and the best mean bar speed (m/s).', 'Power (W) = load × 9.81 × speed.'],
    kit: 'Bar-speed device (linear position transducer or validated velocity app).',
  },
};
