# AGENTS.md

`@topo-js/medusa-plugin-google-analytics`: a Medusa 2 plugin that sends GA4 ecommerce events server-side through the Measurement Protocol (`purchase` on `order.placed`, `refund` on `order.canceled`), plus a browser-safe storefront helper (`@topo-js/medusa-plugin-google-analytics/storefront`). Published to npm under the MIT licence.

## Commands

| Command                             | What                                                                 |
| ----------------------------------- | -------------------------------------------------------------------- |
| `npm run build`                     | `medusa plugin:build` into `.medusa/server`                          |
| `npm run lint` / `npm run lint:fix` | ESLint with `@topo-js/eslint-config/medusa`                          |
| `npm run typecheck`                 | `tsc --noEmit`                                                       |
| `npm run test:unit`                 | Jest unit tests in `src/**/__tests__/**/*.unit.spec.ts`              |

## Directory Structure

| Path                              | What                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/modules/google-analytics`    | `googleAnalytics` module: service that posts to the Measurement Protocol, plugin options   |
| `src/subscribers`                 | `order.placed`, `payment.refunded` and `order.canceled` subscribers                                            |
| `src/workflows`                   | `trackOrderPlacedWorkflow`, `trackOrderCanceledWorkflow`, `sendGoogleAnalyticsEventsStep`; event builders in `utils/` |
| `src/utils/google-analytics-items.ts` | line item to GA4 item mapping shared by the backend and the storefront helper          |
| `src/storefront`                  | storefront entry (`./storefront` export): event builders, `trackEvent`, cookie reader      |
| `src/admin`                       | no admin extensions; the folder must exist or `medusa plugin:build` fails                  |

## Conventions

- `src/storefront` and `src/utils` ship to browsers: never import `@medusajs/framework`, `@medusajs/medusa` or other backend code there at runtime (type-only imports are fine).
- Keep unit tests in `__tests__` folders next to the code they test.

## Off-Limits

- `.medusa/` is build output; never edit it.
