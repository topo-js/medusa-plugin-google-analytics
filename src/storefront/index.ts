import type {
  GoogleAnalyticsEvent,
  GoogleAnalyticsItem,
} from "../modules/google-analytics/types";
import {
  GA_CLIENT_ID_METADATA_KEY,
  GA_SESSION_ID_METADATA_KEY,
  type GoogleAnalyticsLineItem,
  itemsValue,
  lineItemToGoogleAnalyticsItem,
  promotionCodesOf,
  toAmount,
} from "../utils/google-analytics-items";

// Storefront entry: @topo-js/medusa-plugin-google-analytics/storefront.
// Builds GA4 ecommerce events from the store API's objects (HttpTypes.StoreProduct,
// StoreProductVariant, StoreCartLineItem, StoreCart) and sends them with gtag or
// Google Tag Manager. It imports no backend code, so it is safe in a browser
// bundle. purchase and refund are not here: the backend sends them.

export type {
  GoogleAnalyticsEvent,
  GoogleAnalyticsItem,
} from "../modules/google-analytics/types";

export {
  GA_CLIENT_ID_METADATA_KEY,
  GA_SESSION_ID_METADATA_KEY,
  type GoogleAnalyticsLineItem,
  lineItemToGoogleAnalyticsItem,
} from "../utils/google-analytics-items";

export type GoogleAnalyticsVariant = {
  id: string;
  sku?: string | null;
  title?: string | null;
  calculated_price?: {
    calculated_amount?: number | null;
    original_amount?: number | null;
  } | null;
};

export type GoogleAnalyticsProduct = {
  id: string;
  title?: string | null;
  collection?: { title?: string | null } | null;
  type?: { value?: string | null } | null;
  variants?: GoogleAnalyticsVariant[] | null;
};

export type GoogleAnalyticsCart = {
  currency_code: string;
  items?: (GoogleAnalyticsLineItem | null)[] | null;
  shipping_methods?: ({ name?: string | null } | null)[] | null;
  promotions?: ({ code?: string | null } | null)[] | null;
};

const currencyOf = (currencyCode: string) => currencyCode.toUpperCase();

// Without a variant, the product's first variant gives the price.
export const productToGoogleAnalyticsItem = (
  product: GoogleAnalyticsProduct,
  variant?: GoogleAnalyticsVariant | null,
  quantity = 1,
): GoogleAnalyticsItem => {
  const selected = variant ?? product.variants?.[0];
  const price = toAmount(selected?.calculated_price?.calculated_amount);
  const original = toAmount(selected?.calculated_price?.original_amount);
  const discount = original > price ? toAmount(original - price) : 0;

  return {
    item_id: selected?.sku || selected?.id || product.id,
    item_name: product.title || product.id,
    ...(variant?.title ? { item_variant: variant.title } : {}),
    ...(product.collection?.title
      ? { item_category: product.collection.title }
      : {}),
    ...(product.type?.value ? { item_category2: product.type.value } : {}),
    ...(discount ? { discount } : {}),
    price,
    quantity,
  };
};

const itemEvent = (
  name: string,
  currencyCode: string,
  items: GoogleAnalyticsItem[],
  params: Record<string, unknown> = {},
): GoogleAnalyticsEvent => ({
  name,
  params: {
    currency: currencyOf(currencyCode),
    value: itemsValue(items),
    ...params,
    items,
  },
});

const cartItems = (cart: GoogleAnalyticsCart) =>
  (cart.items ?? [])
    .filter((item): item is GoogleAnalyticsLineItem => !!item)
    .map((item) => lineItemToGoogleAnalyticsItem(item));

const cartCoupon = (cart: GoogleAnalyticsCart) => {
  const coupon = promotionCodesOf([
    ...(cart.promotions ?? []),
    ...(cart.items ?? []).flatMap((item) => item?.adjustments ?? []),
  ]).join(",");

  return coupon ? { coupon } : {};
};

const cartEvent = (
  name: string,
  cart: GoogleAnalyticsCart,
  params: Record<string, unknown> = {},
) =>
  itemEvent(name, cart.currency_code, cartItems(cart), {
    ...cartCoupon(cart),
    ...params,
  });

// Product page.
export const buildViewItemEvent = ({
  product,
  variant,
  currencyCode,
}: {
  product: GoogleAnalyticsProduct;
  variant?: GoogleAnalyticsVariant | null;
  currencyCode: string;
}) =>
  itemEvent("view_item", currencyCode, [
    productToGoogleAnalyticsItem(product, variant),
  ]);

// Category, collection, search results, related products...
export const buildViewItemListEvent = ({
  products,
  currencyCode,
  listId,
  listName,
}: {
  products: GoogleAnalyticsProduct[];
  currencyCode: string;
  listId?: string;
  listName?: string;
}) => {
  const list = {
    ...(listId ? { item_list_id: listId } : {}),
    ...(listName ? { item_list_name: listName } : {}),
  };

  return itemEvent(
    "view_item_list",
    currencyCode,
    products.map((product, index) => ({
      ...productToGoogleAnalyticsItem(product),
      ...list,
      index,
    })),
    list,
  );
};

