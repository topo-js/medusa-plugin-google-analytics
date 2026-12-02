# @topo-js/medusa-plugin-google-analytics

Google Analytics 4 for [Medusa](https://medusajs.com) 2.23+, server-side. Orders reach GA4 through the [Measurement Protocol](https://developers.google.com/analytics/devguides/collection/protocol/ga4) from the backend, so ad blockers and closed tabs on the thank-you page never lose a sale.

| Medusa event       | GA4 event                                                        |
| ------------------ | ---------------------------------------------------------------- |
| `order.placed`     | `purchase` (items, tax, shipping, coupons)                       |
| `payment.refunded` | `refund` of the amount refunded (admin refunds, returns)         |
| `order.canceled`   | `refund` of what is left: the total minus the refunds already sent |

`transaction_id` is the Medusa order id, so GA4 drops duplicates if a storefront tag sends the same purchase. Events carry the time of the order or the refund (`timestamp_micros`, when under GA4's 72-hour limit), so a delayed send still lands in the right session and day.

A failed request to GA4 is retried 5 times, a minute apart, by Medusa's workflow engine (use the Redis engine in production so retries survive restarts).

The plugin records what it sent in the order's `metadata.google_analytics` (`purchase`, `refund_ids`, `canceled`), so a refund is sent once, and refunds of orders whose purchase GA4 never received (placed before installing the plugin, or not sent) are skipped.

For the browsing events (`view_item`, `add_to_cart`, `begin_checkout`...) the plugin ships a [storefront helper](#storefront-helper) that maps Medusa products and carts to the same GA4 items.

## Install

```bash
npm install @topo-js/medusa-plugin-google-analytics
```

```ts
// medusa-config.ts
module.exports = defineConfig({
  // ...
  plugins: [
    {
      resolve: "@topo-js/medusa-plugin-google-analytics",
      options: {
        measurementId: process.env.GA_MEASUREMENT_ID,
        apiSecret: process.env.GA_API_SECRET,
      },
    },
  ],
});
```

No migrations: the plugin has no tables.

## Options

| Option          | Default                            | Notes                                                                                           |
| --------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `measurementId` |                                    | GA4 > Admin > Data streams > your web stream > Measurement ID (`G-XXXXXXX`)                     |
| `apiSecret`     |                                    | Same stream > Measurement Protocol API secrets > Create                                         |
| `debug`         | `false`                            | Sends to the validation endpoint and logs Google's messages. Nothing is recorded in reports     |
| `sendUserId`    | `false`                            | Sends the Medusa customer id as `user_id` (cross-device reporting; cover it in your privacy policy) |
| `endpoint`      | `https://www.google-analytics.com` | `https://region1.google-analytics.com` collects in the EU                                       |
| `requireClientId` | `false`                          | Sends only orders that carry the shopper's GA client id (see below). Orders of shoppers who rejected analytics cookies, or placed without a browser, are not sent |
| `timeoutMs`     | `10000`                            | Aborts a Measurement Protocol request that takes longer                                         |

Without `measurementId` or `apiSecret` the plugin logs a warning at startup and sends nothing, so development and test environments need no keys.

## Attribute orders to the shopper's visit

GA4 ties a server-side event to a visit through the browser's GA client id (the `_ga` cookie) and session id (the `_ga_<STREAM>` cookie). The storefront saves them on the cart before completing it; Medusa copies cart metadata to the order:

| Cart metadata key | Value                                                       |
| ----------------- | ----------------------------------------------------------- |
| `ga_client_id`    | `_ga` = `GA1.1.1234567890.1700000000` → `1234567890.1700000000` |
| `ga_session_id`   | `_ga_XXXXXXX` = `GS2.1.s1700000000$o3...` → `1700000000`       |

Next.js storefront example, in the server action that places the order, with the [storefront helper](#storefront-helper):

```ts
import { cookies } from "next/headers";
import { getGoogleAnalyticsCartMetadata } from "@topo-js/medusa-plugin-google-analytics/storefront";

const store = await cookies();
const gaMetadata = getGoogleAnalyticsCartMetadata(
  (name) => store.get(name)?.value,
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID!,
);

await sdk.store.cart.update(
  cartId,
  { metadata: { ...cart.metadata, ...gaMetadata } },
  {},
  headers,
);
```

Without these keys GA4 still records the revenue, under a client id built from the order id, but with no source or campaign. With `requireClientId` those orders are not sent at all: when the storefront sets the GA cookies only after analytics consent, a missing client id means the shopper did not give it.

## Storefront helper

`@topo-js/medusa-plugin-google-analytics/storefront` builds GA4 ecommerce events from the store API's objects (`HttpTypes.StoreProduct`, `StoreProductVariant`, `StoreCartLineItem`, `StoreCart`) and sends them. It imports no backend code, so it is safe in a browser bundle, and it maps line items with the same function as the backend, so an item looks the same in `add_to_cart` and in the server's `purchase`.

| Builder                                                      | GA4 event          | Where                                    |
| ------------------------------------------------------------ | ------------------ | ---------------------------------------- |
| `buildViewItemEvent({ product, variant?, currencyCode })`    | `view_item`        | product page, and on variant change      |
| `buildViewItemListEvent({ products, currencyCode, listId?, listName? })` | `view_item_list` | category, collection, search, related |
| `buildAddToCartEvent({ product, variant, quantity?, currencyCode })` or `({ lineItem, quantity?, currencyCode })` | `add_to_cart` | after the add succeeds; with `lineItem`, the cart line the add created or raised and the units added |
| `buildRemoveFromCartEvent({ lineItem, quantity?, currencyCode })` | `remove_from_cart` | line deleted (whole quantity) or lowered (pass the difference) |
| `buildViewCartEvent(cart)`                                   | `view_cart`        | cart page                                |
| `buildBeginCheckoutEvent(cart)`                              | `begin_checkout`   | checkout opens                           |
| `buildAddShippingInfoEvent(cart, shippingTier?)`             | `add_shipping_info`| shipping method saved (tier defaults to its name) |
| `buildAddPaymentInfoEvent(cart, paymentType?)`               | `add_payment_info` | payment method chosen                    |

`trackEvent(event)` sends with `gtag` when the page defines it, and otherwise pushes `{ event, ecommerce }` to the Google Tag Manager `dataLayer`. It does nothing on the server. Don't send `purchase` from the browser: the backend does.

With gtag.js, call `initGtag("G-XXXXXXX")` before the first `trackEvent` (and load `https://www.googletagmanager.com/gtag/js?id=G-XXXXXXX`). It is the standard gtag snippet: it defines `gtag` and queues the config, so events tracked before gtag.js has loaded wait for it. Without it, a tag loaded late (after cookie consent, `next/script`, `@next/third-parties`) leaves `gtag` undefined during hydration, and the events of that moment take the Tag Manager path, which gtag.js ignores.

`variant.calculated_price` must be in the product query (the starter's `+variants.calculated_price` field) for prices; a product without a variant uses its first variant.

```tsx
"use client";

import { useEffect } from "react";
import type { HttpTypes } from "@medusajs/types";
import {
  buildAddToCartEvent,
  buildViewItemEvent,
  trackEvent,
} from "@topo-js/medusa-plugin-google-analytics/storefront";

export function useTrackViewItem(
  product: HttpTypes.StoreProduct,
  variant: HttpTypes.StoreProductVariant | undefined,
  region: HttpTypes.StoreRegion,
) {
  useEffect(() => {
    trackEvent(
      buildViewItemEvent({ product, variant, currencyCode: region.currency_code }),
    );
  }, [product.id, variant?.id]);
}

// In the add-to-cart button, once addToCart resolves:
trackEvent(
  buildAddToCartEvent({ product, variant, quantity, currencyCode: region.currency_code }),
);
```

Load the tag itself with Google Tag Manager, or with gtag.js after `initGtag`, for example:

```tsx
"use client";

import Script from "next/script";
import { initGtag } from "@topo-js/medusa-plugin-google-analytics/storefront";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID!;

export function GoogleAnalytics() {
  return (
    <Script
      src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
      onReady={() => initGtag(GA_ID)}
    />
  );
}

// And before tracking: initGtag(GA_ID); trackEvent(event);
```

`@next/third-parties/google` runs its own `gtag("config")`, so don't combine it with `initGtag`.

## Workflows

Import from `@topo-js/medusa-plugin-google-analytics/workflows`:

| Workflow                     | Input    | Sends                       |
| ---------------------------- | -------- | --------------------------- |
| `trackOrderPlacedWorkflow`   | `{ id }` (order) | `purchase`                  |
| `trackOrderRefundedWorkflow` | `{ id }` (order) | `refund` of the order's refunds not sent yet |
| `trackOrderCanceledWorkflow` | `{ id }` (order) | `refund` of what is left of the order |
| `sendGoogleAnalyticsEventsStep` | a Measurement Protocol payload | any events, for your own workflows |

The builders (`buildPurchaseEvent`, `buildRefundEvent`, `buildPendingRefund`, `buildCancelRefund`, `buildMeasurementPayload`) are exported too.

### Send your own events

```ts
import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { sendGoogleAnalyticsEventsStep } from "@topo-js/medusa-plugin-google-analytics/workflows";

export const trackSignUpWorkflow = createWorkflow(
  "track-sign-up",
  (input: { customer_id: string }) => {
    sendGoogleAnalyticsEventsStep({
      client_id: `medusa.${input.customer_id}`,
      user_id: input.customer_id,
      events: [{ name: "sign_up", params: { method: "email" } }],
    });

    return new WorkflowResponse(undefined);
  },
);
```

Or resolve the module service anywhere: `container.resolve("googleAnalytics").sendEvents(payload)`.

## Development

```bash
npm run build       # medusa plugin:build
npm run lint
npm run test:unit   # event builders and storefront helper
```

## License

MIT
