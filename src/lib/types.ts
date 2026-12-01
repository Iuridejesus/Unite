export type ClientStatus = 'Onboarding' | 'Active' | 'Paused' | 'Finished';

export interface Client {
  id: string;
  name: string;
  status: ClientStatus;
  start_date: string | null;
  main_goal: string | null;
  health_notes: string | null;
  notes: string | null;
  has_email: boolean;
  has_phone: boolean;
  setmore_flag: string | null;
  source: 'setmore' | 'manual';
  email: string | null;
  phone: string | null;
  step_contact: boolean;
  step_parq: boolean;
  step_goal: boolean;
  step_package: boolean;
  step_programme: boolean;
  created_at: string;
}

export interface Package {
  id: string;
  client_id: string;
  sessions: number;
  start_date: string;
  notes: string | null;
  created_at: string;
}

export interface Booking {
  setmore_id: string;
  title: string;
  service: string | null;
  starts_at: string;
  ends_at: string;
  removed_at: string | null;
}

export interface BookingClient {
  setmore_id: string;
  client_id: string;
}

export interface Exercise {
  id: string;
  name: string;
  category: string | null;
  is_main_lift: boolean;
}

export interface Goal {
  id: string;
  client_id: string;
  title: string;
  exercise_id: string | null;
  target_kg: number | null;
  target_date: string | null;
  status: 'In progress' | 'Achieved' | 'Missed';
}

export interface Template {
  id: string;
  name: string;
  notes: string | null;
}

export interface TemplatePhase {
  id: string;
  template_id: string;
  position: number;
  phase_name: string;
  weeks: number;
}

export interface TemplateItem {
  id: string;
  phase_id: string;
  day: number;
  order_label: string;
  exercise_id: string;
  sets: number | null;
  reps: string | null;
  weekly_increase_kg: number;
  notes: string | null;
}

export interface ClientPhase {
  id: string;
  client_id: string;
  template_id: string | null;
  position: number;
  phase_name: string;
  start_date: string;
  weeks: number;
  focus: string | null;
}

export interface ClientPlanItem {
  id: string;
  client_phase_id: string;
  day: number;
  order_label: string;
  exercise_id: string;
  sets: number | null;
  reps: string | null;
  start_kg: number | null;
  weekly_increase_kg: number;
  notes: string | null;
}

export interface SessionLog {
  id: string;
  client_id: string;
  setmore_id: string | null;
  performed_on: string;
  phase_name: string | null;
  exercise_id: string;
  sets: number | null;
  reps: number | null;
  weight_kg: number | null;
  rpe: number | null;
  notes: string | null;
  e1rm: number | null;
}

export interface Test {
  id: string;
  client_id: string;
  tested_on: string;
  formula: 'avg' | 'epley' | 'brzycki' | 'lander';
  rsi_jump_cm: number | null;
  rsi_contact_ms: number | null;
  dsi_cmj_n: number | null;
  dsi_imtp_n: number | null;
  power_load_kg: number | null;
  power_velocity: number | null;
  notes: string | null;
  created_at: string;
}

export interface TestLift {
  id: string;
  test_id: string;
  exercise_id: string;
  weight_kg: number | null;
  reps: number | null;
  est_1rm: number | null;
}

export interface SyncRun {
  id: number;
  started_at: string;
  finished_at: string | null;
  ok: boolean | null;
  added: number;
  updated: number;
  removed: number;
  message: string | null;
}

export interface AppData {
  clients: Client[];
  packages: Package[];
  bookings: Booking[];
  bookingClients: BookingClient[];
  exercises: Exercise[];
  goals: Goal[];
  templates: Template[];
  templatePhases: TemplatePhase[];
  templateItems: TemplateItem[];
  clientPhases: ClientPhase[];
  planItems: ClientPlanItem[];
  sessionLog: SessionLog[];
  tests: Test[];
  testLifts: TestLift[];
  lastSync: SyncRun | null;
}

export const PHASES = ['Foundation', 'Hypertrophy', 'Strength', 'Power', 'Peak', 'Deload'];
