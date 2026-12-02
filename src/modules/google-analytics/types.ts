export type GoogleAnalyticsModuleOptions = {
  // GA4 web stream: Admin > Data streams > the stream > Measurement ID (G-XXXXXXX).
  measurementId?: string;
  // Same stream > Measurement Protocol API secrets.
  apiSecret?: string;
  // Sends to the validation endpoint and logs Google's messages. Events sent
  // there are not recorded in reports.
  debug?: boolean;
  // Sends the Medusa customer id as GA4 user_id (needs consent in your privacy policy).
  sendUserId?: boolean;
  // https://region1.google-analytics.com collects in the EU. Default: https://www.google-analytics.com
  endpoint?: string;
  // Drops events whose client_id is not the shopper's GA cookie (the order-based
  // medusa.* fallback): orders of shoppers who rejected analytics cookies are not sent.
  requireClientId?: boolean;
  // Milliseconds before a Measurement Protocol request is aborted. Default: 10000.
  timeoutMs?: number;
};

export type GoogleAnalyticsItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  item_category?: string;
  item_category2?: string;
  coupon?: string;
  discount?: number;
  price: number;
  quantity: number;
  [param: string]: unknown;
};

export type GoogleAnalyticsEvent = {
  name: string;
  params: Record<string, unknown> & { items?: GoogleAnalyticsItem[] };
};

// Body of a Measurement Protocol request.
// https://developers.google.com/analytics/devguides/collection/protocol/ga4/reference
export type MeasurementProtocolPayload = {
  client_id: string;
  user_id?: string;
  timestamp_micros?: number;
  events: GoogleAnalyticsEvent[];
};
