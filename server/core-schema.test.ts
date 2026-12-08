import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { coreSchemaVersion } from "./core-schema.js";
import { Store } from "./db.js";
import { readProductMetrics } from "./product-metrics.js";
import { charterVersion } from "../shared/membership.js";

const start = "2026-01-01T10:00:00.000Z";

test("v8 migration preserves relationships and backfills first response, deliveries and disputes", () => {
  const dir = mkdtempSync(join(tmpdir(), "blizu-core-v8-"));
  const path = join(dir, "data.sqlite");
  const legacy = new DatabaseSync(path);
  try {
    legacy.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
        password TEXT NOT NULL, city TEXT NOT NULL, role TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '',
        rating REAL NOT NULL DEFAULT 5, verified INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL);
      CREATE TABLE requests (id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES users(id),
        title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, city TEXT NOT NULL,
        budget REAL NOT NULL, kind TEXT NOT NULL, productUrl TEXT NOT NULL, origin TEXT NOT NULL,
        status TEXT NOT NULL, createdAt TEXT NOT NULL);
      CREATE TABLE offers (id TEXT PRIMARY KEY, requestId TEXT NOT NULL REFERENCES requests(id),
        providerId TEXT NOT NULL REFERENCES users(id), price REAL NOT NULL, message TEXT NOT NULL,
        eta TEXT NOT NULL, createdAt TEXT NOT NULL, UNIQUE(requestId,providerId));
      CREATE TABLE orders (id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES users(id),
        providerId TEXT NOT NULL REFERENCES users(id), requestId TEXT UNIQUE REFERENCES requests(id),
        title TEXT NOT NULL, kind TEXT NOT NULL, city TEXT NOT NULL, price REAL NOT NULL,
        status TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      CREATE TABLE incidents (id TEXT PRIMARY KEY, orderId TEXT NOT NULL UNIQUE REFERENCES orders(id),
        description TEXT NOT NULL, evidence TEXT NOT NULL, previousStatus TEXT NOT NULL,
        status TEXT NOT NULL, resolution TEXT NOT NULL, decision TEXT NOT NULL, refundAmount REAL NOT NULL, createdAt TEXT NOT NULL);
      INSERT INTO users (id,name,email,password,city,role,createdAt) VALUES
        ('buyer','Buyer','a@example.test','unused','Bar','customer','${start}'),
        ('carrier','Carrier','b@example.test','unused','Bar','provider','${start}'),
        ('supplier','Supplier','c@example.test','unused','Bar','provider','${start}');
      INSERT INTO requests VALUES ('req','buyer','Delivery','Description','delivery','Bar',100,'delivery',
        'https://example.test/item','Europe','closed','${start}');
      INSERT INTO offers VALUES
        ('late','req','carrier',65,'Delivery included','Tomorrow','2026-01-01T15:00:00.000Z'),
        ('early','req','supplier',80,'Delivery included','Today','2026-01-01T11:00:00.000Z');
      INSERT INTO orders VALUES ('order','buyer','carrier','req','Delivery','delivery','Bar',65,'resolved',
        '2026-01-01T16:00:00.000Z','2026-01-02T10:00:00.000Z');
      INSERT INTO incidents VALUES ('case','order','Description','old.jpg','arrived','closed',
        'Resolved','rejected',0,'2026-01-02T09:00:00.000Z');
      PRAGMA user_version=8;
    `);
    legacy.close();
    for (let attempt = 0; attempt < 2; attempt++) {
      const store = new Store(path);
      try {
        assert.equal(store.get<{ user_version: number }>("PRAGMA user_version")!.user_version, coreSchemaVersion);
        assert.deepEqual(store.all("PRAGMA foreign_key_check"), []);
        const request = store.get<{ firstResponseAt: string; requestType: string }>("SELECT firstResponseAt,requestType FROM requests WHERE id='req'")!;
        assert.equal(request.firstResponseAt, "2026-01-01T11:00:00.000Z");
        assert.equal(request.requestType, "foreign_order");
        const deal = store.get<Record<string, unknown>>("SELECT * FROM orders WHERE id='order'")!;
        assert.equal(deal.requestId, "req");
        assert.equal(deal.price, 65);
        assert.equal(deal.logisticianId, "carrier");
        assert.equal(deal.logisticsStatus, "ready_for_pickup");
        assert.equal(deal.closedAt, "2026-01-02T10:00:00.000Z");
        assert.equal(deal.paymentMethod, "cash");
        assert.equal(store.get<{ canDeliver: number }>("SELECT canDeliver FROM users WHERE id='carrier'")!.canDeliver, 1);
        const dispute = store.get<{ evidence: string; photoUrls: string; initiatorId: null }>("SELECT * FROM incidents WHERE id='case'")!;
        assert.equal(dispute.evidence, "old.jpg");
        assert.equal(dispute.initiatorId, null);
        assert.deepEqual(JSON.parse(dispute.photoUrls), ["/api/incidents/case/evidence"]);
      } finally {
        store.close();
      }
    }
  } finally {
    if (legacy.isOpen) legacy.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("quota and deal constraints reject invalid stock, caps and mixed sources", () => {
  const store = new Store(":memory:");
  try {
    addUser(store, "buyer");
    addUser(store, "seller");
    addRequest(store, "req", start);
    const listing = `INSERT INTO listings (id,providerId,title,description,category,city,price,unit,createdAt,
      listingType,totalQuota,availableQuota,quotaUnit,minThresholdCents,maxCapCents)
      VALUES ('slot','seller','Listing','Description',?,'Bar',10,'unit',?,'advance_slot',10,?,?,?,?)`;
    assert.throws(() => store.run(listing, "carpool", start, 11, "seats", null, null), /CHECK constraint/);
    assert.throws(() => store.run(listing, "carpool", start, 1.5, "seats", null, null), /CHECK constraint/);
    assert.throws(() => store.run(listing, "group_buy", start, 3.5, "eur_share", 10000, 14001), /CHECK constraint/);
    store.run(listing, "group_buy", start, 3.5, "eur_share", 10000, 14000);
    assert.throws(() => store.run("UPDATE listings SET totalQuota=3 WHERE id='slot'"), /CHECK constraint/);
    assert.throws(() => store.run("UPDATE listings SET minThresholdCents=15000 WHERE id='slot'"), /CHECK constraint/);
    const deal = `INSERT INTO orders (id,customerId,providerId,requestId,listingId,title,kind,city,price,createdAt,updatedAt)
      VALUES ('deal','buyer','seller',?,?,'Deal','service','Bar',25,?,?)`;
    assert.throws(() => store.run(deal, "req", "slot", start, start), /CHECK constraint/);
    assert.throws(() => store.run(deal, null, "missing", start, start), /FOREIGN KEY constraint/);
    store.run(deal, null, "slot", start, start);
  } finally {
    store.close();
  }
});

function addUser(store: Store, id: string) {
  store.run("INSERT INTO users (id,name,email,password,city,role,createdAt) VALUES (?,?,?,'unused','Bar','customer',?)", id, id, `${id}@example.test`, start);
}
function addRequest(store: Store, id: string, createdAt: string, buyer = "buyer") {
  store.run(`INSERT INTO requests (id,customerId,title,description,category,city,budget,kind,createdAt)
    VALUES (?,?,'Request','Description','repair','Bar',100,'service',?)`, id, buyer, createdAt);
}
function addOffer(store: Store, id: string, req: string, provider: string, createdAt: string) {
  store.run(`INSERT INTO offers (id,requestId,providerId,price,message,eta,createdAt)
    VALUES (?,?,?,50,'Message','Today',?)`, id, req, provider, createdAt);
}

test("SLA includes the exact four-hour boundary and counts overdue unanswered requests", () => {
  const store = new Store(":memory:");
  try {
    for (const id of ["buyer", "seller", "seller-2", "demo-buyer", "source-import"]) addUser(store, id);
    for (const id of ["on-time", "too-late", "unanswered"]) addRequest(store, id, start);
    addRequest(store, "still-in-window", "2026-01-01T15:00:00.000Z");
    addRequest(store, "before-period", "2025-12-01T00:00:00.000Z");
    addRequest(store, "demo-request", start, "demo-buyer");
    addOffer(store, "second", "on-time", "seller-2", "2026-01-01T15:30:00.000Z");
    addOffer(store, "first", "on-time", "seller", "2026-01-01T14:00:00.000Z");
    addOffer(store, "late", "too-late", "seller", "2026-01-01T14:00:00.001Z");
    addOffer(store, "quick", "still-in-window", "seller", "2026-01-01T15:30:00.000Z");
    addOffer(store, "demo-reply", "demo-request", "seller", "2026-01-01T12:00:00.000Z");
    const metrics = readProductMetrics(store, "7", new Date("2026-01-01T16:00:00.000Z"));
    assert.equal(metrics.newAccounts, 3);
    assert.equal(metrics.requests, 4);
    assert.equal(metrics.offers, 4);
    assert.deepEqual(metrics.response, {
      answered: 3,
      averageMinutes: 170,
      measured: 3,
      withinFourHours: 1,
      overdueWithoutReply: 1,
    });
  } finally {
    store.close();
  }
});

test("membership facts synchronize account status without erasing bans or no-show history", () => {
  const store = new Store(":memory:");
  try {
    addUser(store, "buyer");
    addUser(store, "seller");
    addUser(store, "operator");
    store.run("UPDATE users SET password='oidc-login-only',status='pending_charter' WHERE id='buyer'");
    store.run("INSERT INTO charter_acceptances VALUES (?,?,?)", "buyer", charterVersion, start);
    assert.equal(store.get<{status:string}>("SELECT status FROM users WHERE id='buyer'")!.status, "active");
    store.run("INSERT INTO account_restrictions VALUES ('seller','operator','Confirmed account restriction',?)", start);
    for (const id of ["deal-a", "deal-b"]) {
      store.run(`INSERT INTO orders (id,customerId,providerId,title,kind,city,price,createdAt,updatedAt)
        VALUES (?,'buyer','seller','Deal','service','Bar',10,?,?)`, id, start, start);
      store.run("INSERT INTO no_show_events VALUES (?,?,'seller','operator','Confirmed failure to arrive',?)", id, id, start);
    }
    const user = store.get<{status:string;noShowCount:number;blockReason:string}>("SELECT status,noShowCount,blockReason FROM users WHERE id='seller'")!;
    assert.equal(user.status, "blocked");
    assert.equal(user.noShowCount, 2);
    assert.equal(user.blockReason, "Confirmed account restriction");
    store.run("DELETE FROM account_restrictions WHERE userId='seller'");
    assert.equal(store.get<{status:string}>("SELECT status FROM users WHERE id='seller'")!.status, "suspended");
    assert.throws(() => store.run("INSERT INTO no_show_events VALUES ('bad','deal-a','operator','buyer','Invalid participant in deal',?)", start), /no_show_invalid_deal/);
    assert.throws(() => store.run("UPDATE users SET noShowCount=-1 WHERE id='seller'"), /CHECK constraint/);
  } finally { store.close(); }
});

test("canonical categories preserve legacy rubrics and metrics attribute each deal to exactly one scenario", () => {
  const store = new Store(":memory:");
  try {
    addUser(store, "buyer");
    addUser(store, "seller");
    store.run(`INSERT INTO listings (id,providerId,title,description,category,city,price,unit,createdAt)
      VALUES ('item','seller','Listing','Description','goods','Bar',20,'item',?)`, start);
    const listing = store.get<{category:string;coreCategory:string}>("SELECT category,coreCategory FROM listings WHERE id='item'")!;
    assert.deepEqual({ ...listing }, { category: "goods", coreCategory: "secondhand" });
    addRequest(store, "local", start);
    addRequest(store, "foreign", start);
    store.run("UPDATE requests SET kind='delivery',category='delivery' WHERE id='foreign'");
    for (const [id, request, listingId] of [["catalog", null, "item"], ["local", "local", null], ["foreign", "foreign", null], ["legacy", null, null]]) {
      store.run(`INSERT INTO orders (id,customerId,providerId,requestId,listingId,title,kind,city,price,createdAt,updatedAt)
        VALUES (?,'buyer','seller',?,?,'Deal','service','Bar',20,?,?)`, id, request, listingId, start, start);
    }
    const metrics = readProductMetrics(store, "7", new Date("2026-01-02T00:00:00.000Z"));
    assert.equal(metrics.deals, 4);
    assert.deepEqual({ ...metrics.scenarios }, { listing: 1, localRequest: 1, foreignOrder: 1, legacy: 1 });
    assert.equal(Object.values(metrics.scenarios).reduce((a,b) => a+b, 0), metrics.deals);
  } finally { store.close(); }
});
