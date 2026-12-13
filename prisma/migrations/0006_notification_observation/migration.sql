-- Durable recovery cursor for reservation-boundary notifications.
ALTER TABLE "DeliveryAttempt" ADD COLUMN "limitNotificationChecked" BOOLEAN NOT NULL DEFAULT false;
