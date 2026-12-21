import { Router, Response } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireActive, AuthRequest } from '../middleware/auth';
import { checkAssistantEligibility } from '../lib/eligibility';
import { randomBytes, createHash, timingSafeEqual } from 'crypto';
import { nextClockAction, checkClockWindow, CLOCK_TOKEN_TTL_MS } from '../lib/clockWindow';
import { notify } from '../lib/notify';
import { notificationForTransition } from '../lib/notificationTemplates';

const router = Router();

import { checkTransition, MATCH_STATUSES, SLOT_HOLDING } from '../lib/matchStateMachine';
import type { Actor, MatchStatus } from '../lib/matchStateMachine';

const VALID_STATUSES = MATCH_STATUSES;

// ── POST /api/matches — assistant places a bid ────────────────────────────────

router.post('/', requireAuth, requireRole('ASSISTANT', 'ADMIN'), requireActive, async (req: AuthRequest, res: Response) => {
  const assistantProfile = await prisma.assistantProfile.findUnique({
    where: { userId: req.userId },
  });
  if (!assistantProfile) {
    res.status(400).json({ error: 'Create an assistant profile before placing bids' });
    return;
  }
  if (req.userRole === 'ASSISTANT') {
    const me = await prisma.user.findUnique({ where: { id: req.userId }, select: { status: true } });
    const eligibility = checkAssistantEligibility({
      accountStatus: me!.status,
      credentialVerifiedAt: assistantProfile.credentialVerifiedAt,
      licenceExpiry: assistantProfile.licenceExpiry,
    });
    if (!eligibility.ok) {
      res.status(403).json({ error: eligibility.message, code: eligibility.code });
      return;
    }
  }

  const { jobId, bidRate } = req.body as { jobId?: string; bidRate?: number };
  if (!jobId) {
    res.status(400).json({ error: 'jobId is required' });
    return;
  }

  const job = await prisma.jobPosting.findUnique({ where: { id: jobId }, include: { clinic: { select: { userId: true, companyName: true } } } });
  if (!job) {
    res.status(404).json({ error: 'Job posting not found' });
    return;
  }
  if (job.status !== 'OPEN') {
    res.status(400).json({ error: 'Job posting is not open for bids' });
    return;
  }

  const existing = await prisma.match.findUnique({
    where: { jobId_assistantId: { jobId, assistantId: assistantProfile.id } },
  });
  if (existing) {
    res.status(409).json({ error: 'You have already placed a bid on this job' });
    return;
  }

  let bidRateVal: number | null = null;
  if (job.type === 'TEMP') {
    if (bidRate === undefined) {
      res.status(400).json({ error: 'bidRate is required for TEMP jobs' });
      return;
    }
    const n = Number(bidRate);
    if (!isFinite(n) || n <= 0) {
      res.status(400).json({ error: 'bidRate must be a positive number' });
      return;
    }
    bidRateVal = n;
  }

  const match = await prisma.match.create({
    data: {
      jobId,
      assistantId: assistantProfile.id,
      status: 'PENDING',
      bidRate: bidRateVal,
    },
    include: {
      job: { select: { id: true, type: true, status: true, shiftStart: true, shiftEnd: true } },
      assistant: { select: { id: true, tier: true } },
    },
  });
  void notify(job.clinic.userId, 'NEW_BID', { shiftStart: job.shiftStart, matchId: match.id }).catch(() => undefined);
  res.status(201).json(match);
});

