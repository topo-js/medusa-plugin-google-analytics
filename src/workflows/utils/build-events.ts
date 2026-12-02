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

// Fields that the plugin's workflows query.
export const trackedOrderFields = [
  "id",
  "created_at",
  "canceled_at",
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
  "payment_collections.payments.refunds.id",
  "payment_collections.payments.refunds.amount",
  "payment_collections.payments.refunds.created_at",
];

export type TrackedOrderLineItem = GoogleAnalyticsLineItem;

type Timestamp = Date | string | null;

export type TrackedRefund = {
  id: string;
  amount: Amount;
  created_at?: Timestamp;
};

export type TrackedOrder = {
  id: string;
  created_at?: Timestamp;
  canceled_at?: Timestamp;
  payment_collections?:
    | ({
        payments?:
          ({ refunds?: (TrackedRefund | null)[] | null } | null)[] | null;
      } | null)[]
    | null;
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

// GA4 subtracts value from the transaction's revenue: the whole order by default.
// https://developers.google.com/analytics/devguides/collection/ga4/reference/events#refund
export const buildRefundEvent = (
  order: TrackedOrder,
  value: Amount = order.total,
): GoogleAnalyticsEvent => ({
  name: "refund",
  params: {
    transaction_id: order.id,
    currency: order.currency_code.toUpperCase(),
    value: toAmount(value),
  },
});

// What the plugin has sent for an order. Kept in the order's metadata: the
// plugin has no tables.
export const GOOGLE_ANALYTICS_STATE_METADATA_KEY = "google_analytics";

export type GoogleAnalyticsOrderState = {
  // purchase sent: refunds of orders GA4 never saw (placed before the plugin,
  // or not sent) would only subtract revenue, so they are skipped.
  purchase?: boolean;
  refund_ids?: string[];
  canceled?: boolean;
};

export const googleAnalyticsStateOf = (
  order: TrackedOrder,
): GoogleAnalyticsOrderState =>
  (order.metadata?.[GOOGLE_ANALYTICS_STATE_METADATA_KEY] ??
    {}) as GoogleAnalyticsOrderState;

// Medusa replaces metadata on update, so the other keys are copied over.
export const metadataWithState = (
  order: TrackedOrder,
  patch: GoogleAnalyticsOrderState,
): Record<string, unknown> => ({
  ...order.metadata,
  [GOOGLE_ANALYTICS_STATE_METADATA_KEY]: {
    ...googleAnalyticsStateOf(order),
    ...patch,
  },
});

const refundsOf = (order: TrackedOrder): TrackedRefund[] =>
  (order.payment_collections ?? [])
    .flatMap((collection) => collection?.payments ?? [])
    .flatMap((payment) => payment?.refunds ?? [])
    .filter((refund): refund is TrackedRefund => !!refund);

const sumOf = (refunds: TrackedRefund[]) =>
  toAmount(refunds.reduce((sum, refund) => sum + toAmount(refund.amount), 0));

const latest = (dates: Timestamp[]) =>
  dates
    .filter((date): date is Date | string => !!date)
    .map((date) => new Date(date))
    .sort((a, b) => b.getTime() - a.getTime())[0];

export type OrderRefund = {
  // Empty when there is nothing to send.
  events: GoogleAnalyticsEvent[];
  // The order's metadata with the refund recorded as sent.
  metadata: Record<string, unknown>;
  occurredAt?: Date;
};

// The order's refunds not sent yet, as one GA4 refund (payment.refunded).
export const buildPendingRefund = (order: TrackedOrder): OrderRefund => {
  const state = googleAnalyticsStateOf(order);
  const sent = new Set(state.refund_ids ?? []);
  const pending = refundsOf(order).filter((refund) => !sent.has(refund.id));
  const value = sumOf(pending);

  if (!state.purchase || state.canceled || value <= 0) {
    return { events: [], metadata: order.metadata ?? {} };
  }

  return {
    events: [buildRefundEvent(order, value)],
    metadata: metadataWithState(order, {
      refund_ids: [...sent, ...pending.map((refund) => refund.id)],
    }),
    occurredAt: latest(pending.map((refund) => refund.created_at ?? null)),
  };
};

// A canceled order: what is left of its total after the refunds already sent.
// The cancellation's own refunds emit no payment.refunded, so they are not among them.
export const buildCancelRefund = (order: TrackedOrder): OrderRefund => {
  const state = googleAnalyticsStateOf(order);
  const sent = new Set(state.refund_ids ?? []);
  const value = toAmount(
    toAmount(order.total) -
      sumOf(refundsOf(order).filter((refund) => sent.has(refund.id))),
  );

  if (!state.purchase || state.canceled || value <= 0) {
    return { events: [], metadata: order.metadata ?? {} };
  }

  return {
    events: [buildRefundEvent(order, value)],
    metadata: metadataWithState(order, { canceled: true }),
    occurredAt: latest([order.canceled_at ?? null]),
  };
};

// GA4 accepts events up to 72 hours old; older ones are sent without a
// timestamp, so GA4 records them when they arrive instead of dropping them.
const MAX_BACKDATE_MS = 71 * 60 * 60 * 1000;

// Ties the events to the shopper's GA4 browser session when the storefront saved
// it on the cart. Without it GA4 still records the revenue, unattributed.
// occurredAt dates the events (the order, the refund), so a delayed or retried
// send still lands in the right session and day.
export const buildMeasurementPayload = (
  order: TrackedOrder,
  events: GoogleAnalyticsEvent[],
  occurredAt?: Timestamp,
  now = Date.now(),
): MeasurementProtocolPayload => {
  const clientId = metadataString(order, GA_CLIENT_ID_METADATA_KEY);
  const sessionId = metadataString(order, GA_SESSION_ID_METADATA_KEY);
  const time = occurredAt ? new Date(occurredAt).getTime() : NaN;
  const timestamp =
    time <= now && now - time < MAX_BACKDATE_MS ? time * 1000 : undefined;

  return {
    client_id: clientId || `${FALLBACK_CLIENT_ID_PREFIX}${order.id}`,
    ...(order.customer_id ? { user_id: order.customer_id } : {}),
    ...(timestamp ? { timestamp_micros: timestamp } : {}),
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
