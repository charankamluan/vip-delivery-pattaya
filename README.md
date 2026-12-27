# VIP Delivery Pattaya — prototype v0.1

A responsive React + Vite prototype for a one-driver private shopping and delivery service in Pattaya.

## Run locally

1. Install Node.js (LTS) if it is not installed.
2. Open a terminal in this folder.
3. Run:

```bash
npm install
npm run dev
```

4. Open the local URL printed by Vite (normally http://localhost:5173).

To create a production build:

```bash
npm run build
```

## Included in this prototype

- Customer order form; guest checkout (no customer account)
- Multiple shops and product types
- Shopping fee calculation:
  - First shop: ฿100
  - Each additional shop: ฿70
  - First 10 different product types included
  - Each additional block of up to 5 product types: ฿30
- Delivery fee preview by selected road-distance band:
  - 0–3 km ฿60; 3–5 km ฿80; 5–8 km ฿100; 8–12 km ฿130; 12–15 km ฿160
  - East Pattaya selected coverage: +฿30
- Estimated product cost and estimated total
- Interactive shop and customer delivery map pins using Leaflet + OpenStreetMap
- Search for a shop/address, click the map or drag pins; coordinates are included in the local order record
- Parcel size selection and driver approval flag
- Basic driver dashboard with editable order statuses
- Responsive Thai-inspired emerald, ivory and gold visual design

## Important: prototype limitations

This is a front-end prototype only. It does not collect real payments, persist orders between sessions, calculate real road distances, enforce geographic polygons, or transmit live GPS. Map pins are interactive in this prototype, but order storage is local to the browser session. The order form still uses a demo distance selector and broad area selector. Do not publish it as a live ordering/payment service yet.

## Next implementation stage

1. Supabase project: database, secure admin authentication, order persistence and real-time order updates.
2. Exact Pattaya coverage polygons and Google Maps route-distance calculation.
3. Thai payment provider / PromptPay dynamic QR with server-side payment verification. Never treat an uploaded slip as verified payment.
4. Driver GPS sharing and customer tracking link, with location shared only during active deliveries. Background tracking reliability on mobile browsers must be tested; a dedicated driver app may be needed for dependable background location.
5. Notifications, refunds and production security review.

## Configuration still needed

- Driver's actual starting location (used for route pricing)
- Exact service boundary, especially the excluded outer East Pattaya edge
- PromptPay / payment provider merchant setup
- Google Maps API key and billing setup
- Supabase project credentials
- Confirmed Honda Click 125 and cargo/rack safe carrying limits

## Map notes

The prototype uses Leaflet with OpenStreetMap map tiles and the public Nominatim search endpoint. These public services are subject to their usage policies and fair-use limits; they are suitable for development and light testing, not guaranteed commercial production capacity. Before launch, choose a tile/geocoding provider whose terms and capacity fit expected traffic. Map pins do not yet calculate driving routes or automatically validate the service boundary.


## Current business rules (prototype)
- Customers may submit requests at any time (24/7); driver approval is manual.
- Only one accepted/in-progress delivery may be active at once.
- Fixed delivery fee: ฿100 in North, Central, South Pattaya, Naklua, Pratumnak and Jomtien; ฿150 in East Pattaya.
- Additional shop charges are handled separately from the delivery fee.
- The current order and dashboard data is still local demo state; production shared storage, authentication, notifications and payment verification must be connected before launch.

## Driver dashboard order maps

The driver dashboard now renders an OpenStreetMap preview for each order that contains saved shop and delivery coordinates. Red markers identify shop locations; the blue marker identifies the customer's delivery location. Select a marker to see its label and coordinates. Orders created before map pins were added (or demo orders without coordinates) show a notice instead.

This is an order-location map, not live driver GPS tracking. Live driver location sharing still requires browser/device geolocation plus a shared backend and customer-facing tracking updates.
