import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  releaseLockStep,
  updateOrdersStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows";
import { sendGoogleAnalyticsEventsStep } from "./steps/send-google-analytics-events";
import {
  buildPendingRefund,
  buildMeasurementPayload,
  trackedOrderFields,
  type TrackedOrder,
} from "./utils/build-events";

export type TrackOrderRefundedWorkflowInput = { id: string };

export const trackOrderRefundedWorkflowId = "track-order-refunded";

// Sends one GA4 refund for the order's refunds not sent yet (partial refunds,
// returns). Input: the order id.
// The refund is recorded on the order before it is sent, under a lock, so two
// runs never send the same refund; if sending fails for good, the workflow's
// compensation takes the record back.
export const trackOrderRefundedWorkflow = createWorkflow(
  trackOrderRefundedWorkflowId,
  (input: TrackOrderRefundedWorkflowInput) => {
    const lockKey = transform(
      { input },
      ({ input }) => `google-analytics:${input.id}`,
    );

    acquireLockStep({ key: lockKey, timeout: 30, ttl: 60 });

    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: trackedOrderFields,
      filters: { id: input.id },
      options: { throwIfKeyNotFound: true },
    });

    const order = transform(
      { orders },
      ({ orders }) => orders[0] as unknown as TrackedOrder,
    );

    const refund = transform({ order }, ({ order }) =>
      buildPendingRefund(order),
    );

    when({ refund }, ({ refund }) => refund.events.length > 0).then(() => {
      updateOrdersStep(
        transform({ order, refund }, ({ order, refund }) => ({
          selector: { id: order.id },
          update: { metadata: refund.metadata },
        })),
      );
    });

    releaseLockStep({ key: lockKey });

    const payload = transform({ order, refund }, ({ order, refund }) =>
      buildMeasurementPayload(order, refund.events, refund.occurredAt),
    );

    sendGoogleAnalyticsEventsStep(payload);

    return new WorkflowResponse(payload);
  },
);
