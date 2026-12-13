-- Additive migration. No emails, sender records, historical job IDs or payloads are removed.
ALTER TYPE "EmailStatus" ADD VALUE 'retry_wait';
ALTER TYPE "EmailStatus" ADD VALUE 'uncertain';
ALTER TABLE "Schedule" ADD COLUMN "requestFingerprint" TEXT;
CREATE UNIQUE INDEX "Schedule_ownerId_idempotencyKey_key" ON "Schedule"("ownerId", "idempotencyKey");
DROP INDEX "Schedule_idempotencyKey_key";
ALTER TABLE "Email"
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3),
  ADD COLUMN "claimToken" TEXT,
  ADD COLUMN "workerId" TEXT,
  ADD COLUMN "claimedAt" TIMESTAMP(3),
  ADD COLUMN "claimExpiresAt" TIMESTAMP(3),
  ADD COLUMN "smtpStartedAt" TIMESTAMP(3);
CREATE INDEX "Email_status_claimExpiresAt_idx" ON "Email"("status", "claimExpiresAt");
CREATE TABLE "EmailQueueOutbox" (
  "emailId" TEXT NOT NULL PRIMARY KEY,
  "nextCheckAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseToken" TEXT, "leaseUntil" TIMESTAMP(3), "enqueuedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3), "blockedReason" TEXT,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailQueueOutbox_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EmailQueueOutbox_finishedAt_blockedReason_nextCheckAt_idx" ON "EmailQueueOutbox"("finishedAt", "blockedReason", "nextCheckAt");
CREATE TABLE "DeliveryAttempt" (
  "id" TEXT NOT NULL PRIMARY KEY, "emailId" TEXT NOT NULL, "workerId" TEXT NOT NULL,
  "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "smtpStartedAt" TIMESTAMP(3), "finishedAt" TIMESTAMP(3),
  "outcome" TEXT NOT NULL DEFAULT 'claimed', "errorCode" TEXT, "messageId" TEXT,
  CONSTRAINT "DeliveryAttempt_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "DeliveryAttempt_emailId_claimedAt_idx" ON "DeliveryAttempt"("emailId", "claimedAt");
