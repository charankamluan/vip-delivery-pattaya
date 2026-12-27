# VIP Pattaya Delivery

Private personal shopping and delivery service for Pattaya, Thailand.

## Development branch

Work in progress lives on `supabase-integration`. The `main` branch is kept unchanged until the user approves release.

## Supabase setup

The browser app uses only the public project URL and publishable key:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Copy `.env.example` to `.env` for local development. The `.env` file contains public project values only. Never put a Supabase secret/service-role key in a Vite variable or browser bundle.

## Backend function

The customer order API and private tracking endpoint are implemented in:

`supabase/functions/vip-delivery-api/index.ts`

Before public use, deploy this function to the linked Supabase project with JWT verification disabled at the gateway because guest customers must be able to submit orders and use tracking links. The function itself verifies the driver's bearer token and checks the trusted `app_metadata.role=driver` claim for all driver-only actions.

The deployed function uses Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY` environment secret. It must never be copied into this repository or the browser app.

## Customer workflow

1. Customer submits a guest order.
2. Server calculates the shopping fee (first shop ฿100, each extra shop ฿70) and delivery fee (standard zones ฿100, East Pattaya ฿150).
3. Server creates an unguessable private tracking token and stores only its SHA-256 hash.
4. Driver reviews and accepts or declines.
5. Driver manually verifies payment before marking it received.
6. Driver completes shopping and starts delivery.
7. Driver phone shares GPS while the dashboard is open. Customer tracking page refreshes status and position.
8. When GPS is within 1 km of the destination, the server records the arrival alert timestamp once. The customer tracking page shows an alert.

## Important operational notes

- No payment gateway or PromptPay verification is connected. The driver must verify payment manually.
- Browser GPS requires HTTPS and permission. Mobile browsers may suspend location updates when the tab is backgrounded or the phone is locked.
- The customer tracking page must remain open to display the 1 km alert; push/SMS/WhatsApp notifications are not connected.
- OpenStreetMap tiles are used for map display. Respect the tile service's usage policy.
- Test the complete workflow on a staging URL before deploying to the live domain.
