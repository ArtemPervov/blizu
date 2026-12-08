import type { MetricPeriod, ProductMetrics } from "../shared/operator.js";
import type { Store } from "./db.js";
import { VISIBLE_LISTING_SQL } from "./moderation.js";

const hour = 3_600_000;
const realMember = (id: string) => `${id} NOT GLOB 'demo-*' AND ${id} NOT GLOB 'source-*'`;

export function readProductMetrics(store: Store, days: MetricPeriod, asOf = new Date()): ProductMetrics {
  const to = asOf.toISOString();
  const from = new Date(asOf.getTime() - Number(days) * 24 * hour).toISOString();
  const range = "BETWEEN (SELECT start FROM bounds) AND (SELECT finish FROM bounds)";
  type MetricsRow = Omit<ProductMetrics, "from" | "to" | "response" | "scenarios"> & ProductMetrics["response"];
  const { answered, averageMinutes, measured, withinFourHours, overdueWithoutReply, ...activity } = store.get<MetricsRow>(`
    WITH bounds AS (SELECT ? AS start, ? AS finish),
    cohort AS (
      SELECT strftime('%Y-%m-%dT%H:%M:%fZ', r.createdAt, '+4 hours') AS deadline,
        CASE WHEN r.firstResponseAt BETWEEN r.createdAt AND b.finish THEN r.firstResponseAt END AS answeredAt,
        r.createdAt, b.finish
      FROM bounds b CROSS JOIN requests r
      WHERE r.createdAt BETWEEN b.start AND b.finish AND ${realMember("r.customerId")}
    )
    SELECT COUNT(*) AS requests,
      COUNT(answeredAt) AS answered,
      ROUND(AVG((unixepoch(answeredAt, 'subsec') - unixepoch(createdAt, 'subsec')) / 60), 1) AS averageMinutes,
      COUNT(*) FILTER (WHERE deadline<=finish) AS measured,
      COUNT(*) FILTER (WHERE deadline<=finish AND answeredAt<=deadline) AS withinFourHours,
      COUNT(*) FILTER (WHERE deadline<=finish AND answeredAt IS NULL) AS overdueWithoutReply,
      (SELECT COUNT(*) FROM users u WHERE u.createdAt ${range} AND ${realMember("u.id")}) AS newAccounts,
      (SELECT COUNT(*) FROM listings l JOIN users u ON u.id=l.providerId
        WHERE l.createdAt ${range} AND ${realMember("u.id")} AND ${VISIBLE_LISTING_SQL}
          AND NOT EXISTS (SELECT 1 FROM listing_sources s WHERE s.listingId=l.id)) AS newListings,
      (SELECT COUNT(*) FROM offers o JOIN requests r ON r.id=o.requestId
        WHERE o.createdAt ${range} AND ${realMember("o.providerId")} AND ${realMember("r.customerId")}) AS offers,
      (SELECT COUNT(*) FROM orders o WHERE o.createdAt ${range}
        AND ${realMember("o.customerId")} AND ${realMember("o.providerId")}) AS deals,
      (SELECT COUNT(*) FROM orders o WHERE o.closedAt ${range}
        AND ${realMember("o.customerId")} AND ${realMember("o.providerId")}) AS closedDeals
    FROM cohort
  `, from, to)!;
  const scenarios = store.get<ProductMetrics["scenarios"]>(`
    SELECT COUNT(*) FILTER (WHERE o.listingId IS NOT NULL) AS listing,
      COUNT(*) FILTER (WHERE r.requestType='local_request') AS localRequest,
      COUNT(*) FILTER (WHERE r.requestType='foreign_order') AS foreignOrder,
      COUNT(*) FILTER (WHERE o.requestId IS NULL AND o.listingId IS NULL) AS legacy
    FROM orders o LEFT JOIN requests r ON r.id=o.requestId
    WHERE o.createdAt BETWEEN ? AND ? AND ${realMember("o.customerId")} AND ${realMember("o.providerId")}
  `, from, to)!;
  return {
    from,
    to,
    ...activity,
    scenarios,
    response: { answered, averageMinutes, measured, withinFourHours, overdueWithoutReply },
  };
}
