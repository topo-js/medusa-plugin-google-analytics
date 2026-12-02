import GoogleAnalyticsModuleService from "../service";
import type { GoogleAnalyticsModuleOptions } from "../types";

const logger = { warn: jest.fn(), info: jest.fn() };

const serviceWith = (options: GoogleAnalyticsModuleOptions) =>
  new GoogleAnalyticsModuleService({ logger } as never, {
    measurementId: "G-TEST",
    apiSecret: "secret",
    ...options,
  });

const payload = (clientId: string) => ({
  client_id: clientId,
  events: [{ name: "purchase", params: { transaction_id: "order_1" } }],
});

describe("GoogleAnalyticsModuleService.sendEvents", () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("aborts the request after timeoutMs", async () => {
    const timeout = jest.spyOn(AbortSignal, "timeout");

    await serviceWith({ timeoutMs: 2500 }).sendEvents(payload("123.456"));

    expect(timeout).toHaveBeenCalledWith(2500);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("drops fallback client ids with requireClientId", async () => {
    const service = serviceWith({ requireClientId: true });

    expect(await service.sendEvents(payload("medusa.order_1"))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    expect(await service.sendEvents(payload("123.456"))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports nothing sent without keys or events", async () => {
    expect(
      await serviceWith({ apiSecret: "" }).sendEvents(payload("123.456")),
    ).toBe(false);
    expect(
      await serviceWith({}).sendEvents({ client_id: "123.456", events: [] }),
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws when GA4 answers with an error, so the step retries", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, statusText: "Error" });

    await expect(
      serviceWith({}).sendEvents(payload("123.456")),
    ).rejects.toThrow("500");
  });

  it("sends fallback client ids by default", async () => {
    await serviceWith({}).sendEvents(payload("medusa.order_1"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
