import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { trackOrderPlacedWorkflow } from "../workflows/track-order-placed";

export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await trackOrderPlacedWorkflow(container).run({
    input: { id: data.id },
  });
}

export const config: SubscriberConfig = {
  event: "order.placed",
  // Explicit id: Medusa otherwise infers it from the function name, which
  // collides with any project subscriber also named orderPlacedHandler.
  context: { subscriberId: "google-analytics-order-placed" },
};
