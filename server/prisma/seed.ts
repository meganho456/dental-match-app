// Demo seed data — clearly labelled, safe to delete. Run: npm run seed
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';

async function main() {
  const passwordHash = await bcrypt.hash('demo-password-change-me', 10);

  const clinicUser = await prisma.user.upsert({
    where: { email: 'demo-clinic@example.com' },
    update: {},
    create: { email: 'demo-clinic@example.com', passwordHash, role: 'CLINIC', status: 'ACTIVE' },
  });
  const clinic = await prisma.clinicProfile.upsert({
    where: { userId: clinicUser.id },
    update: {},
    create: { userId: clinicUser.id, companyName: 'Demo Dental Clinic (sample data)' },
  });
  const location = await prisma.clinicLocation.create({
    data: {
      clinicId: clinic.id, name: 'Demo location', country: 'US',
      street: '1 Demo Street', city: 'Palo Alto', state: 'CA', postal: '94301',
    },
  });

  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  tomorrow.setHours(8, 0, 0, 0);
  const shiftEnd = new Date(tomorrow); shiftEnd.setHours(17, 0, 0, 0);
  await prisma.jobPosting.createMany({
    data: [
      {
        clinicId: clinic.id, locationId: location.id, type: 'TEMP', slots: 1,
        hourlyRate: 36, requiredTier: 'RDA', requiredSoftware: ['DENTRIX'],
        shiftStart: tomorrow, shiftEnd,
        description: 'Demo temp shift (sample data).',
      },
      {
        clinicId: clinic.id, locationId: location.id, type: 'PERMANENT', slots: 1,
        hourlyRate: 35, requiredTier: 'DA', requiredSoftware: ['OPEN_DENTAL'],
        description: 'Demo full-time role (sample data).',
      },
    ],
  });

  for (const [email, tier, rate] of [
    ['demo-assistant-1@example.com', 'RDA', 34],
    ['demo-assistant-2@example.com', 'DA', 28],
  ] as const) {
    const user = await prisma.user.upsert({
      where: { email }, update: {},
      create: { email, passwordHash, role: 'ASSISTANT', status: 'ACTIVE' },
    });
    await prisma.assistantProfile.upsert({
      where: { userId: user.id }, update: {},
      create: {
        userId: user.id, tier, software: ['DENTRIX'], travelRadius: 15,
        hourlyRate: rate, openToPermanent: true,
        availability: { MON: ['08:00-17:00'], TUE: ['08:00-17:00'], WED: ['08:00-17:00'], THU: ['08:00-17:00'] },
        bio: 'Demo assistant profile (sample data).', yearsExp: 4,
        licenceNumber: 'DEMO-0001', licenceExpiry: new Date(Date.now() + 365 * 24 * 3600 * 1000),
        credentialVerifiedAt: new Date(), credentialVerifiedBy: 'seed',
      },
    });
  }
  await prisma.user.upsert({
    where: { email: 'demo-admin@example.com' }, update: {},
    create: { email: 'demo-admin@example.com', passwordHash, role: 'ADMIN', status: 'ACTIVE' },
  });
  console.log('Seeded demo admin, clinic, 2 postings, 2 assistants. Password: demo-password-change-me');
}

main().finally(() => prisma.$disconnect());
