import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { useQueryGraphStep } from "@medusajs/medusa/core-flows";
import { sendGoogleAnalyticsEventsStep } from "./steps/send-google-analytics-events";
import {
  buildMeasurementPayload,
  buildRefundEvent,
  trackedOrderFields,
  type TrackedOrder,
} from "./utils/build-events";

export type TrackOrderCanceledWorkflowInput = { id: string };

export const trackOrderCanceledWorkflowId = "track-order-canceled";

// Sends a full GA4 refund for a canceled order, so its revenue leaves the reports.
export const trackOrderCanceledWorkflow = createWorkflow(
  trackOrderCanceledWorkflowId,
  (input: TrackOrderCanceledWorkflowInput) => {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: trackedOrderFields,
      filters: { id: input.id },
      options: { throwIfKeyNotFound: true },
    });

    const payload = transform({ orders }, ({ orders }) => {
      const order = orders[0] as unknown as TrackedOrder;

      return buildMeasurementPayload(order, [buildRefundEvent(order)]);
    });

    sendGoogleAnalyticsEventsStep(payload);

    return new WorkflowResponse(payload);
  },
);
