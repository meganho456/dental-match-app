-- New match states. CLOCKED_OUT rows become COMPLETED; the enum value is
-- dropped by recreating the type (Postgres cannot drop enum values).
ALTER TYPE "MatchStatus" ADD VALUE IF NOT EXISTS 'WITHDRAWN';
ALTER TYPE "MatchStatus" ADD VALUE IF NOT EXISTS 'COMPLETED';
ALTER TYPE "MatchStatus" ADD VALUE IF NOT EXISTS 'NO_SHOW';
ALTER TYPE "MatchStatus" ADD VALUE IF NOT EXISTS 'DISPUTED';
UPDATE "Match" SET "status" = 'COMPLETED' WHERE "status" = 'CLOCKED_OUT';
CREATE TYPE "MatchStatus_new" AS ENUM ('PENDING','ACCEPTED','DECLINED','WITHDRAWN','CANCELLED','CLOCKED_IN','COMPLETED','NO_SHOW','DISPUTED','PLACED');
ALTER TABLE "Match" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Match" ALTER COLUMN "status" TYPE "MatchStatus_new" USING ("status"::text::"MatchStatus_new");
ALTER TABLE "Match" ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "MatchStatus";
ALTER TYPE "MatchStatus_new" RENAME TO "MatchStatus";

CREATE TABLE "MatchEvent" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "fromStatus" "MatchStatus" NOT NULL,
    "toStatus" "MatchStatus" NOT NULL,
    "reason" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MatchEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MatchEvent_idempotencyKey_key" ON "MatchEvent"("idempotencyKey");
CREATE INDEX "MatchEvent_matchId_createdAt_idx" ON "MatchEvent"("matchId", "createdAt");
ALTER TABLE "MatchEvent" ADD CONSTRAINT "MatchEvent_matchId_fkey"
    FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
