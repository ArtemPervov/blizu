import { Check, CircleAlert, ShieldCheck } from "lucide-react";
import type { Order } from "../../shared/types";
import { fmt, useI18n } from "../lib";
import { getOrderPosition } from "../order-state";

export function OrderProgress({
  order,
  compact = false,
}: {
  order: Pick<Order, "kind" | "status">;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const p = t.orderProgress;
  const { steps, index, exceptional, complete } = getOrderPosition(order);
  if (exceptional) {
    if (compact) return null;
    return (
      <div
        className={`order-stage-exception ${order.status === "disputed" ? "is-disputed" : ""}`}
      >
        {order.status === "disputed" ? (
          <CircleAlert size={23} />
        ) : (
          <ShieldCheck size={23} />
        )}
        <div>
          <strong>{t.orderStatus[order.status]}</strong>
          <p>
            {order.status === "disputed"
              ? p.disputedNote
              : p.resolvedNote}
          </p>
        </div>
      </div>
    );
  }
  const label = fmt(p.summary, {
    kind: order.kind === "delivery" ? p.delivery : p.service,
    status: t.orderStatus[order.status],
    step: index + 1,
    total: steps.length,
  });
  if (compact)
    return (
      <div className="order-progress-mini" role="img" aria-label={label}>
        {steps.map((step, i) => (
          <span
            key={step}
            aria-hidden="true"
            className={
              i < index || complete
                ? "is-done"
                : i === index
                  ? "is-current"
                  : ""
            }
          />
        ))}
      </div>
    );
  return (
    <ol
      className="order-stages"
      data-kind={order.kind}
      aria-label={p.stages}
    >
      {steps.map((step, i) => (
        <li
          key={step}
          className={
            i < index || complete ? "is-done" : i === index ? "is-current" : ""
          }
          aria-current={i === index ? "step" : undefined}
        >
          <span className="order-stage-mark" aria-hidden="true">
            {i < index || complete ? (
              <Check size={14} strokeWidth={2} />
            ) : (
              <span>{String(i + 1).padStart(2, "0")}</span>
            )}
          </span>
          <span className="order-stage-label">
            {step === "completed" && order.kind === "delivery"
              ? p.received
              : p[step as keyof typeof p]}
          </span>
          <span className="visually-hidden">
            {i < index || complete
              ? p.passed
              : i === index
                ? p.current
                : p.ahead}
          </span>
        </li>
      ))}
    </ol>
  );
}
