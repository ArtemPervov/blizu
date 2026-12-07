import type { Order, OrderStatus } from "../shared/types";
import { tr } from "./lib";

export const ORDER_STEPS = {
  service: ["confirmed", "in_progress", "completed"],
  delivery: ["confirmed", "in_progress", "in_transit", "arrived", "completed"],
} satisfies Record<Order["kind"], OrderStatus[]>;

export function getOrderAction(order: Order, userId: string) {
  const owner = order.customerId === userId;
  const provider = order.providerId === userId;
  const a = tr("orderActions");
  const actions: Partial<
    Record<OrderStatus, { status: OrderStatus; label: string }>
  > =
    order.kind === "delivery"
      ? {
          confirmed: { status: "in_progress", label: a.deliveryStart },
          in_progress: { status: "in_transit", label: a.deliverySent },
          in_transit: { status: "arrived", label: a.deliveryArrived },
          arrived: { status: "completed", label: a.deliveryReceived },
        }
      : {
          confirmed: { status: "in_progress", label: a.serviceStart },
          in_progress: { status: "completed", label: a.serviceDone },
        };
  const action = actions[order.status];
  return action && (action.status === "completed" ? owner : provider)
    ? action
    : null;
}

export function getOrderPosition(order: Pick<Order, "kind" | "status">) {
  const steps: OrderStatus[] = ORDER_STEPS[order.kind];
  const index = steps.indexOf(order.status);
  return {
    steps,
    index,
    exceptional: index === -1,
    complete: order.status === "completed",
  };
}
