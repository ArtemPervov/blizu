import type { DatabaseSync } from "node:sqlite";

export function migrateMessagingSchema(db: DatabaseSync) {
  if ((db.prepare("PRAGMA user_version").get() as {user_version:number}).user_version >= 12) return;
  db.exec(`
    CREATE TABLE conversation_reads (
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversationId TEXT NOT NULL REFERENCES listing_conversations(id) ON DELETE CASCADE,
      lastMessageRowid INTEGER NOT NULL, PRIMARY KEY(userId,conversationId)
    );
    CREATE INDEX listing_messages_recent ON listing_messages(conversationId,createdAt);
    CREATE TABLE order_reads (
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      orderId TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      lastMessageRowid INTEGER NOT NULL, PRIMARY KEY(userId,orderId)
    );
    CREATE INDEX messages_recent ON messages(orderId,createdAt);
    CREATE TABLE telegram_poll_state (id INTEGER PRIMARY KEY CHECK(id=1), nextOffset INTEGER NOT NULL DEFAULT 0,
      leaseOwner TEXT, leasedUntil TEXT);
    INSERT INTO telegram_poll_state (id) VALUES (1);
    PRAGMA user_version=12;
  `);
}
