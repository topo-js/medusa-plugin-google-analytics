import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { trackOrderRefundedWorkflow } from "../workflows/track-order-refunded";

// Refunds of a single payment (admin refunds, returns). A cancellation refunds
// without this event: order.canceled covers it.
export default async function paymentRefundedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const {
    data: [payment],
  } = await query.graph({
    entity: "payment",
    fields: ["payment_collection.order.id"],
    filters: { id: data.id },
  });

  const orderId = (
    payment as { payment_collection?: { order?: { id?: string } } } | undefined
  )?.payment_collection?.order?.id;

  if (!orderId) {
    return;
  }

  await trackOrderRefundedWorkflow(container).run({
    input: { id: orderId },
  });
}

export const config: SubscriberConfig = {
  event: "payment.refunded",
  // Explicit id: see order-placed.ts.
  context: { subscriberId: "google-analytics-payment-refunded" },
};
