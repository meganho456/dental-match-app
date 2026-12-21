import { Router, Response } from 'express';
import { randomBytes, createHash } from 'crypto';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { notify, flushOutbox } from '../lib/notify';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// POST /api/admin/invites — create an invite; the raw token is returned once.
router.post('/invites', async (req: AuthRequest, res: Response) => {
  const { email, role, expiresInDays } = req.body as {
    email?: string; role?: string; expiresInDays?: number;
  };
  if (!email || (role !== 'ASSISTANT' && role !== 'CLINIC')) {
    res.status(400).json({ error: 'email and role (ASSISTANT or CLINIC) are required' });
    return;
  }
  const token = randomBytes(24).toString('base64url');
  const days = Math.min(30, Math.max(1, expiresInDays ?? 14));
  const invite = await prisma.invite.create({
    data: {
      email: email.toLowerCase(), role,
      tokenHash: hashInviteToken(token),
      expiresAt: new Date(Date.now() + days * 24 * 3600 * 1000),
      createdById: req.userId!,
    },
    select: { id: true, email: true, role: true, expiresAt: true },
  });
  res.status(201).json({ ...invite, token });
});

// GET /api/admin/users?status=PENDING — activation queue
router.get('/users', async (req: AuthRequest, res: Response) => {
  const status = (req.query as Record<string, string | undefined>).status;
  const users = await prisma.user.findMany({
    where: status ? { status: status as never } : {},
    select: {
      id: true, email: true, role: true, status: true, createdAt: true,
      assistantProfile: {
        select: { id: true, tier: true, licenceNumber: true, licenceExpiry: true, credentialVerifiedAt: true },
      },
      clinicProfile: { select: { id: true, companyName: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ data: users });
});

// PATCH /api/admin/users/:id/status — activate or suspend an account
router.patch('/users/:id/status', async (req: AuthRequest, res: Response) => {
  const { id } = req.params as Record<string, string>;
  const { status } = req.body as { status?: string };
  if (status !== 'ACTIVE' && status !== 'SUSPENDED' && status !== 'PENDING') {
    res.status(400).json({ error: 'status must be ACTIVE, SUSPENDED or PENDING' });
    return;
  }
  const user = await prisma.user.update({
    where: { id }, data: { status },
    select: { id: true, email: true, role: true, status: true },
  }).catch(() => null);
  if (!user) { res.status(404).json({ error: 'User not found' }); return; }
  if (status === 'ACTIVE') void notify(user.id, 'ACCOUNT_ACTIVATED').catch(() => undefined);
  res.json(user);
});

// PATCH /api/admin/assistants/:profileId/verify-credential
// Records the human credential check and activates the account.
router.patch('/assistants/:profileId/verify-credential', async (req: AuthRequest, res: Response) => {
  const { profileId } = req.params as Record<string, string>;
  const { licenceNumber, licenceExpiry } = req.body as {
    licenceNumber?: string; licenceExpiry?: string;
  };
  const profile = await prisma.assistantProfile.findUnique({ where: { id: profileId } });
  if (!profile) { res.status(404).json({ error: 'Assistant profile not found' }); return; }
  const expiry = licenceExpiry ? new Date(licenceExpiry) : profile.licenceExpiry;
  if (expiry && isNaN(expiry.getTime())) {
    res.status(400).json({ error: 'licenceExpiry must be a valid date' });
    return;
  }
  const [updated] = await prisma.$transaction([
    prisma.assistantProfile.update({
      where: { id: profileId },
      data: {
        licenceNumber: licenceNumber ?? profile.licenceNumber,
        licenceExpiry: expiry,
        credentialVerifiedAt: new Date(),
        credentialVerifiedBy: req.userId!,
      },
    }),
    prisma.user.update({ where: { id: profile.userId }, data: { status: 'ACTIVE' } }),
  ]);
  void notify(profile.userId, 'CREDENTIAL_VERIFIED').catch(() => undefined);
  res.json(updated);
});

// POST /api/admin/notifications/flush — retry email outbox
router.post('/notifications/flush', async (_req: AuthRequest, res: Response) => {
  res.json(await flushOutbox());
});

export default router;