// ── GET /api/matches — list matches ──────────────────────────────────────────
// Assistants see their own; Clinics see matches for their jobs; Admins see all.
// Optional query params: jobId, status, page, limit.

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const page  = Math.max(1, parseInt(q.page  ?? '1',  10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit ?? '20', 10) || 20));

  if (q.status && !VALID_STATUSES.includes(q.status as MatchStatus)) {
    res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    return;
  }

  // Build scope filter based on caller's role
  type WhereClause = Record<string, unknown>;
  let scopeWhere: WhereClause = {};

  if (req.userRole === 'ASSISTANT') {
    const profile = await prisma.assistantProfile.findUnique({ where: { userId: req.userId } });
    if (!profile) {
      res.json({ data: [], pagination: { page, limit, total: 0, totalPages: 0 } });
      return;
    }
    scopeWhere = { assistantId: profile.id };
  } else if (req.userRole === 'CLINIC') {
    const clinicProfile = await prisma.clinicProfile.findUnique({ where: { userId: req.userId } });
    if (!clinicProfile) {
      res.json({ data: [], pagination: { page, limit, total: 0, totalPages: 0 } });
      return;
    }
    scopeWhere = { job: { clinicId: clinicProfile.id } };
  }

  const where: WhereClause = {
    ...scopeWhere,
    ...(q.jobId  && { jobId:  q.jobId }),
    ...(q.status && { status: q.status }),
  };

  const [data, total] = await Promise.all([
    prisma.match.findMany({
      where,
      include: {
        job: {
          select: {
            id: true, type: true, shiftStart: true, shiftEnd: true,
            clinic: { select: { companyName: true } },
          },
        },
        assistant: { select: { id: true, tier: true, user: { select: { email: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      skip:  (page - 1) * limit,
      take:  limit,
    }),
    prisma.match.count({ where }),
  ]);

  // Contact details stay hidden until a match is accepted.
  const visible = data.map((m: any) => SLOT_HOLDING.includes(m.status)
    ? m
    : { ...m, assistant: { ...m.assistant, user: { email: null } } });
  res.json({ data: visible, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

// ── GET /api/matches/:matchId — single match detail ──────────────────────────

router.get('/:matchId', requireAuth, async (req: AuthRequest, res: Response) => {
  const { matchId } = req.params as Record<string, string>;

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      job: {
        include: {
          location: true,
          clinic: { select: { id: true, companyName: true, userId: true } },
        },
      },
      assistant: {
        include: { user: { select: { id: true, email: true } } },
      },
      reviews: true,
    },
  });
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const isClinic    = req.userRole === 'ADMIN' || match.job.clinic.userId === req.userId;
  const isAssistant = match.assistant.user.id === req.userId;
  if (!isClinic && !isAssistant) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  if (!SLOT_HOLDING.includes(match.status as MatchStatus)) {
    (match.assistant.user as any).email = null;
  }
  res.json(match);
});

// ── PATCH /api/matches/:matchId/status — advance the match state machine ──────
// Transition rules live in lib/matchStateMachine.ts (unit-tested).
// Accept is transactional: slot limit enforced, posting flips to FILLED,
// losers get 409. Every transition writes a MatchEvent audit row in the
// same transaction. Send an Idempotency-Key header to make retries safe.

router.patch('/:matchId/status', requireAuth, async (req: AuthRequest, res: Response) => {
  const { matchId } = req.params as Record<string, string>;
  const { status: to, reason } = req.body as { status?: string; reason?: string };
  const idempotencyKey = (req.header('Idempotency-Key') || undefined) as string | undefined;

  if (!to) {
    res.status(400).json({ error: 'status is required', code: 'INVALID_STATUS' });
    return;
  }

  // Idempotent retry: return the match as the original transition left it.
  if (idempotencyKey) {
    const prior = await prisma.matchEvent.findUnique({ where: { idempotencyKey } });
    if (prior) {
      if (prior.matchId !== matchId || prior.toStatus !== to) {
        res.status(409).json({ error: 'Idempotency-Key already used for a different transition', code: 'IDEMPOTENCY_CONFLICT' });
        return;
      }
      const current = await prisma.match.findUnique({
        where: { id: matchId },
        include: { job: { select: { id: true, type: true } }, assistant: { select: { id: true, tier: true } } },
      });
      res.json(current);
      return;
    }
  }

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      job: { include: { clinic: { select: { userId: true } } } },
      assistant: { select: { userId: true } },
    },
  });
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const isClinic    = match.job.clinic.userId === req.userId;
  const isAssistant = match.assistant.userId === req.userId;
  const isAdmin     = req.userRole === 'ADMIN';
  if (!isClinic && !isAssistant && !isAdmin) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  const actor: Actor = isAdmin && !isClinic && !isAssistant ? 'admin' : isClinic ? 'clinic' : 'assistant';
  const from = match.status as MatchStatus;

  // Clock-in/out must go through the QR endpoint, not honour-system PATCH.
  if ((to === 'CLOCKED_IN' || (to === 'COMPLETED' && from === 'CLOCKED_IN')) && actor !== 'admin') {
    res.status(400).json({ error: 'Use the QR clock endpoint to clock in/out', code: 'USE_QR_CLOCK' });
    return;
  }

  const check = checkTransition(from, to, actor, match.job.type);
  if (!check.ok) {
    res.status(check.code === 'WRONG_ACTOR' ? 403 : 400).json({ error: check.message, code: check.code });
    return;
  }

  const now = new Date();
  const updateData: Record<string, unknown> = { status: to };
  if (to === 'CLOCKED_IN') updateData.clockedInAt = now;
  if (to === 'COMPLETED')  updateData.clockedOutAt = now;
  if (to === 'PLACED')     updateData.placedAt = now;

  try {
    const updated = await prisma.$transaction(async (tx: any) => {
      if (to === 'ACCEPTED') {
        // Serialise accepts for this posting, then enforce the slot limit.
        await tx.$queryRaw`SELECT id FROM "JobPosting" WHERE id = ${match.jobId} FOR UPDATE`;
        const held = await tx.match.count({
          where: { jobId: match.jobId, status: { in: SLOT_HOLDING } },
        });
        if (held >= match.job.slots) {
          throw Object.assign(new Error('All slots for this posting are filled'), { code: 'SLOT_FILLED' });
        }
      }
      // Conditional update: only succeeds if nobody changed the state first.
      const changed = await tx.match.updateMany({
        where: { id: matchId, status: from },
        data: updateData,
      });
      if (changed.count === 0) {
        throw Object.assign(new Error('Match state changed by another request'), { code: 'STATE_CHANGED' });
      }
      await tx.matchEvent.create({
        data: {
          matchId, actorId: req.userId!, actorRole: actor,
          fromStatus: from, toStatus: to as MatchStatus,
          reason: reason ?? null, idempotencyKey: idempotencyKey ?? null,
        },
      });
      if (to === 'ACCEPTED') {
        const held = await tx.match.count({
          where: { jobId: match.jobId, status: { in: SLOT_HOLDING } },
        });
        if (held >= match.job.slots) {
          await tx.jobPosting.update({ where: { id: match.jobId }, data: { status: 'FILLED' } });
        }
      }
      return tx.match.findUnique({
        where: { id: matchId },
        include: { job: { select: { id: true, type: true } }, assistant: { select: { id: true, tier: true } } },
      });
    });
    const note = notificationForTransition(to, actor);
    if (note) {
      const recipientId = note.recipient === 'assistant' ? match.assistant.userId : match.job.clinic.userId;
      void notify(recipientId, note.type, { shiftStart: match.job.shiftStart, matchId }).catch(() => undefined);
    }
    res.json(updated);
  } catch (err: any) {
    if (err?.code === 'SLOT_FILLED' || err?.code === 'STATE_CHANGED') {
      res.status(409).json({ error: err.message, code: err.code });
      return;
    }
    throw err;
  }
});

// ── DELETE /api/matches/:matchId — assistant withdraws a PENDING bid ──────────

router.delete('/:matchId', requireAuth, async (req: AuthRequest, res: Response) => {
  const { matchId } = req.params as Record<string, string>;

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { assistant: { select: { userId: true } } },
  });
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const isAssistant = match.assistant.userId === req.userId;
  if (!isAssistant && req.userRole !== 'ADMIN') {
    res.status(403).json({ error: 'Only the assistant can withdraw their bid' });
    return;
  }
  if (match.status !== 'PENDING') {
    res.status(400).json({ error: `Cannot withdraw a bid with status: ${match.status}` });
    return;
  }

  await prisma.$transaction([
    prisma.match.update({ where: { id: matchId }, data: { status: 'WITHDRAWN' } }),
    prisma.matchEvent.create({
      data: {
        matchId, actorId: req.userId!, actorRole: 'assistant',
        fromStatus: 'PENDING', toStatus: 'WITHDRAWN',
      },
    }),
  ]);
  res.status(204).send();
});

