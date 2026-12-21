CREATE TYPE "AccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');
ALTER TABLE "User" ADD COLUMN "status" "AccountStatus" NOT NULL DEFAULT 'PENDING';
-- Existing accounts predate invite-only registration; keep them working.
UPDATE "User" SET "status" = 'ACTIVE';

ALTER TABLE "AssistantProfile" ADD COLUMN "licenceNumber" TEXT;
ALTER TABLE "AssistantProfile" ADD COLUMN "licenceExpiry" TIMESTAMP(3);
ALTER TABLE "AssistantProfile" ADD COLUMN "credentialVerifiedAt" TIMESTAMP(3);
ALTER TABLE "AssistantProfile" ADD COLUMN "credentialVerifiedBy" TEXT;

CREATE TABLE "Invite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Invite_tokenHash_key" ON "Invite"("tokenHash");
CREATE INDEX "Invite_email_idx" ON "Invite"("email");
