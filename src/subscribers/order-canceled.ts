import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { trackOrderCanceledWorkflow } from "../workflows/track-order-canceled";

export default async function orderCanceledHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await trackOrderCanceledWorkflow(container).run({
    input: { id: data.id },
  });
}

export const config: SubscriberConfig = {
  event: "order.canceled",
  // Explicit id: Medusa otherwise infers it from the function name, which
  // collides with any project subscriber also named orderCanceledHandler.
  context: { subscriberId: "google-analytics-order-canceled" },
};
