import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function sendCustomerEmail(to: string | null | undefined, subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM_EMAIL");
  if (!to || !key || !from) return;
  try {
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [to], subject, html }) });
    if (!response.ok) console.error("Customer email failed:", response.status, await response.text());
  } catch (error) { console.error("Customer email error:", error); }
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function distanceMetres(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = (n: number) => n * Math.PI / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
async function requireDriver(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Driver sign-in required.");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user || data.user.app_metadata?.role !== "driver") throw new Error("Driver access denied.");
  return data.user;
}
const activeStatuses = ["awaiting_payment", "payment_received", "order_confirmed", "shopping_in_progress", "shopping_completed", "on_the_way_to_customer"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required." }, 405);
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "create-order") {
      const c = body.customer || {};
      const shops = Array.isArray(body.shops) ? body.shops : [];
      const zone = String(body.deliveryZone || "");
      const allowedZones = ["central", "north", "naklua", "south", "pratumnak", "jomtien", "east"];
      if (!c.name?.trim() || !c.phone?.trim() || !c.address?.trim()) return json({ error: "Please complete your name, phone and delivery address." }, 400);
      if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email).trim())) return json({ error: "Please enter a valid email address." }, 400);
      if (!allowedZones.includes(zone)) return json({ error: "Invalid delivery area." }, 400);
      if (!Number.isFinite(Number(body.deliveryLatitude)) || !Number.isFinite(Number(body.deliveryLongitude))) return json({ error: "A delivery map pin is required." }, 400);
      if (!shops.length || shops.length > 10) return json({ error: "Add between 1 and 10 shops." }, 400);
      const cleanShops = shops.map((s: any) => ({
        name: String(s.name || "").trim().slice(0, 120),
        latitude: Number(s.latitude), longitude: Number(s.longitude),
        items: Array.isArray(s.items) ? s.items.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 50) : [],
      }));
      if (cleanShops.some((s: any) => !s.name || !s.items.length || !Number.isFinite(s.latitude) || !Number.isFinite(s.longitude))) return json({ error: "Each shop needs a name, map pin and at least one product." }, 400);
      const productCost = Number(body.estimatedProductCost);
      if (!Number.isFinite(productCost) || productCost < 1 || productCost > 100000) return json({ error: "Enter a valid estimated product cost." }, 400);
      const shoppingFee = 100 + (cleanShops.length - 1) * 70;
      const deliveryFee = zone === "east" ? 150 : 100;
      const token = randomToken();
      const orderRef = "VIP-" + crypto.randomUUID().slice(0, 8).toUpperCase();
      const { data: order, error: orderError } = await admin.from("orders").insert({
        order_ref: orderRef, customer_name: String(c.name).trim().slice(0, 120),
        customer_email: c.email ? String(c.email).trim().toLowerCase().slice(0, 254) : null,
        customer_phone: String(c.phone).trim().slice(0, 60), delivery_address: String(c.address).trim().slice(0, 1000),
        delivery_zone: zone, delivery_latitude: Number(body.deliveryLatitude), delivery_longitude: Number(body.deliveryLongitude),
        estimated_product_cost: productCost, shopping_fee: shoppingFee, delivery_fee: deliveryFee,
        estimated_total: productCost + shoppingFee + deliveryFee, parcel_type: ["shopping","small","medium","large"].includes(body.parcelType) ? body.parcelType : "shopping",
        oversized: Boolean(body.oversized), instructions: String(body.instructions || "").slice(0, 2000),
        status: "awaiting_driver_approval", payment_status: "not_paid",
        tracking_token_hash: await sha256(token), tracking_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      }).select("id,order_ref,status,estimated_product_cost,shopping_fee,delivery_fee,estimated_total").single();
      if (orderError || !order) throw orderError || new Error("Could not create order.");
      const shopRows = cleanShops.map((s: any, i: number) => ({ order_id: order.id, shop_number: i + 1, shop_name: s.name, latitude: s.latitude, longitude: s.longitude }));
      const { data: savedShops, error: shopError } = await admin.from("order_shops").insert(shopRows).select("id,shop_number");
      if (shopError || !savedShops) {
        await admin.from("orders").delete().eq("id", order.id);
        throw shopError || new Error("Could not save shop locations.");
      }
      const itemRows = savedShops.flatMap((s: any, i: number) => cleanShops[i].items.map((description: string, n: number) => ({ shop_id: s.id, item_number: n + 1, item_description: description })));
      const { error: itemError } = await admin.from("order_items").insert(itemRows);
      if (itemError) {
        await admin.from("orders").delete().eq("id", order.id);
        throw itemError;
      }
      const siteUrl = /^https:\/\//.test(String(body.siteUrl || "")) ? String(body.siteUrl).replace(/\/$/, "") : "https://www.pattayavipdelivery.online";
      const trackingUrl = siteUrl + "/?track=" + token;
      await sendCustomerEmail(String(c.email).trim(), "Order received: " + orderRef,
        "<div style=\"font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#20242b\"><h2>VIP Pattaya Delivery</h2><p>Hello " + String(c.name).replace(/[&<>]/g, "") + ",</p><p>We have received your order request.</p><h3>Order " + orderRef + "</h3><p>Status: Awaiting driver approval</p><p>Estimated total: ฿" + Number(order.estimated_total).toLocaleString("en-US") + "</p><p>We will email you when the driver updates your order.</p><p><a href=\"" + trackingUrl + "\">Follow your order</a></p><p>No payment has been taken. Please wait for driver approval before paying.</p></div>");
      return json({ order, trackingToken: token, emailConfigured: Boolean(Deno.env.get("RESEND_API_KEY") && Deno.env.get("RESEND_FROM_EMAIL")) });
    }

    if (action === "track") {
      const token = String(body.token || "");
      if (!/^[a-f0-9]{64}$/.test(token)) return json({ error: "Invalid tracking link." }, 400);
      const { data: order, error } = await admin.from("orders").select("id,order_ref,status,payment_status,delivery_zone,delivery_address,delivery_latitude,delivery_longitude,estimated_product_cost,shopping_fee,delivery_fee,estimated_total,actual_product_cost,arrival_alert_sent_at,tracking_expires_at,delivered_at").eq("tracking_token_hash", await sha256(token)).maybeSingle();
      if (error || !order || !order.tracking_expires_at || new Date(order.tracking_expires_at).getTime() < Date.now()) return json({ error: "This tracking link is invalid or has expired." }, 404);
      const { data: location } = await admin.from("driver_locations").select("latitude,longitude,accuracy_m,heading_degrees,recorded_at").eq("order_id", order.id).maybeSingle();
      return json({ order: { ...order, id: undefined }, driverLocation: location || null });
    }

    const driver = await requireDriver(req);
    if (action === "driver-orders") {
      const { data: orders, error } = await admin.from("orders").select("*,order_shops(*,order_items(*)),driver_locations(*)").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return json({ orders: orders || [], driver: { email: driver.email } });
    }

    if (action === "driver-action") {
      const orderId = String(body.orderId || "");
      const operation = String(body.operation || "");
      const { data: order, error: readError } = await admin.from("orders").select("*").eq("id", orderId).single();
      if (readError || !order) return json({ error: "Order not found." }, 404);
      if (operation === "accept") {
        const { data: busy } = await admin.from("orders").select("id").in("status", activeStatuses).neq("id", orderId).limit(1);
        if (busy?.length) return json({ error: "You already have an active delivery. Finish it before accepting another." }, 409);
        const { error } = await admin.from("orders").update({ status: "awaiting_payment", payment_status: "awaiting_payment", accepted_at: new Date().toISOString() }).eq("id", orderId).eq("status", "awaiting_driver_approval");
        if (error) throw error;
      } else if (operation === "decline") {
        const { error } = await admin.from("orders").update({ status: "declined" }).eq("id", orderId).eq("status", "awaiting_driver_approval");
        if (error) throw error;
      } else if (operation === "mark-paid") {
        if (order.status !== "awaiting_payment") return json({ error: "This order is not awaiting payment." }, 409);
        const { error } = await admin.from("orders").update({ status: "payment_received", payment_status: "paid" }).eq("id", orderId);
        if (error) throw error;
      } else if (operation === "status") {
        const allowed = ["order_confirmed","shopping_in_progress","shopping_completed","on_the_way_to_customer","delivered","cancelled"];
        const next = String(body.status || "");
        if (!allowed.includes(next)) return json({ error: "Invalid status." }, 400);
        if (next === "on_the_way_to_customer" && order.payment_status !== "paid") return json({ error: "Mark payment received before starting delivery." }, 409);
        const patch: Record<string, unknown> = { status: next };
        if (next === "on_the_way_to_customer") patch.delivery_started_at = new Date().toISOString();
        if (next === "delivered") patch.delivered_at = new Date().toISOString();
        const { error } = await admin.from("orders").update(patch).eq("id", orderId);
        if (error) throw error;
        if (next === "delivered" || next === "cancelled") await admin.from("driver_locations").delete().eq("order_id", orderId);
      } else {
        return json({ error: "Unknown driver operation." }, 400);
      }
      const statusLabels: Record<string, string> = { accept: "Order accepted — awaiting payment", decline: "Order declined", "mark-paid": "Payment received", order_confirmed: "Order confirmed", shopping_in_progress: "Shopping in progress", shopping_completed: "Shopping completed", on_the_way_to_customer: "Driver on the way", delivered: "Delivered", cancelled: "Cancelled" };
      const updateLabel = operation === "status" ? statusLabels[String(body.status)] : statusLabels[operation];
      if (updateLabel && order.customer_email) await sendCustomerEmail(order.customer_email, "VIP Delivery update: " + order.order_ref, "<div style=\"font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#20242b\"><h2>VIP Pattaya Delivery</h2><p>Hello " + String(order.customer_name).replace(/[&<>]/g, "") + ",</p><p>Your order " + order.order_ref + " has been updated.</p><h3>" + updateLabel + "</h3><p>Thank you for using VIP Pattaya Delivery.</p></div>");
      return json({ success: true });
    }

    if (action === "driver-location") {
      const orderId = String(body.orderId || "");
      const lat = Number(body.latitude), lng = Number(body.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return json({ error: "Invalid GPS coordinates." }, 400);
      const { data: order, error } = await admin.from("orders").select("id,status,delivery_latitude,delivery_longitude,arrival_alert_sent_at").eq("id", orderId).single();
      if (error || !order || order.status !== "on_the_way_to_customer") return json({ error: "Start the delivery before sharing GPS." }, 409);
      const location = { order_id: orderId, latitude: lat, longitude: lng, accuracy_m: Number.isFinite(Number(body.accuracy)) ? Number(body.accuracy) : null, heading_degrees: Number.isFinite(Number(body.heading)) ? Number(body.heading) : null, speed_mps: Number.isFinite(Number(body.speed)) ? Number(body.speed) : null, recorded_at: new Date().toISOString() };
      const { error: locationError } = await admin.from("driver_locations").upsert(location, { onConflict: "order_id" });
      if (locationError) throw locationError;
      const metres = distanceMetres(lat, lng, Number(order.delivery_latitude), Number(order.delivery_longitude));
      let alertSent = Boolean(order.arrival_alert_sent_at);
      if (metres <= 1000 && !alertSent) {
        const { data: updated } = await admin.from("orders").update({ arrival_alert_sent_at: new Date().toISOString() }).eq("id", orderId).is("arrival_alert_sent_at", null).select("id").maybeSingle();
        alertSent = Boolean(updated);
      }
      return json({ success: true, distanceMetres: Math.round(metres), arrivalAlertSent: alertSent });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = message.includes("Driver") ? 401 : 500;
    return json({ error: message }, status);
  }
});