// From the product page's product and variant, or from the cart line the add
// created or raised (pass the units added): the line maps like the purchase items.
export const buildAddToCartEvent = (
  input: { quantity?: number; currencyCode: string } & (
    | { product: GoogleAnalyticsProduct; variant: GoogleAnalyticsVariant }
    | { lineItem: GoogleAnalyticsLineItem }
  ),
) => {
  const quantity = input.quantity ?? 1;

  return itemEvent("add_to_cart", input.currencyCode, [
    "lineItem" in input
      ? lineItemToGoogleAnalyticsItem(input.lineItem, quantity)
      : productToGoogleAnalyticsItem(input.product, input.variant, quantity),
  ]);
};

// Deleting a line sends its whole quantity; lowering it sends the difference.
export const buildRemoveFromCartEvent = ({
  lineItem,
  quantity,
  currencyCode,
}: {
  lineItem: GoogleAnalyticsLineItem;
  quantity?: number;
  currencyCode: string;
}) =>
  itemEvent("remove_from_cart", currencyCode, [
    lineItemToGoogleAnalyticsItem(lineItem, quantity ?? lineItem.quantity),
  ]);

export const buildViewCartEvent = (cart: GoogleAnalyticsCart) =>
  cartEvent("view_cart", cart);

export const buildBeginCheckoutEvent = (cart: GoogleAnalyticsCart) =>
  cartEvent("begin_checkout", cart);

// shippingTier defaults to the name of the cart's shipping method.
export const buildAddShippingInfoEvent = (
  cart: GoogleAnalyticsCart,
  shippingTier = cart.shipping_methods?.[0]?.name ?? undefined,
) =>
  cartEvent(
    "add_shipping_info",
    cart,
    shippingTier ? { shipping_tier: shippingTier } : {},
  );

export const buildAddPaymentInfoEvent = (
  cart: GoogleAnalyticsCart,
  paymentType?: string,
) =>
  cartEvent(
    "add_payment_info",
    cart,
    paymentType ? { payment_type: paymentType } : {},
  );

type GoogleAnalyticsWindow = {
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
};

// The gtag.js snippet: defines gtag and queues its config, once. Call it before
// trackEvent when gtag.js loads late (after consent, or next/script and
// @next/third-parties, which define gtag only after hydration): otherwise the
// events tracked meanwhile take the Tag Manager path below, which gtag.js
// ignores. Commands queued here run when gtag.js arrives.
export const initGtag = (
  measurementId: string,
  config?: Record<string, unknown>,
) => {
  if (typeof window === "undefined") {
    return;
  }

  const w = window as unknown as GoogleAnalyticsWindow;

  if (typeof w.gtag === "function") {
    return;
  }

  const dataLayer = (w.dataLayer = w.dataLayer ?? []);

  w.gtag = function gtag() {
    // gtag.js only reads `arguments` objects from the queue, not arrays.
    dataLayer.push(arguments);
  };
  w.gtag("js", new Date());
  w.gtag("config", measurementId, ...(config ? [config] : []));
};

// Sends with gtag.js when the page defines gtag (see initGtag), otherwise pushes
// the GA4 ecommerce shape to the Google Tag Manager dataLayer. Does nothing on the server.
export const trackEvent = (event: GoogleAnalyticsEvent) => {
  if (typeof window === "undefined") {
    return;
  }

  const w = window as unknown as GoogleAnalyticsWindow;

  if (typeof w.gtag === "function") {
    w.gtag("event", event.name, event.params);

    return;
  }

  w.dataLayer = w.dataLayer ?? [];
  w.dataLayer.push({ ecommerce: null });
  w.dataLayer.push({ event: event.name, ecommerce: event.params });
};

// Reads the GA client and session ids from the _ga cookies, for the cart
// metadata the backend reads when it sends the purchase. getCookie can wrap
// Next's cookies().get(name)?.value or document.cookie.
export const getGoogleAnalyticsCartMetadata = (
  getCookie: (name: string) => string | undefined,
  measurementId: string,
): Record<string, string> => {
  // GA1.1.1234567890.1700000000 -> 1234567890.1700000000
  const clientId = getCookie("_ga")?.split(".").slice(-2).join(".");
  const session = getCookie(`_ga_${measurementId.replace(/^G-/, "")}`);
  // GS2.1.s1700000000$o3$g1... (current) or GS1.1.1700000000.3.1... (older)
  const sessionId = session?.startsWith("GS2.")
    ? session.match(/^GS2\.\d+\.s(\d+)/)?.[1]
    : session?.split(".")[2];

  return {
    ...(clientId ? { [GA_CLIENT_ID_METADATA_KEY]: clientId } : {}),
    ...(sessionId ? { [GA_SESSION_ID_METADATA_KEY]: sessionId } : {}),
  };
};
