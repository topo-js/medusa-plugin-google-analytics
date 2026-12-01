import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { GOOGLE_ANALYTICS_MODULE } from "../../modules/google-analytics";
import type GoogleAnalyticsModuleService from "../../modules/google-analytics/service";
import type { MeasurementProtocolPayload } from "../../modules/google-analytics/types";

export type SendGoogleAnalyticsEventsStepInput = MeasurementProtocolPayload;

export const sendGoogleAnalyticsEventsStepId = "send-google-analytics-events";

// Sent events cannot be taken back, so there is no compensation.
export const sendGoogleAnalyticsEventsStep = createStep(
  sendGoogleAnalyticsEventsStepId,
  async (input: SendGoogleAnalyticsEventsStepInput, { container }) => {
    const service = container.resolve<GoogleAnalyticsModuleService>(
      GOOGLE_ANALYTICS_MODULE,
    );

    await service.sendEvents(input);

    return new StepResponse(undefined);
  },
);
