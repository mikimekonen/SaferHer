# SafeHer Ethiopia — Stage 2 Mobile Application (Reserved)

This directory is reserved for the **Stage 2 React Native (Android & iOS)** application.

Stage 2 will reuse:
- The versioned NestJS REST API (`/api/v1/*`) from `apps/api` using `X-Client-Platform: mobile` Bearer token authentication (`expo-secure-store`).
- Domain enums, validation helpers, and API contracts from `packages/shared`.
- Multilingual translation catalogs (English, Amharic, Afaan Oromo) from `packages/i18n`.

Native OS background location permissions, push notifications (FCM/APNs), and offline SMS/connectivity handling must be validated independently on physical Android and iOS devices during Stage 2.
