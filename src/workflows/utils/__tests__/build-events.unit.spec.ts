import {
  buildMeasurementPayload,
  buildPurchaseEvent,
  buildRefundEvent,
  type TrackedOrder,
} from "../build-events";

const order: TrackedOrder = {
  id: "order_1",
  currency_code: "eur",
  total: 54.9,
  tax_total: 9.53,
  shipping_total: 4.95,
  discount_total: 5,
  customer_id: "cus_1",
  metadata: { ga_client_id: "123.456", ga_session_id: "1700000000" },
  items: [
    {
      id: "ordli_1",
      title: "Medium",
      product_id: "prod_1",
      variant_id: "variant_1",
      variant_sku: "SKU-1",
      product_title: "Shirt",
      variant_title: "Medium",
      product_collection: "Summer",
      unit_price: 25,
      quantity: 2,
      discount_total: 5,
      adjustments: [{ code: "SUMMER10" }],
    },
    {
      id: "ordli_2",
      title: "Socks",
      product_id: "prod_2",
      variant_id: "variant_2",
      unit_price: "4.95",
      quantity: 1,
    },
  ],
};

describe("buildPurchaseEvent", () => {
  it("maps the order to a GA4 purchase", () => {
    expect(buildPurchaseEvent(order)).toEqual({
      name: "purchase",
      params: {
        transaction_id: "order_1",
        currency: "EUR",
        value: 54.9,
        tax: 9.53,
        shipping: 4.95,
        coupon: "SUMMER10",
        items: [
          {
            item_id: "SKU-1",
            item_name: "Shirt",
            item_variant: "Medium",
            item_category: "Summer",
            coupon: "SUMMER10",
            discount: 2.5,
            price: 22.5,
            quantity: 2,
          },
          {
            item_id: "variant_2",
            item_name: "Socks",
            price: 4.95,
            quantity: 1,
          },
        ],
      },
    });
  });
});

describe("buildRefundEvent", () => {
  it("refunds the whole transaction", () => {
    expect(buildRefundEvent(order)).toEqual({
      name: "refund",
      params: { transaction_id: "order_1", currency: "EUR", value: 54.9 },
    });
  });
});

describe("buildMeasurementPayload", () => {
  it("uses the GA client and session saved on the cart", () => {
    const payload = buildMeasurementPayload(order, [buildRefundEvent(order)]);

    expect(payload.client_id).toBe("123.456");
    expect(payload.user_id).toBe("cus_1");
    expect(payload.events[0].params).toMatchObject({
      session_id: "1700000000",
      engagement_time_msec: 1,
    });
  });

  it("falls back to an order-based client id", () => {
    const payload = buildMeasurementPayload(
      { ...order, metadata: null, customer_id: null },
      [buildRefundEvent(order)],
    );

    expect(payload.client_id).toBe("medusa.order_1");
    expect(payload.user_id).toBeUndefined();
    expect(payload.events[0].params.session_id).toBeUndefined();
  });
});
