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

    await service.sendEvents(payload("medusa.order_1"));
    expect(fetchMock).not.toHaveBeenCalled();

    await service.sendEvents(payload("123.456"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends fallback client ids by default", async () => {
    await serviceWith({}).sendEvents(payload("medusa.order_1"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
