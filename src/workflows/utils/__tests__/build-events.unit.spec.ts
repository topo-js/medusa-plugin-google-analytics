import {
  buildCancelRefund,
  buildMeasurementPayload,
  buildPendingRefund,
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

describe("buildMeasurementPayload timestamps", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");

  it("dates the events when they happened", () => {
    const payload = buildMeasurementPayload(
      order,
      [buildRefundEvent(order)],
      "2026-12-02T10:00:00Z",
      now,
    );

    expect(payload.timestamp_micros).toBe(
      Date.parse("2026-12-02T10:00:00Z") * 1000,
    );
  });

  it("leaves out dates GA4 would reject", () => {
    const old = buildMeasurementPayload(
      order,
      [],
      "2026-11-28T12:00:00Z",
      now,
    );
    const future = buildMeasurementPayload(
      order,
      [],
      "2026-12-02T13:00:00Z",
      now,
    );

    expect(old.timestamp_micros).toBeUndefined();
    expect(future.timestamp_micros).toBeUndefined();
  });
});

describe("refunds", () => {
  const refunded = (
    state: Record<string, unknown>,
    refunds: { id: string; amount: number; created_at?: string }[],
  ): TrackedOrder => ({
    ...order,
    canceled_at: "2026-12-02T11:00:00Z",
    metadata: { ga_client_id: "123.456", google_analytics: state },
    payment_collections: [{ payments: [{ refunds }] }],
  });

  it("sends the refunds not sent yet and records them", () => {
    const refund = buildPendingRefund(
      refunded({ purchase: true, refund_ids: ["ref_1"] }, [
        { id: "ref_1", amount: 10, created_at: "2026-12-01T10:00:00Z" },
        { id: "ref_2", amount: 4.95, created_at: "2026-12-02T10:00:00Z" },
        { id: "ref_3", amount: 5, created_at: "2026-12-02T09:00:00Z" },
      ]),
    );

    expect(refund.events).toEqual([buildRefundEvent(order, 9.95)]);
    expect(refund.metadata).toEqual({
      ga_client_id: "123.456",
      google_analytics: {
        purchase: true,
        refund_ids: ["ref_1", "ref_2", "ref_3"],
      },
    });
    expect(refund.occurredAt).toEqual(new Date("2026-12-02T10:00:00Z"));
  });

  it("sends nothing when every refund was sent", () => {
    expect(
      buildPendingRefund(
        refunded({ purchase: true, refund_ids: ["ref_1"] }, [
          { id: "ref_1", amount: 10 },
        ]),
      ).events,
    ).toEqual([]);
  });

  it("skips orders whose purchase GA4 never got", () => {
    const refunds = [{ id: "ref_1", amount: 10 }];

    expect(buildPendingRefund(refunded({}, refunds)).events).toEqual([]);
    expect(buildCancelRefund(refunded({}, refunds)).events).toEqual([]);
  });

  it("cancels what is left after the refunds already sent", () => {
    const refund = buildCancelRefund(
      refunded({ purchase: true, refund_ids: ["ref_1"] }, [
        { id: "ref_1", amount: 10 },
        // The cancellation's own refund: no payment.refunded, not sent.
        { id: "ref_2", amount: 44.9 },
      ]),
    );

    expect(refund.events).toEqual([buildRefundEvent(order, 44.9)]);
    expect(refund.metadata.google_analytics).toEqual({
      purchase: true,
      refund_ids: ["ref_1"],
      canceled: true,
    });
    expect(refund.occurredAt).toEqual(new Date("2026-12-02T11:00:00Z"));
  });

  it("cancels once", () => {
    expect(
      buildCancelRefund(refunded({ purchase: true, canceled: true }, []))
        .events,
    ).toEqual([]);
  });

  it("sends no partial refund after the cancellation", () => {
    expect(
      buildPendingRefund(
        refunded({ purchase: true, canceled: true }, [
          { id: "ref_9", amount: 54.9 },
        ]),
      ).events,
    ).toEqual([]);
  });
});
