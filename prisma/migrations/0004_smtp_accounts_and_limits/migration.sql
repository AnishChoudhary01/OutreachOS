-- Additive only. Existing logical senders retain environment-account compatibility.
ALTER TABLE "Sender"
  ADD COLUMN "smtpMode" TEXT NOT NULL DEFAULT 'environment',
  ADD COLUMN "encryptedSmtpConfig" TEXT,
  ADD COLUMN "maxEmailsPerHour" INTEGER,
  ADD COLUMN "minDelayMs" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "smtpGateToken" TEXT,
  ADD COLUMN "smtpGateEmailId" TEXT,
  ADD COLUMN "smtpGateDelayMs" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastSmtpFinishedAt" TIMESTAMP(3),
  ADD COLUMN "nextSmtpAt" TIMESTAMP(3);
ALTER TABLE "DeliveryAttempt"
  ADD COLUMN "smtpFinishedAt" TIMESTAMP(3),
  ADD COLUMN "quotaPending" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "quotaNamespace" TEXT;
CREATE INDEX "DeliveryAttempt_quotaPending_quotaNamespace_idx" ON "DeliveryAttempt"("quotaPending", "quotaNamespace");
