import { prisma } from './prisma';
import { notificationCopy, type NotificationType } from './notificationTemplates';

// Outbox pattern: the notification row is written in the same request as the
// state change, then email delivery is attempted. If no email provider is
// configured (RESEND_API_KEY), rows stay SKIPPED and in-app delivery still
// works — the pilot never loses a notification because email is down.

export async function notify(
  userId: string,
  type: NotificationType,
  ctx: { clinicName?: string; shiftStart?: Date | null; matchId?: string } = {},
): Promise<void> {
  const { title, body } = notificationCopy(type, ctx);
  const row = await prisma.notification.create({
    data: { userId, type, title, body, matchId: ctx.matchId ?? null },
  });
  // Fire-and-forget: email failure must not fail the state change.
  void deliverEmail(row.id).catch(() => undefined);
}

export async function deliverEmail(notificationId: string): Promise<void> {
  const row = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: { user: { select: { email: true } } },
  });
  if (!row || row.emailStatus === 'SENT') return;
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? 'DentalMatch <notifications@dentalmatch.app>';
  if (!apiKey) {
    await prisma.notification.update({
      where: { id: row.id }, data: { emailStatus: 'SKIPPED' },
    });
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [row.user.email], subject: row.title, text: row.body }),
    });
    await prisma.notification.update({
      where: { id: row.id },
      data: { emailStatus: res.ok ? 'SENT' : 'FAILED', emailSentAt: res.ok ? new Date() : null },
    });
  } catch {
    await prisma.notification.update({
      where: { id: row.id }, data: { emailStatus: 'FAILED' },
    });
  }
}

/** Retry FAILED/SKIPPED rows once a provider is configured. */
export async function flushOutbox(limit = 50): Promise<{ attempted: number }> {
  const rows = await prisma.notification.findMany({
    where: { emailStatus: { in: ['FAILED', 'SKIPPED', 'PENDING'] } },
    orderBy: { createdAt: 'asc' }, take: limit, select: { id: true },
  });
  for (const r of rows) await deliverEmail(r.id);
  return { attempted: rows.length };
}
