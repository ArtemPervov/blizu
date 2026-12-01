import type { DatabaseSync } from "node:sqlite";

export const coreSchemaVersion = 9;

// Store runs this migration under BEGIN IMMEDIATE so the backfill and schema commit together.
export function migrateCoreSchema(db: DatabaseSync) {
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  if (user_version >= coreSchemaVersion) return;

  db.exec(`
    ALTER TABLE users ADD COLUMN noShowCount INTEGER NOT NULL DEFAULT 0
      CHECK(typeof(noShowCount)='integer' AND noShowCount>=0);
    ALTER TABLE users ADD COLUMN canProvide INTEGER NOT NULL DEFAULT 1 CHECK(canProvide IN (0,1));
    ALTER TABLE users ADD COLUMN canDeliver INTEGER NOT NULL DEFAULT 0 CHECK(canDeliver IN (0,1));
    ALTER TABLE user_profiles ADD COLUMN avatarUrl TEXT NOT NULL DEFAULT '';
    ALTER TABLE user_profiles ADD COLUMN whatsappPhone TEXT NOT NULL DEFAULT '';

    ALTER TABLE listings ADD COLUMN deliveryIncluded INTEGER NOT NULL DEFAULT 0 CHECK(deliveryIncluded IN (0,1));
    ALTER TABLE listings ADD COLUMN routeOrigin TEXT;
    ALTER TABLE listings ADD COLUMN routeDestination TEXT;
    ALTER TABLE listings ADD COLUMN totalQuota REAL CHECK(totalQuota IS NULL OR (typeof(totalQuota)='real' AND totalQuota>0));
    ALTER TABLE listings ADD COLUMN availableQuota REAL
      CHECK(availableQuota IS NULL OR (typeof(availableQuota)='real' AND availableQuota BETWEEN 0 AND totalQuota));
    ALTER TABLE listings ADD COLUMN quotaUnit TEXT CHECK(quotaUnit IN ('seats','eur_share','kg','portions'));
    ALTER TABLE listings ADD COLUMN minThresholdCents INTEGER
      CHECK(minThresholdCents IS NULL OR (typeof(minThresholdCents)='integer' AND minThresholdCents>=0));
    ALTER TABLE listings ADD COLUMN maxCapCents INTEGER
      CHECK(maxCapCents IS NULL OR (typeof(maxCapCents)='integer' AND maxCapCents>0 AND
        (minThresholdCents IS NULL OR minThresholdCents<=maxCapCents)));
    ALTER TABLE listings ADD COLUMN prepaymentRequired INTEGER NOT NULL DEFAULT 0 CHECK(prepaymentRequired IN (0,1));
    ALTER TABLE listings ADD COLUMN slotDeadlineAt TEXT;
    ALTER TABLE listings ADD COLUMN slotExecutionAt TEXT
      CHECK(slotDeadlineAt IS NULL OR slotExecutionAt IS NULL OR slotDeadlineAt<=slotExecutionAt);
    ALTER TABLE listings ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','archived'));
    ALTER TABLE listings ADD COLUMN listingType TEXT NOT NULL DEFAULT 'standard' CHECK(
      (listingType='standard' AND totalQuota IS NULL AND availableQuota IS NULL AND quotaUnit IS NULL) OR
      (listingType='advance_slot' AND totalQuota IS NOT NULL AND availableQuota IS NOT NULL AND quotaUnit IS NOT NULL
        AND (quotaUnit NOT IN ('seats','portions') OR
             (totalQuota=CAST(totalQuota AS INTEGER) AND availableQuota=CAST(availableQuota AS INTEGER)))
        AND (category<>'group_buy' OR (minThresholdCents IS NOT NULL AND maxCapCents IS NOT NULL AND maxCapCents<=14000)))
    );

    ALTER TABLE requests ADD COLUMN requestType TEXT GENERATED ALWAYS AS
      (CASE WHEN kind='delivery' THEN 'foreign_order' ELSE 'local_request' END) VIRTUAL;
    ALTER TABLE requests ADD COLUMN firstResponseAt TEXT;
    ALTER TABLE offers ADD COLUMN deliveryTerms TEXT NOT NULL DEFAULT '';

    ALTER TABLE orders ADD COLUMN listingId TEXT REFERENCES listings(id)
      CHECK(listingId IS NULL OR requestId IS NULL);
    ALTER TABLE orders ADD COLUMN logisticianId TEXT REFERENCES users(id);
    ALTER TABLE orders ADD COLUMN quantity REAL NOT NULL DEFAULT 1 CHECK(typeof(quantity)='real' AND quantity>0);
    ALTER TABLE orders ADD COLUMN paymentMethod TEXT NOT NULL DEFAULT 'cash' CHECK(length(trim(paymentMethod))>0);
    ALTER TABLE orders ADD COLUMN logisticsStatus TEXT
      CHECK(logisticsStatus IN ('pending','in_transit','arrived','ready_for_pickup','handed_over'));
    ALTER TABLE orders ADD COLUMN trackingTag TEXT;
    ALTER TABLE orders ADD COLUMN closedAt TEXT;

    ALTER TABLE incidents ADD COLUMN initiatorId TEXT REFERENCES users(id);
    ALTER TABLE incidents ADD COLUMN photoUrls TEXT NOT NULL DEFAULT '[]'
      CHECK(json_valid(photoUrls) AND json_type(photoUrls)='array');

    CREATE INDEX offers_request_time ON offers(requestId,createdAt);
    UPDATE requests SET firstResponseAt=(SELECT MIN(o.createdAt) FROM offers o WHERE o.requestId=requests.id);
    CREATE TRIGGER offers_record_first_response AFTER INSERT ON offers BEGIN
      UPDATE requests SET firstResponseAt=NEW.createdAt WHERE id=NEW.requestId
        AND (firstResponseAt IS NULL OR firstResponseAt>NEW.createdAt);
    END;

    UPDATE orders SET closedAt=updatedAt WHERE status IN ('completed','resolved');
    UPDATE orders SET logisticianId=providerId, logisticsStatus=CASE
      (CASE WHEN status IN ('disputed','resolved') THEN
        (SELECT previousStatus FROM incidents WHERE orderId=orders.id) ELSE status END)
      WHEN 'confirmed' THEN 'pending'
      WHEN 'in_progress' THEN 'pending'
      WHEN 'in_transit' THEN 'in_transit'
      WHEN 'arrived' THEN 'ready_for_pickup'
      WHEN 'completed' THEN 'handed_over'
    END WHERE kind='delivery';
    UPDATE users SET canDeliver=1 WHERE id IN (SELECT logisticianId FROM orders WHERE logisticianId IS NOT NULL);
    UPDATE incidents SET photoUrls=json_array('/api/incidents/' || id || '/evidence') WHERE evidence<>'';

    CREATE INDEX users_created ON users(createdAt);
    CREATE INDEX listings_created ON listings(createdAt);
    CREATE INDEX requests_created ON requests(createdAt);
    CREATE INDEX offers_created ON offers(createdAt);
    CREATE INDEX orders_created ON orders(createdAt);
    CREATE INDEX orders_closed ON orders(closedAt) WHERE closedAt IS NOT NULL;
    CREATE INDEX orders_listing ON orders(listingId) WHERE listingId IS NOT NULL;
    CREATE INDEX orders_logistician ON orders(logisticianId) WHERE logisticianId IS NOT NULL;
    PRAGMA user_version=${coreSchemaVersion};
  `);
}
