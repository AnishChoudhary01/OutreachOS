ALTER TABLE "SlackConnection" ADD COLUMN "channelId" TEXT, ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1, ADD COLUMN "lastError" TEXT;
ALTER TABLE "EmailIndexOutbox" ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, ADD COLUMN "leaseToken" TEXT, ADD COLUMN "leaseUntil" TIMESTAMP(3);
CREATE INDEX "EmailIndexOutbox_processedAt_nextAttemptAt_idx" ON "EmailIndexOutbox"("processedAt", "nextAttemptAt");
ALTER TABLE "Email" ADD COLUMN "searchVersion" INTEGER NOT NULL DEFAULT 1;
-- Revision is advanced by PostgreSQL for every row update, including raw SQL.
CREATE FUNCTION outreachos_email_search_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW."searchVersion" := OLD."searchVersion" + 1; RETURN NEW; END $$;
CREATE TRIGGER email_search_version BEFORE UPDATE ON "Email" FOR EACH ROW EXECUTE FUNCTION outreachos_email_search_version();
CREATE TABLE "SlackNotificationOutbox" (
 "id" TEXT NOT NULL, "episodeKey" TEXT NOT NULL, "ownerId" TEXT NOT NULL, "senderId" TEXT NOT NULL,
 "connectionId" TEXT NOT NULL, "connectionRevision" INTEGER NOT NULL, "channelId" TEXT NOT NULL, "payload" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending', "attempts" INTEGER NOT NULL DEFAULT 0,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "leaseToken" TEXT, "leaseUntil" TIMESTAMP(3),
 "lastError" TEXT, "deliveredAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SlackNotificationOutbox_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SlackNotificationOutbox_episodeKey_key" ON "SlackNotificationOutbox"("episodeKey");
CREATE INDEX "SlackNotificationOutbox_status_nextAttemptAt_idx" ON "SlackNotificationOutbox"("status", "nextAttemptAt");
CREATE INDEX "SlackNotificationOutbox_ownerId_idx" ON "SlackNotificationOutbox"("ownerId");
