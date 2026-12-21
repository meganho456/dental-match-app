import { Router, Response } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

// GET /api/notifications — my notifications, newest first, with unread count
router.get('/', async (req: AuthRequest, res: Response) => {
  const [data, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: 'desc' }, take: 50,
      select: { id: true, type: true, title: true, body: true, matchId: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId: req.userId, readAt: null } }),
  ]);
  res.json({ data, unread });
});

// PATCH /api/notifications/read-all
router.patch('/read-all', async (req: AuthRequest, res: Response) => {
  await prisma.notification.updateMany({
    where: { userId: req.userId, readAt: null }, data: { readAt: new Date() },
  });
  res.json({ ok: true });
});

export default router;
