import { buildPurchaseEvent } from "../../workflows/utils/build-events";
import {
  buildAddShippingInfoEvent,
  buildAddToCartEvent,
  buildBeginCheckoutEvent,
  buildRemoveFromCartEvent,
  buildViewItemEvent,
  buildViewItemListEvent,
  getGoogleAnalyticsCartMetadata,
  type GoogleAnalyticsCart,
  type GoogleAnalyticsProduct,
  initGtag,
  trackEvent,
} from "..";

const variant = {
  id: "variant_1",
  sku: "SKU-1",
  title: "Medium",
  calculated_price: { calculated_amount: 22.5, original_amount: 25 },
};

const product: GoogleAnalyticsProduct = {
  id: "prod_1",
  title: "Shirt",
  collection: { title: "Summer" },
  type: { value: "Tops" },
  variants: [variant],
};

const lineItem = {
  id: "cali_1",
  title: "Medium",
  product_id: "prod_1",
  variant_id: "variant_1",
  variant_sku: "SKU-1",
  product_title: "Shirt",
  variant_title: "Medium",
  product_collection: "Summer",
  product_type: "Tops",
  unit_price: 25,
  quantity: 2,
  discount_total: 5,
  adjustments: [{ code: "SUMMER10" }],
};

const cart: GoogleAnalyticsCart = {
  currency_code: "eur",
  items: [lineItem],
  shipping_methods: [{ name: "Standard" }],
  promotions: [{ code: "SUMMER10" }],
};

describe("storefront events", () => {
  it("builds view_item from a product and its variant", () => {
    expect(
      buildViewItemEvent({ product, variant, currencyCode: "eur" }),
    ).toEqual({
      name: "view_item",
      params: {
        currency: "EUR",
        value: 22.5,
        items: [
          {
            item_id: "SKU-1",
            item_name: "Shirt",
            item_variant: "Medium",
            item_category: "Summer",
            item_category2: "Tops",
            discount: 2.5,
            price: 22.5,
            quantity: 1,
          },
        ],
      },
    });
  });

  it("numbers the products of a list", () => {
    const event = buildViewItemListEvent({
      products: [product, { ...product, id: "prod_2", variants: [] }],
      currencyCode: "eur",
      listId: "related",
    });

    expect(event.params.item_list_id).toBe("related");
    expect(event.params.items?.map((item) => item.index)).toEqual([0, 1]);
    expect(event.params.items?.[1].item_id).toBe("prod_2");
  });

  it("values add_to_cart by quantity", () => {
    const event = buildAddToCartEvent({
      product,
      variant,
      quantity: 3,
      currencyCode: "eur",
    });

    expect(event.params.value).toBe(67.5);
    expect(event.params.items?.[0].quantity).toBe(3);
  });

  it("builds add_to_cart from the units added to a cart line", () => {
    const event = buildAddToCartEvent({
      lineItem,
      quantity: 1,
      currencyCode: "eur",
    });

    expect(event.name).toBe("add_to_cart");
    expect(event.params.value).toBe(22.5);
    expect(event.params.items).toEqual(
      buildRemoveFromCartEvent({ lineItem, quantity: 1, currencyCode: "eur" })
        .params.items,
    );
  });

  it("removes part of a line at its discounted price", () => {
    const event = buildRemoveFromCartEvent({
      lineItem,
      quantity: 1,
      currencyCode: "eur",
    });

    expect(event.params.value).toBe(22.5);
    expect(event.params.items?.[0]).toMatchObject({ price: 22.5, quantity: 1 });
  });

  it("maps cart items like the backend's purchase", () => {
    const checkout = buildBeginCheckoutEvent(cart);
    const purchase = buildPurchaseEvent({
      id: "order_1",
      currency_code: "eur",
      total: 49.95,
      items: [lineItem],
    });

    expect(checkout.params).toMatchObject({
      currency: "EUR",
      value: 45,
      coupon: "SUMMER10",
    });
    expect(checkout.params.items).toEqual(purchase.params.items);
  });

  it("uses the shipping method as shipping_tier", () => {
    expect(buildAddShippingInfoEvent(cart).params.shipping_tier).toBe(
      "Standard",
    );
  });
});

describe("trackEvent", () => {
  const event = buildViewItemEvent({ product, variant, currencyCode: "eur" });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("does nothing on the server", () => {
    expect(() => trackEvent(event)).not.toThrow();
  });

  it("calls gtag when the page loads it", () => {
    const gtag = jest.fn();

    (globalThis as { window?: unknown }).window = { gtag };
    trackEvent(event);

    expect(gtag).toHaveBeenCalledWith("event", "view_item", event.params);
  });

  it("pushes to the Tag Manager dataLayer otherwise", () => {
    const w: { dataLayer?: unknown[] } = {};

    (globalThis as { window?: unknown }).window = w;
    trackEvent(event);

    expect(w.dataLayer).toEqual([
      { ecommerce: null },
      { event: "view_item", ecommerce: event.params },
    ]);
  });
});

describe("initGtag", () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("queues the config ahead of events tracked before gtag.js loads", () => {
    const w: { dataLayer?: IArguments[]; gtag?: unknown } = {};

    (globalThis as { window?: unknown }).window = w;
    initGtag("G-TEST");
    initGtag("G-TEST");
    trackEvent(buildViewItemEvent({ product, variant, currencyCode: "eur" }));

    expect(w.dataLayer?.map((args) => Array.from(args)[0])).toEqual([
      "js",
      "config",
      "event",
    ]);
    expect(Array.from(w.dataLayer![1])).toEqual(["config", "G-TEST"]);
  });

  it("keeps a gtag the page already defines", () => {
    const gtag = jest.fn();

    (globalThis as { window?: unknown }).window = { gtag };
    initGtag("G-TEST");

    expect(gtag).not.toHaveBeenCalled();
  });
});

describe("getGoogleAnalyticsCartMetadata", () => {
  const read = (cookies: Record<string, string>) => (name: string) =>
    cookies[name];

  it("reads current GS2 session cookies", () => {
    expect(
      getGoogleAnalyticsCartMetadata(
        read({
          _ga: "GA1.1.1234567890.1700000000",
          _ga_ABC123: "GS2.1.s1700000123$o3$g1$t1700000200$j60$l0$h0",
        }),
        "G-ABC123",
      ),
    ).toEqual({
      ga_client_id: "1234567890.1700000000",
      ga_session_id: "1700000123",
    });
  });

  it("reads older GS1 session cookies", () => {
    expect(
      getGoogleAnalyticsCartMetadata(
        read({ _ga_ABC123: "GS1.1.1700000123.3.1.1700000200.0.0.0" }),
        "G-ABC123",
      ),
    ).toEqual({ ga_session_id: "1700000123" });
  });

  it("returns nothing without cookies", () => {
    expect(getGoogleAnalyticsCartMetadata(read({}), "G-ABC123")).toEqual({});
  });
});
