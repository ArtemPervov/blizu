import { dealStateKeys } from "../../shared/deals";
import { useUiText } from "../lib";
import { Check, CircleAlert, ShieldCheck } from "lucide-react";
import {
  STATUS_LABELS,
  type Order,
  type OrderStatus,
} from "../../shared/types";
import { getOrderPosition } from "../order-state";

const shortLabels: Partial<Record<OrderStatus, string>> = {
  confirmed: "ui.agreed",
  in_progress: "ui.inProgress",
  in_transit: "ui.inTransit",
  arrived: "ui.arrived",
  completed: "ui.completed3",
};

export function OrderProgress({
  order,
  compact = false,
}: {
  order: Pick<Order, "kind" | "status" | "workflowVersion" | "dealStatus" | "logisticsStatus">;
  compact?: boolean;
}) {
  const tr = useUiText();
  const { steps, index, exceptional, complete } = getOrderPosition(order);
  if(order.workflowVersion===2 && order.dealStatus) return compact ? <span>{tr(dealStateKeys[order.dealStatus])}</span> : <div className="form-note"><ShieldCheck size={22}/><div><strong>{tr(dealStateKeys[order.dealStatus])}</strong>{order.logisticsStatus && <p>{tr(`ui.logistics${order.logisticsStatus.toUpperCase()}`)}</p>}</div></div>;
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
          <strong>{tr(STATUS_LABELS[order.status])}</strong>
          <p>
            {order.status === "disputed"
              ? tr(
                  "ui.seeTheDisputeForNextStepsThe",
                )
              : tr(
                  "ui.theDecisionAndAgreementsAreSavedIn",
                )}
          </p>
        </div>
      </div>
    );
  }
  const label = tr(
    "ui.stepOf",
    tr(order.kind === "delivery" ? "ui.delivery" : "ui.service"),
    tr(STATUS_LABELS[order.status]),
    index + 1,
    steps.length,
  );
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
      aria-label={tr("ui.orderStages")}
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
              ? tr("ui.received")
              : tr(shortLabels[step] ?? STATUS_LABELS[step])}
          </span>
          <span className="visually-hidden">
            {i < index || complete
              ? tr("ui.complete")
              : i === index
                ? tr("ui.current")
                : tr("ui.pending")}
          </span>
        </li>
      ))}
    </ol>
  );
}
