import type { GoogleAnalyticsItem } from "../modules/google-analytics/types";

// Shared by the backend workflows and the storefront helper, so a product
// becomes the same GA4 item in the browser and on the server. No runtime
// imports: this file ships in the storefront bundle.

// Cart metadata keys the storefront fills from the _ga cookies before completing
// the cart. Medusa copies cart.metadata to the order.
export const GA_CLIENT_ID_METADATA_KEY = "ga_client_id";
export const GA_SESSION_ID_METADATA_KEY = "ga_session_id";

// client_id prefix when the order has no GA cookie id (see buildMeasurementPayload).
export const FALLBACK_CLIENT_ID_PREFIX = "medusa.";

// Amounts arrive as numbers, numeric strings or BigNumber.
export type Amount = unknown;

// A cart or order line item (HttpTypes.StoreCartLineItem, an order item...).
export type GoogleAnalyticsLineItem = {
  id: string;
  title?: string | null;
  product_id?: string | null;
  variant_id?: string | null;
  variant_sku?: string | null;
  product_title?: string | null;
  variant_title?: string | null;
  product_collection?: string | null;
  product_type?: string | null;
  unit_price?: Amount;
  quantity?: Amount;
  discount_total?: Amount;
  adjustments?: ({ code?: string | null } | null)[] | null;
};

export const toAmount = (value: Amount): number => {
  const amount = Number(value ?? 0);

  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
};

export const promotionCodesOf = (
  adjustments?: ({ code?: string | null } | null)[] | null,
) => [
  ...new Set(
    (adjustments ?? []).map((a) => a?.code).filter((c): c is string => !!c),
  ),
];

// price is the unit price after discounts; discount is the unit discount.
export const lineItemToGoogleAnalyticsItem = (
  item: GoogleAnalyticsLineItem,
  quantity: Amount = item.quantity,
): GoogleAnalyticsItem => {
  const itemQuantity = Number(item.quantity ?? 0);
  const unitDiscount = itemQuantity
    ? toAmount(Number(item.discount_total ?? 0) / itemQuantity)
    : 0;

  const coupon = promotionCodesOf(item.adjustments).join(",");

  return {
    item_id: item.variant_sku || item.variant_id || item.product_id || item.id,
    item_name: item.product_title || item.title || item.id,
    ...(item.variant_title ? { item_variant: item.variant_title } : {}),
    ...(item.product_collection
      ? { item_category: item.product_collection }
      : {}),
    ...(item.product_type ? { item_category2: item.product_type } : {}),
    ...(coupon ? { coupon } : {}),
    ...(unitDiscount ? { discount: unitDiscount } : {}),
    price: toAmount(toAmount(item.unit_price) - unitDiscount),
    quantity: Number(quantity ?? 0),
  };
};

// Sum of price * quantity, as GA4 expects for value on item events.
export const itemsValue = (items: GoogleAnalyticsItem[]) =>
  toAmount(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
