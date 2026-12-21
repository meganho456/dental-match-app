// Pure match state machine — single source of truth for status transitions.
// Routes validate through here; unit tests exercise the full matrix.

export type MatchStatus =
  | 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'CANCELLED'
  | 'CLOCKED_IN' | 'COMPLETED' | 'NO_SHOW' | 'DISPUTED' | 'PLACED';

export type JobType = 'TEMP' | 'PERMANENT';
export type Actor = 'clinic' | 'assistant' | 'admin';

export const MATCH_STATUSES: MatchStatus[] = [
  'PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'CANCELLED',
  'CLOCKED_IN', 'COMPLETED', 'NO_SHOW', 'DISPUTED', 'PLACED',
];

interface Rule {
  actors: Actor[];
  from: MatchStatus[];
  jobTypes: JobType[];
}

const BOTH: JobType[] = ['TEMP', 'PERMANENT'];
const TEMP: JobType[] = ['TEMP'];
const PERM: JobType[] = ['PERMANENT'];

export const TRANSITIONS: Partial<Record<MatchStatus, Rule>> = {
  ACCEPTED:   { actors: ['clinic'],              from: ['PENDING'],                    jobTypes: BOTH },
  DECLINED:   { actors: ['clinic'],              from: ['PENDING', 'ACCEPTED'],        jobTypes: BOTH },
  WITHDRAWN:  { actors: ['assistant'],           from: ['PENDING', 'ACCEPTED'],        jobTypes: BOTH },
  CANCELLED:  { actors: ['clinic', 'assistant'], from: ['PENDING', 'ACCEPTED'],        jobTypes: BOTH },
  CLOCKED_IN: { actors: ['assistant'],           from: ['ACCEPTED'],                   jobTypes: TEMP },
  COMPLETED:  { actors: ['assistant', 'clinic', 'admin'], from: ['CLOCKED_IN', 'DISPUTED'], jobTypes: TEMP },
  NO_SHOW:    { actors: ['clinic'],              from: ['ACCEPTED'],                   jobTypes: TEMP },
  DISPUTED:   { actors: ['clinic', 'assistant'], from: ['CLOCKED_IN', 'COMPLETED'],    jobTypes: TEMP },
  PLACED:     { actors: ['clinic'],              from: ['ACCEPTED'],                   jobTypes: PERM },
};

export type TransitionError =
  | { ok: false; code: 'INVALID_STATUS' | 'WRONG_ACTOR' | 'INVALID_TRANSITION' | 'WRONG_JOB_TYPE'; message: string };
export type TransitionResult = { ok: true } | TransitionError;

export function checkTransition(
  from: MatchStatus,
  to: string,
  actor: Actor,
  jobType: JobType,
): TransitionResult {
  const rule = TRANSITIONS[to as MatchStatus];
  if (!rule) {
    return { ok: false, code: 'INVALID_STATUS', message: `Invalid target status: ${to}` };
  }
  if (!rule.jobTypes.includes(jobType)) {
    return { ok: false, code: 'WRONG_JOB_TYPE', message: `${to} is not valid for ${jobType} jobs` };
  }
  if (!rule.actors.includes(actor)) {
    return { ok: false, code: 'WRONG_ACTOR', message: `Only ${rule.actors.join('/')} can perform this action` };
  }
  if (!rule.from.includes(from)) {
    return { ok: false, code: 'INVALID_TRANSITION', message: `Cannot transition from ${from} to ${to}` };
  }
  return { ok: true };
}

/** Statuses that occupy one of a posting's slots. */
export const SLOT_HOLDING: MatchStatus[] = ['ACCEPTED', 'CLOCKED_IN', 'COMPLETED', 'PLACED'];

export const TERMINAL: MatchStatus[] = ['DECLINED', 'WITHDRAWN', 'CANCELLED', 'NO_SHOW', 'PLACED'];