// ── QR clock-in/out ───────────────────────────────────────────────────────────
// Clinic displays a short-lived single-use token (as a QR code) at the
// location; the assistant scans it. Proves presence, unlike honour-system.

function hashClockToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function loadMatchForClock(matchId: string) {
  return prisma.match.findUnique({
    where: { id: matchId },
    include: {
      job: { include: { clinic: { select: { userId: true } } } },
      assistant: { select: { userId: true } },
    },
  });
}

// POST /api/matches/:matchId/clock-token — clinic mints the QR token
router.post('/:matchId/clock-token', requireAuth, async (req: AuthRequest, res: Response) => {
  const { matchId } = req.params as Record<string, string>;
  const match = await loadMatchForClock(matchId);
  if (!match) { res.status(404).json({ error: 'Match not found' }); return; }
  if (match.job.clinic.userId !== req.userId && req.userRole !== 'ADMIN') {
    res.status(403).json({ error: 'Only the clinic can display the clock QR code' });
    return;
  }
  if (!nextClockAction(match.status)) {
    res.status(400).json({ error: `Cannot clock from status ${match.status}`, code: 'INVALID_STATE' });
    return;
  }
  const token = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + CLOCK_TOKEN_TTL_MS);
  await prisma.match.update({
    where: { id: matchId },
    data: { clockTokenHash: hashClockToken(token), clockTokenExpiresAt: expiresAt },
  });
  res.json({ token, expiresAt, action: nextClockAction(match.status) });
});

