import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  updateOrdersStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows";
import { sendGoogleAnalyticsEventsStep } from "./steps/send-google-analytics-events";
import {
  buildMeasurementPayload,
  buildPurchaseEvent,
  metadataWithState,
  trackedOrderFields,
  type TrackedOrder,
} from "./utils/build-events";

export type TrackOrderPlacedWorkflowInput = { id: string };

export const trackOrderPlacedWorkflowId = "track-order-placed";

// Sends the GA4 purchase event of a placed order, then records it on the order
// so that its refunds are sent too.
export const trackOrderPlacedWorkflow = createWorkflow(
  trackOrderPlacedWorkflowId,
  (input: TrackOrderPlacedWorkflowInput) => {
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

    const payload = transform({ order }, ({ order }) =>
      buildMeasurementPayload(
        order,
        [buildPurchaseEvent(order)],
        order.created_at,
      ),
    );

    const sent = sendGoogleAnalyticsEventsStep(payload);

    when({ sent }, ({ sent }) => sent).then(() => {
      updateOrdersStep(
        transform({ order }, ({ order }) => ({
          selector: { id: order.id },
          update: { metadata: metadataWithState(order, { purchase: true }) },
        })),
      );
    });

    return new WorkflowResponse(payload);
  },
);
