ALTER TABLE "Match" ADD COLUMN "clockTokenHash" TEXT;
ALTER TABLE "Match" ADD COLUMN "clockTokenExpiresAt" TIMESTAMP(3);
