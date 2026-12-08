import type { DatabaseSync } from "node:sqlite";

export function migrateCommerceSchema(db: DatabaseSync) {
  if ((db.prepare("PRAGMA user_version").get() as {user_version:number}).user_version >= 11) return;
  db.exec(`
    ALTER TABLE orders ADD COLUMN workflowVersion INTEGER NOT NULL DEFAULT 1 CHECK(workflowVersion IN (1,2));
    ALTER TABLE orders ADD COLUMN dealStatus TEXT NOT NULL DEFAULT 'ACCEPTED'
      CHECK(dealStatus IN ('CREATED','ACCEPTED','IN_PROGRESS','DELIVERED','COMPLETED','CLOSED','CANCELLED','DISPUTED'));
    ALTER TABLE orders ADD COLUMN acceptedAt TEXT;
    ALTER TABLE orders ADD COLUMN cancellationReason TEXT NOT NULL DEFAULT '';
    ALTER TABLE orders ADD COLUMN bookedQuota INTEGER NOT NULL DEFAULT 0 CHECK(bookedQuota IN (0,1));
    ALTER TABLE orders ADD COLUMN quotaReleased INTEGER NOT NULL DEFAULT 0 CHECK(quotaReleased IN (0,1));
    UPDATE orders SET acceptedAt=createdAt, dealStatus=CASE status
      WHEN 'confirmed' THEN 'ACCEPTED' WHEN 'completed' THEN 'CLOSED' WHEN 'resolved' THEN 'CLOSED'
      WHEN 'disputed' THEN 'DISPUTED' WHEN 'arrived' THEN 'DELIVERED' ELSE 'IN_PROGRESS' END;
    CREATE TRIGGER orders_legacy_insert AFTER INSERT ON orders WHEN NEW.dealStatus='ACCEPTED' AND NEW.acceptedAt IS NULL BEGIN
      UPDATE orders SET acceptedAt=NEW.createdAt WHERE id=NEW.id;
    END;
    CREATE TRIGGER orders_legacy_state AFTER UPDATE OF status ON orders
      WHEN NEW.workflowVersion=1 AND NEW.status<>OLD.status AND NEW.dealStatus=OLD.dealStatus BEGIN
      UPDATE orders SET dealStatus=CASE NEW.status
        WHEN 'confirmed' THEN 'ACCEPTED' WHEN 'completed' THEN 'CLOSED' WHEN 'resolved' THEN 'CLOSED'
        WHEN 'disputed' THEN 'DISPUTED' WHEN 'arrived' THEN 'DELIVERED'
        WHEN 'cancelled' THEN 'CANCELLED' ELSE 'IN_PROGRESS' END WHERE id=NEW.id;
    END;
    CREATE TABLE booking_keys (buyerId TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL,
      dealId TEXT NOT NULL REFERENCES orders(id), fingerprint TEXT NOT NULL, PRIMARY KEY(buyerId,key));
    CREATE TABLE dispute_photos (incidentId TEXT NOT NULL REFERENCES incidents(id), position INTEGER NOT NULL,
      fileName TEXT NOT NULL UNIQUE, PRIMARY KEY(incidentId,position));
    DROP TRIGGER no_show_valid_participant;
    CREATE TRIGGER no_show_valid_participant BEFORE INSERT ON no_show_events BEGIN
      SELECT RAISE(ABORT,'no_show_invalid_deal') WHERE NOT EXISTS (
        SELECT 1 FROM orders o WHERE o.id=NEW.dealId
          AND (o.customerId=NEW.userId OR o.providerId=NEW.userId OR o.logisticianId=NEW.userId)
          AND o.dealStatus IN ('ACCEPTED','IN_PROGRESS','DELIVERED','COMPLETED','DISPUTED') AND o.acceptedAt IS NOT NULL
      );
    END;
    ALTER TABLE notifications ADD COLUMN topic TEXT NOT NULL DEFAULT 'update' CHECK(topic IN ('request','update'));
    CREATE TABLE telegram_chats (telegramId TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)), updatedAt TEXT NOT NULL);
    CREATE TABLE telegram_notification_prefs (userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)), requestsEnabled INTEGER NOT NULL DEFAULT 1 CHECK(requestsEnabled IN (0,1)),
      updatesEnabled INTEGER NOT NULL DEFAULT 1 CHECK(updatesEnabled IN (0,1)));
    CREATE TABLE telegram_updates (id INTEGER PRIMARY KEY, receivedAt TEXT NOT NULL);
    CREATE TABLE telegram_outbox (notificationId TEXT PRIMARY KEY REFERENCES notifications(id) ON DELETE CASCADE,
      state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed')),
      attempts INTEGER NOT NULL DEFAULT 0, nextAttemptAt TEXT NOT NULL, lockedUntil TEXT,
      lastErrorCode TEXT, telegramMessageId TEXT, sentAt TEXT);
    CREATE TRIGGER notifications_queue_telegram AFTER INSERT ON notifications BEGIN
      INSERT INTO telegram_outbox (notificationId,nextAttemptAt)
        SELECT NEW.id,NEW.createdAt FROM telegram_accounts t JOIN telegram_chats c ON c.telegramId=t.telegramId
        LEFT JOIN telegram_notification_prefs p ON p.userId=t.userId
        WHERE t.userId=NEW.userId AND c.enabled=1 AND COALESCE(p.enabled,1)=1
          AND CASE NEW.topic WHEN 'request' THEN COALESCE(p.requestsEnabled,1) ELSE COALESCE(p.updatesEnabled,1) END=1;
    END;
    CREATE INDEX telegram_outbox_due ON telegram_outbox(state,nextAttemptAt);
    CREATE INDEX orders_listing_state ON orders(listingId,dealStatus);
    PRAGMA user_version=11;
  `);
}
