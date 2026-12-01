# @topo-js/medusa-plugin-google-analytics

Google Analytics 4 for [Medusa](https://medusajs.com) 2.23+, server-side. Orders reach GA4 through the [Measurement Protocol](https://developers.google.com/analytics/devguides/collection/protocol/ga4) from the backend, so ad blockers and closed tabs on the thank-you page never lose a sale.

| Medusa event     | GA4 event                                  |
| ---------------- | ------------------------------------------ |
| `order.placed`   | `purchase` (items, tax, shipping, coupons) |
| `order.canceled` | `refund` of the whole transaction          |

`transaction_id` is the Medusa order id, so GA4 drops duplicates if a storefront tag sends the same purchase.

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

Without these keys GA4 still records the revenue, under a client id built from the order id, but with no source or campaign.

## Storefront helper

`@topo-js/medusa-plugin-google-analytics/storefront` builds GA4 ecommerce events from the store API's objects (`HttpTypes.StoreProduct`, `StoreProductVariant`, `StoreCartLineItem`, `StoreCart`) and sends them. It imports no backend code, so it is safe in a browser bundle, and it maps line items with the same function as the backend, so an item looks the same in `add_to_cart` and in the server's `purchase`.

| Builder                                                      | GA4 event          | Where                                    |
| ------------------------------------------------------------ | ------------------ | ---------------------------------------- |
| `buildViewItemEvent({ product, variant?, currencyCode })`    | `view_item`        | product page, and on variant change      |
| `buildViewItemListEvent({ products, currencyCode, listId?, listName? })` | `view_item_list` | category, collection, search, related |
| `buildAddToCartEvent({ product, variant, quantity?, currencyCode })` | `add_to_cart` | after the add succeeds                   |
| `buildRemoveFromCartEvent({ lineItem, quantity?, currencyCode })` | `remove_from_cart` | line deleted (whole quantity) or lowered (pass the difference) |
| `buildViewCartEvent(cart)`                                   | `view_cart`        | cart page                                |
| `buildBeginCheckoutEvent(cart)`                              | `begin_checkout`   | checkout opens                           |
| `buildAddShippingInfoEvent(cart, shippingTier?)`             | `add_shipping_info`| shipping method saved (tier defaults to its name) |
| `buildAddPaymentInfoEvent(cart, paymentType?)`               | `add_payment_info` | payment method chosen                    |

`trackEvent(event)` sends with `gtag` when the page loads gtag.js, and otherwise pushes `{ event, ecommerce }` to the Google Tag Manager `dataLayer`. It does nothing on the server. Don't send `purchase` from the browser: the backend does.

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

Load the tag itself as usual, for example with `@next/third-parties/google` (`<GoogleAnalytics gaId="G-XXXXXXX" />`) or Google Tag Manager.

## Workflows

Import from `@topo-js/medusa-plugin-google-analytics/workflows`:

| Workflow                     | Input    | Sends                       |
| ---------------------------- | -------- | --------------------------- |
| `trackOrderPlacedWorkflow`   | `{ id }` | `purchase`                  |
| `trackOrderCanceledWorkflow` | `{ id }` | `refund`                    |
| `sendGoogleAnalyticsEventsStep` | a Measurement Protocol payload | any events, for your own workflows |

The builders (`buildPurchaseEvent`, `buildRefundEvent`, `buildMeasurementPayload`) are exported too.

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
