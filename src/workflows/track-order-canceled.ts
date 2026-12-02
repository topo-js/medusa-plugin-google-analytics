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
  buildCancelRefund,
  buildMeasurementPayload,
  trackedOrderFields,
  type TrackedOrder,
} from "./utils/build-events";

export type TrackOrderCanceledWorkflowInput = { id: string };

export const trackOrderCanceledWorkflowId = "track-order-canceled";

// Sends a GA4 refund for what is left of a canceled order's revenue: its total
// minus the refunds trackOrderRefundedWorkflow already sent.
// The refund is recorded on the order before it is sent, under a lock, so two
// runs never send the same refund; if sending fails for good, the workflow's
// compensation takes the record back.
export const trackOrderCanceledWorkflow = createWorkflow(
  trackOrderCanceledWorkflowId,
  (input: TrackOrderCanceledWorkflowInput) => {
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
      buildCancelRefund(order),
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
