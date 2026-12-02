import type { Logger } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { FALLBACK_CLIENT_ID_PREFIX } from "../../utils/google-analytics-items";
import type {
  GoogleAnalyticsModuleOptions,
  MeasurementProtocolPayload,
} from "./types";

type InjectedDependencies = {
  logger: Logger;
};

const DEFAULT_ENDPOINT = "https://www.google-analytics.com";
const DEFAULT_TIMEOUT_MS = 10_000;

// Sends events to GA4 through the Measurement Protocol. The plugin's options
// (medusa-config.ts) arrive here as the module's options.
export default class GoogleAnalyticsModuleService {
  protected readonly logger_: Logger;
  protected readonly options_: GoogleAnalyticsModuleOptions;

  constructor(
    { logger }: InjectedDependencies,
    options: GoogleAnalyticsModuleOptions = {},
  ) {
    this.logger_ = logger;
    this.options_ = options;

    if (!this.isEnabled()) {
      this.logger_.warn(
        "Google Analytics: measurementId or apiSecret is not set, events are not sent.",
      );
    }
  }

  isEnabled(): boolean {
    return !!(this.options_.measurementId && this.options_.apiSecret);
  }

  // Resolves true when the events were sent, false when skipped (disabled, no
  // events, or no client id with requireClientId). Throws when GA4 fails.
  async sendEvents(payload: MeasurementProtocolPayload): Promise<boolean> {
    if (!this.isEnabled() || !payload.events.length) {
      return false;
    }

    if (
      this.options_.requireClientId &&
      payload.client_id.startsWith(FALLBACK_CLIENT_ID_PREFIX)
    ) {
      return false;
    }

    const { user_id, ...rest } = payload;
    const body = {
      ...rest,
      ...(this.options_.sendUserId && user_id ? { user_id } : {}),
    };

    const url = new URL(
      this.options_.debug ? "/debug/mp/collect" : "/mp/collect",
      this.options_.endpoint || DEFAULT_ENDPOINT,
    );

    url.searchParams.set("measurement_id", this.options_.measurementId!);
    url.searchParams.set("api_secret", this.options_.apiSecret!);

    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      // A hung request would otherwise hold the subscriber indefinitely.
      signal: AbortSignal.timeout(
        this.options_.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ),
    });

    if (!response.ok) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Google Analytics answered ${response.status} ${response.statusText}`,
      );
    }

    if (this.options_.debug) {
      const result = (await response.json()) as {
        validationMessages?: unknown[];
      };

      this.logger_.info(
        `Google Analytics (debug) ${payload.events
          .map((event) => event.name)
          .join(", ")}: ${JSON.stringify(result.validationMessages ?? [])}`,
      );
    }

    return true;
  }
}
