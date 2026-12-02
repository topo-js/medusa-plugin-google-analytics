import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { GOOGLE_ANALYTICS_MODULE } from "../../modules/google-analytics";
import type GoogleAnalyticsModuleService from "../../modules/google-analytics/service";
import type { MeasurementProtocolPayload } from "../../modules/google-analytics/types";

export type SendGoogleAnalyticsEventsStepInput = MeasurementProtocolPayload;

export const sendGoogleAnalyticsEventsStepId = "send-google-analytics-events";

// Returns whether the events were sent. A failed request is retried 5 times, a
// minute apart (the workflow engine schedules it, Redis in production): a
// repeated purchase is harmless, GA4 drops duplicate transaction_ids.
// Sent events cannot be taken back, so there is no compensation.
export const sendGoogleAnalyticsEventsStep = createStep(
  {
    name: sendGoogleAnalyticsEventsStepId,
    maxRetries: 5,
    retryInterval: 60,
  },
  async (input: SendGoogleAnalyticsEventsStepInput, { container }) => {
    const service = container.resolve<GoogleAnalyticsModuleService>(
      GOOGLE_ANALYTICS_MODULE,
    );

    return new StepResponse(await service.sendEvents(input));
  },
);