// POST /api/matches/:matchId/clock — assistant scans the QR token
router.post('/:matchId/clock', requireAuth, requireActive, async (req: AuthRequest, res: Response) => {
  const { matchId } = req.params as Record<string, string>;
  const { token } = req.body as { token?: string };
  if (!token) { res.status(400).json({ error: 'token is required' }); return; }
  const match = await loadMatchForClock(matchId);
  if (!match) { res.status(404).json({ error: 'Match not found' }); return; }
  if (match.assistant.userId !== req.userId) {
    res.status(403).json({ error: 'Only the matched assistant can clock in/out' });
    return;
  }
  const action = nextClockAction(match.status);
  if (!action) {
    res.status(400).json({ error: `Cannot clock from status ${match.status}`, code: 'INVALID_STATE' });
    return;
  }
  const now = new Date();
  if (!match.clockTokenHash || !match.clockTokenExpiresAt || match.clockTokenExpiresAt < now) {
    res.status(400).json({ error: 'Clock code expired — ask the clinic to refresh the QR code', code: 'CLOCK_TOKEN_EXPIRED' });
    return;
  }
  const given = Buffer.from(hashClockToken(token));
  const stored = Buffer.from(match.clockTokenHash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
    res.status(400).json({ error: 'Invalid clock code', code: 'CLOCK_TOKEN_INVALID' });
    return;
  }
  const window = checkClockWindow(action, match.job, now);
  if (!window.ok) {
    res.status(400).json({ error: window.message, code: window.code });
    return;
  }
  const to = action === 'CLOCK_IN' ? 'CLOCKED_IN' : 'COMPLETED';
  const updated = await prisma.$transaction(async (tx: any) => {
    // Conditional update also burns the token: replay finds no match.
    const changed = await tx.match.updateMany({
      where: { id: matchId, status: match.status, clockTokenHash: match.clockTokenHash },
      data: {
        status: to,
        clockTokenHash: null, clockTokenExpiresAt: null,
        ...(action === 'CLOCK_IN' ? { clockedInAt: now } : { clockedOutAt: now }),
      },
    });
    if (changed.count === 0) {
      throw Object.assign(new Error('Clock code already used'), { code: 'CLOCK_TOKEN_USED' });
    }
    await tx.matchEvent.create({
      data: {
        matchId, actorId: req.userId!, actorRole: 'assistant',
        fromStatus: match.status as MatchStatus, toStatus: to as MatchStatus,
        reason: 'QR clock', idempotencyKey: null,
      },
    });
    return tx.match.findUnique({ where: { id: matchId } });
  }).catch((e: any) => {
    if (e?.code === 'CLOCK_TOKEN_USED') return null;
    throw e;
  });
  if (!updated) {
    res.status(409).json({ error: 'Clock code already used', code: 'CLOCK_TOKEN_USED' });
    return;
  }
  void notify(match.job.clinic.userId, action === 'CLOCK_IN' ? 'CLOCKED_IN' : 'SHIFT_COMPLETED',
    { shiftStart: match.job.shiftStart, matchId }).catch(() => undefined);
  res.json(updated);
});

export default router;
