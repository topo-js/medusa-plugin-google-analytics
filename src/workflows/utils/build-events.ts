import type {
  GoogleAnalyticsEvent,
  GoogleAnalyticsItem,
  MeasurementProtocolPayload,
} from "../../modules/google-analytics/types";
import {
  type Amount,
  GA_CLIENT_ID_METADATA_KEY,
  FALLBACK_CLIENT_ID_PREFIX,
  GA_SESSION_ID_METADATA_KEY,
  type GoogleAnalyticsLineItem,
  lineItemToGoogleAnalyticsItem,
  promotionCodesOf,
  toAmount,
} from "../../utils/google-analytics-items";

export {
  GA_CLIENT_ID_METADATA_KEY,
  GA_SESSION_ID_METADATA_KEY,
} from "../../utils/google-analytics-items";

// Fields that trackOrderPlacedWorkflow and trackOrderCanceledWorkflow query.
export const trackedOrderFields = [
  "id",
  "display_id",
  "currency_code",
  "total",
  "tax_total",
  "shipping_total",
  "discount_total",
  "customer_id",
  "metadata",
  "items.id",
  "items.title",
  "items.product_id",
  "items.variant_id",
  "items.variant_sku",
  "items.product_title",
  "items.variant_title",
  "items.product_collection",
  "items.product_type",
  "items.unit_price",
  "items.quantity",
  "items.discount_total",
  "items.adjustments.code",
];

export type TrackedOrderLineItem = GoogleAnalyticsLineItem;

export type TrackedOrder = {
  id: string;
  display_id?: number | null;
  currency_code: string;
  total: Amount;
  tax_total?: Amount;
  shipping_total?: Amount;
  discount_total?: Amount;
  customer_id?: string | null;
  metadata?: Record<string, unknown> | null;
  items?: (TrackedOrderLineItem | null)[] | null;
};

const metadataString = (order: TrackedOrder, key: string) => {
  const value = order.metadata?.[key];

  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : undefined;
};

export const buildItems = (order: TrackedOrder): GoogleAnalyticsItem[] =>
  (order.items ?? [])
    .filter((item): item is TrackedOrderLineItem => !!item)
    .map((item) => lineItemToGoogleAnalyticsItem(item));

// https://developers.google.com/analytics/devguides/collection/ga4/reference/events#purchase
export const buildPurchaseEvent = (
  order: TrackedOrder,
): GoogleAnalyticsEvent => {
  const coupon = promotionCodesOf(
    (order.items ?? []).flatMap((item) => item?.adjustments ?? []),
  ).join(",");

  return {
    name: "purchase",
    params: {
      transaction_id: order.id,
      currency: order.currency_code.toUpperCase(),
      value: toAmount(order.total),
      tax: toAmount(order.tax_total),
      shipping: toAmount(order.shipping_total),
      ...(coupon ? { coupon } : {}),
      items: buildItems(order),
    },
  };
};

// A full refund: GA4 subtracts the whole transaction.
// https://developers.google.com/analytics/devguides/collection/ga4/reference/events#refund
export const buildRefundEvent = (
  order: TrackedOrder,
): GoogleAnalyticsEvent => ({
  name: "refund",
  params: {
    transaction_id: order.id,
    currency: order.currency_code.toUpperCase(),
    value: toAmount(order.total),
  },
});

// Ties the events to the shopper's GA4 browser session when the storefront saved
// it on the cart. Without it GA4 still records the revenue, unattributed.
export const buildMeasurementPayload = (
  order: TrackedOrder,
  events: GoogleAnalyticsEvent[],
): MeasurementProtocolPayload => {
  const clientId = metadataString(order, GA_CLIENT_ID_METADATA_KEY);
  const sessionId = metadataString(order, GA_SESSION_ID_METADATA_KEY);

  return {
    client_id: clientId || `${FALLBACK_CLIENT_ID_PREFIX}${order.id}`,
    ...(order.customer_id ? { user_id: order.customer_id } : {}),
    events: events.map((event) => ({
      ...event,
      params: {
        ...event.params,
        ...(sessionId
          ? { session_id: sessionId, engagement_time_msec: 1 }
          : {}),
      },
    })),
  };
};
