CREATE TABLE "Attachment" (
 "id" TEXT NOT NULL, "ownerId" TEXT NOT NULL, "filename" TEXT NOT NULL,
 "contentType" TEXT NOT NULL, "size" INTEGER NOT NULL, "sha256" TEXT NOT NULL,
 "data" BYTEA NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "Attachment_size_check" CHECK ("size" > 0 AND "size" <= 5242880 AND octet_length("data") = "size"),
 CONSTRAINT "Attachment_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "ScheduleAttachment" (
 "scheduleId" TEXT NOT NULL, "attachmentId" TEXT NOT NULL,
 CONSTRAINT "ScheduleAttachment_pkey" PRIMARY KEY ("scheduleId", "attachmentId"),
 CONSTRAINT "ScheduleAttachment_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ScheduleAttachment_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);
CREATE INDEX "Attachment_ownerId_createdAt_idx" ON "Attachment"("ownerId", "createdAt");
CREATE INDEX "ScheduleAttachment_attachmentId_idx" ON "ScheduleAttachment"("attachmentId");
