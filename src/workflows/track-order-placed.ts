import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { useQueryGraphStep } from "@medusajs/medusa/core-flows";
import { sendGoogleAnalyticsEventsStep } from "./steps/send-google-analytics-events";
import {
  buildMeasurementPayload,
  buildPurchaseEvent,
  trackedOrderFields,
  type TrackedOrder,
} from "./utils/build-events";

export type TrackOrderPlacedWorkflowInput = { id: string };

export const trackOrderPlacedWorkflowId = "track-order-placed";

// Sends the GA4 purchase event of a placed order.
export const trackOrderPlacedWorkflow = createWorkflow(
  trackOrderPlacedWorkflowId,
  (input: TrackOrderPlacedWorkflowInput) => {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: trackedOrderFields,
      filters: { id: input.id },
      options: { throwIfKeyNotFound: true },
    });

    const payload = transform({ orders }, ({ orders }) => {
      const order = orders[0] as unknown as TrackedOrder;

      return buildMeasurementPayload(order, [buildPurchaseEvent(order)]);
    });

    sendGoogleAnalyticsEventsStep(payload);

    return new WorkflowResponse(payload);
  },
);
