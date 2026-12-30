import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./style.css";
import { deliveryApi, supabase, supabaseConfigured } from "./lib/supabase";

const CENTER = [12.9236, 100.8825];
const ZONES = [
  ["central","Central Pattaya"],["north","North Pattaya"],["naklua","Naklua"],
  ["south","South Pattaya"],["pratumnak","Pratumnak"],["jomtien","Jomtien"],["east","East Pattaya"]
];
const STATUSES = {
  awaiting_driver_approval:"Awaiting driver approval", awaiting_payment:"Awaiting payment",
  payment_received:"Payment received", order_confirmed:"Order confirmed",
  shopping_in_progress:"Shopping in progress", shopping_completed:"Shopping completed",
  on_the_way_to_customer:"On the way to customer", delivered:"Delivered",
  declined:"Declined", cancelled:"Cancelled"
};
const money = n => "฿" + Number(n || 0).toLocaleString("en-US");
const prettyDate = v => v ? new Date(v).toLocaleString() : "—";

function PinMap({ value, onChange, label, readonly=false, extraPoint=null }) {
  const el = useRef(null), map = useRef(null), marker = useRef(null), other = useRef(null);
  useEffect(() => {
    if (!el.current || map.current) return;
    const initial = value ? [value.lat,value.lng] : CENTER;
    const m = L.map(el.current,{scrollWheelZoom:false}).setView(initial,value ? 16 : 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(m);
    if (value) marker.current = L.marker(initial,{draggable:!readonly}).addTo(m);
    else if (!readonly) marker.current = L.marker(initial,{draggable:true}).addTo(m);
    if (marker.current && !readonly) {
      marker.current.on("dragend",()=>{const p=marker.current.getLatLng();onChange({lat:p.lat,lng:p.lng});});
      m.on("click",e=>{marker.current.setLatLng(e.latlng);onChange({lat:e.latlng.lat,lng:e.latlng.lng});});
    }
    if (extraPoint) other.current=L.circleMarker([extraPoint.lat,extraPoint.lng],{radius:9,color:"#fff",weight:2,fillColor:"#c9253b",fillOpacity:1}).addTo(m);
    map.current=m;
    setTimeout(()=>m.invalidateSize(),120);
    return ()=>{m.remove();map.current=null;marker.current=null;other.current=null;};
  },[]);
  useEffect(()=>{
    if (!map.current) return;
    if (value) {
      if (!marker.current) marker.current=L.marker([value.lat,value.lng],{draggable:!readonly}).addTo(map.current);
      marker.current.setLatLng([value.lat,value.lng]);
      if (!readonly) map.current.setView([value.lat,value.lng],Math.max(15,map.current.getZoom()));
    }
    if (extraPoint) {
      if (!other.current) other.current=L.circleMarker([extraPoint.lat,extraPoint.lng],{radius:9,color:"#fff",weight:2,fillColor:"#c9253b",fillOpacity:1}).addTo(map.current);
      other.current.setLatLng([extraPoint.lat,extraPoint.lng]);
      const points=[...(value?[[value.lat,value.lng]]:[]),[extraPoint.lat,extraPoint.lng]];
      map.current.fitBounds(points,{padding:[30,30],maxZoom:16});
    }
  },[value?.lat,value?.lng,extraPoint?.lat,extraPoint?.lng]);
  return <div className="map-picker"><b>{label}</b><div ref={el} className="location-map"/>{!readonly&&<small className="helper">Tap the map or drag the pin to the exact location.</small>}</div>;
}

function LiveMap({ order, driverLocation }) {
  const el=useRef(null), map=useRef(null), driver=useRef(null), destination=useRef(null), shopMarkers=useRef([]);
  useEffect(()=>{
    if(!el.current||map.current)return;
    const m=L.map(el.current,{scrollWheelZoom:false}).setView([order.delivery_latitude,order.delivery_longitude],14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(m);
    const bounds=[[order.delivery_latitude,order.delivery_longitude]];
    destination.current=L.marker([order.delivery_latitude,order.delivery_longitude]).addTo(m).bindPopup("Customer delivery destination");
    (order.order_shops||[]).forEach(shop=>{
      const marker=L.circleMarker([shop.latitude,shop.longitude],{radius:8,color:"#fff",weight:2,fillColor:"#c9253b",fillOpacity:1}).addTo(m).bindPopup(`Shop ${shop.shop_number}: ${String(shop.shop_name).replace(/[&<>"]/g,"")}`);
      shopMarkers.current.push(marker);bounds.push([shop.latitude,shop.longitude]);
    });
    if(driverLocation){driver.current=L.circleMarker([driverLocation.latitude,driverLocation.longitude],{radius:10,color:"#fff",weight:3,fillColor:"#18345b",fillOpacity:1}).addTo(m).bindPopup("Driver live location");bounds.push([driverLocation.latitude,driverLocation.longitude]);}
    m.fitBounds(bounds,{padding:[28,28],maxZoom:15});
    map.current=m;
    setTimeout(()=>m.invalidateSize(),100);
    return()=>{m.remove();map.current=null;};
  },[]);
  useEffect(()=>{
    if(!map.current||!driverLocation)return;
    const p=[driverLocation.latitude,driverLocation.longitude];
    if(!driver.current)driver.current=L.circleMarker(p,{radius:10,color:"#fff",weight:3,fillColor:"#c9253b",fillOpacity:1}).addTo(map.current).bindPopup("Driver");
    driver.current.setLatLng(p);
  },[driverLocation?.latitude,driverLocation?.longitude]);
  return <div ref={el} className="order-location-map live-map"/>;
}

function App(){
  const [view,setView]=useState("order");
  const [customer,setCustomer]=useState({name:"",phone:"",email:"",address:"",zone:"central",location:null});
  const [budget,setBudget]=useState("500");
  const [shops,setShops]=useState([{name:"Shop 1",items:[""],location:null}]);
  const [parcel,setParcel]=useState("shopping");
  const [oversized,setOversized]=useState(false);
  const [instructions,setInstructions]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [submitted,setSubmitted]=useState(null);
  const [tracking,setTracking]=useState(null);
  const [trackingError,setTrackingError]=useState("");
  const [myOrders,setMyOrders]=useState([]);
  const [myOrdersBusy,setMyOrdersBusy]=useState(false);
  const [myOrdersError,setMyOrdersError]=useState("");
  const [driverSession,setDriverSession]=useState(null);
  const [email,setEmail]=useState("charankamluan@gmail.com");
  const [password,setPassword]=useState("");
  const [driverOrders,setDriverOrders]=useState([]);
  const [driverBusy,setDriverBusy]=useState(false);
  const [gpsState,setGpsState]=useState("Stopped");
  const watchId=useRef(null), lastGpsAt=useRef(0), arrivalAlertShown=useRef(false);
  const token=new URLSearchParams(window.location.search).get("track");
  const productCount=shops.reduce((n,s)=>n+s.items.filter(x=>x.trim()).length,0);
  const shopCount=shops.filter(s=>s.items.some(x=>x.trim())).length;
  const shoppingFee=shopCount ? 100 + Math.max(0,shopCount-1)*70 : 100;
  const deliveryFee=customer.zone==="east"?150:100;
  const estimatedTotal=Math.max(0,Number(budget)||0)+shoppingFee+deliveryFee;
  const zoneName=ZONES.find(z=>z[0]===customer.zone)?.[1]||"Central Pattaya";
  const activeOrder=driverOrders.find(o=>["awaiting_payment","payment_received","order_confirmed","shopping_in_progress","shopping_completed","on_the_way_to_customer"].includes(o.status));

  useEffect(()=>{
    if(!supabase)return;
    supabase.auth.getSession().then(({data})=>setDriverSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setDriverSession(session));
    return()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!token)return;
    setView("tracking");
    let alive=true;
    const load=async()=>{
      try{const data=await deliveryApi({action:"track",token});if(alive){setTracking(data);setTrackingError("");}}
      catch(e){if(alive)setTrackingError(e.message);}
    };
    load();const timer=setInterval(load,5000);
    return()=>{alive=false;clearInterval(timer);};
  },[token]);
  useEffect(()=>{
    if(view!=="my-orders")return;
    let alive=true;
    const load=async()=>{
      setMyOrdersBusy(true);setMyOrdersError("");
      try{
        const saved=JSON.parse(localStorage.getItem("vip-delivery-tracking-tokens")||"[]");
        const tokens=[...new Set(saved.filter(t=>typeof t==="string"&&/^[a-f0-9]{64}$/i.test(t)))];
        if(!tokens.length){if(alive)setMyOrders([]);return;}
        const data=await deliveryApi({action:"my-orders",tokens});
        if(alive)setMyOrders(data.orders||[]);
      }catch(e){if(alive)setMyOrdersError(e.message);}
      finally{if(alive)setMyOrdersBusy(false);}
    };
    load();const timer=setInterval(load,15000);
    return()=>{alive=false;clearInterval(timer);};
  },[view]);
  useEffect(()=>{
    if(!driverSession||view!=="admin")return;
    let alive=true;
    const load=async()=>{try{const data=await deliveryApi({action:"driver-orders"});if(alive)setDriverOrders(data.orders||[]);}catch(e){if(alive)setNotice(e.message);}};
    load();
    const channel=supabase.channel("vip-driver-orders")
      .on("postgres_changes",{event:"*",schema:"public",table:"orders"},load)
      .on("postgres_changes",{event:"*",schema:"public",table:"driver_locations"},load)
      .subscribe();
    const timer=setInterval(load,15000);
    return()=>{alive=false;clearInterval(timer);supabase.removeChannel(channel);};
  },[driverSession,view]);
  useEffect(()=>()=>{if(watchId.current!==null&&navigator.geolocation)navigator.geolocation.clearWatch(watchId.current);},[]);
  useEffect(()=>{
    if(token) arrivalAlertShown.current=localStorage.getItem(`vip-arrival-alert-${token}`)==="shown";
  },[token]);
  useEffect(()=>{
    if(tracking?.order?.arrival_alert_sent_at&&!arrivalAlertShown.current){
      arrivalAlertShown.current=true;
      localStorage.setItem(`vip-arrival-alert-${token}`,"shown");
      window.alert("Your VIP delivery is close! The driver is within 1 km of your delivery location.");
    }
  },[tracking?.order?.arrival_alert_sent_at,token]);

  const setCustomerField=(key,value)=>setCustomer(p=>({...p,[key]:value}));
  const updateShop=(i,patch)=>setShops(p=>p.map((s,n)=>n===i?{...s,...patch}:s));
  const updateItem=(si,ii,value)=>setShops(p=>p.map((s,i)=>i===si?{...s,items:s.items.map((v,j)=>j===ii?value:v)}:s));
  const addShop=()=>setShops(p=>[...p,{name:`Shop ${p.length+1}`,items:[""],location:null}]);
  const addItem=i=>updateShop(i,{items:[...shops[i].items,""]});
  const removeItem=(si,ii)=>updateShop(si,{items:shops[si].items.filter((_,j)=>j!==ii)});
  const stopGps=()=>{if(watchId.current!==null&&navigator.geolocation){navigator.geolocation.clearWatch(watchId.current);watchId.current=null;}setGpsState("Stopped");};
  const refreshDriverOrders=async()=>{const data=await deliveryApi({action:"driver-orders"});setDriverOrders(data.orders||[]);};
  const driverAction=async(orderId,operation,extra={})=>{
    setDriverBusy(true);setNotice("");
    try{await deliveryApi({action:"driver-action",orderId,operation,...extra});try{await refreshDriverOrders();}catch(refreshError){setNotice(refreshError.message);}return true;}
    catch(e){setNotice(e.message);return false;}
    finally{setDriverBusy(false);}
  };
  const startGps=orderId=>{
    if(!navigator.geolocation){setNotice("This browser does not support GPS.");return;}
    if(!window.isSecureContext){setNotice("GPS requires HTTPS. Open the website using its secure https:// address.");return;}
    stopGps();setGpsState("Waiting for GPS permission…");
    watchId.current=navigator.geolocation.watchPosition(async position=>{
      setGpsState("Live");
      const now=Date.now();if(now-lastGpsAt.current<7000)return;lastGpsAt.current=now;
      try{
        await deliveryApi({action:"driver-location",orderId,latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,heading:position.coords.heading,speed:position.coords.speed});
      }catch(e){setGpsState("GPS update error");setNotice(e.message);}
    },err=>{setGpsState("GPS error");setNotice(err.message||"Could not read phone GPS.");stopGps();},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
  };
  const login=async e=>{
    e.preventDefault();setNotice("");setDriverBusy(true);
    try{const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;setDriverSession(data.session);setPassword("");setView("admin");}
    catch(err){setNotice(err.message);}
    finally{setDriverBusy(false);}
  };
  const submitOrder=async e=>{
    e.preventDefault();setNotice("");
    if(!customer.name.trim()||!customer.phone.trim()||!customer.email.trim()||!customer.address.trim())return setNotice("Please complete your name, email, phone number and delivery address.");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()))return setNotice("Please enter a valid email address.");
    if(!productCount)return setNotice("Please add at least one product.");
    if(!customer.location)return setNotice("Please pin your delivery location.");
    if(shops.some(s=>!s.location||!s.items.some(x=>x.trim())||!s.name.trim()))return setNotice("Every shop needs a name, map pin and at least one product.");
    setBusy(true);
    try{
      const result=await deliveryApi({action:"create-order",customer,siteUrl:window.location.origin,deliveryZone:customer.zone,deliveryLatitude:customer.location.lat,deliveryLongitude:customer.location.lng,estimatedProductCost:Number(budget),shops:shops.filter(s=>s.items.some(x=>x.trim())).map(s=>({name:s.name,latitude:s.location.lat,longitude:s.location.lng,items:s.items.filter(x=>x.trim())})),parcelType:parcel,oversized,instructions});
      const saved=JSON.parse(localStorage.getItem("vip-delivery-tracking-tokens")||"[]");
      if(result.trackingToken&&!saved.includes(result.trackingToken)){saved.push(result.trackingToken);localStorage.setItem("vip-delivery-tracking-tokens",JSON.stringify(saved));}
      const tokenMap=JSON.parse(localStorage.getItem("vip-delivery-order-token-map")||"{}");
      if(result.trackingToken&&result.order?.order_ref){tokenMap[result.order.order_ref]=result.trackingToken;localStorage.setItem("vip-delivery-order-token-map",JSON.stringify(tokenMap));}
      const url=new URL(`/?track=${result.trackingToken}`,window.location.origin).toString();
      setSubmitted({...result,trackingUrl:url});setView("confirmation");
    }catch(err){setNotice(err.message);}
    finally{setBusy(false);}
  };

  if(view==="tracking")return <div className="app-shell"><header className="topbar"><div className="brand"><span className="brand-mark">V</span><span><b>VIP DELIVERY</b><small>PATTAYA · THAILAND</small></span></div><span className="availability"><i/> Private tracking</span></header><main className="confirmation-page"><div className="tracking-card">
    {trackingError?<><h1>Tracking unavailable</h1><p>{trackingError}</p></>:!tracking?<><h1>Loading your delivery…</h1><p>Connecting to the driver's live location.</p></>:<><div className="eyebrow">PRIVATE DELIVERY TRACKING</div><h1>{tracking.order.order_ref}</h1><div className="track-status">{STATUSES[tracking.order.status]||tracking.order.status}</div><p>Destination: {tracking.order.delivery_address}</p><LiveMap order={tracking.order} driverLocation={tracking.driverLocation}/><div className="summary-line"><span>Driver location</span><b>{tracking.driverLocation?"Live GPS received":"Waiting for driver to start GPS"}</b></div><div className="summary-line"><span>Last update</span><b>{prettyDate(tracking.driverLocation?.recorded_at)}</b></div>{tracking.order.arrival_alert_sent_at&&<div className="notice success">The driver is within 1 km of your delivery location. Please get ready to receive your order.</div>}{tracking.order.status==="delivered"&&<div className="notice success">Your order has been delivered. Thank you for using VIP Pattaya Delivery!</div>}<small className="helper">This private link only shows the delivery status and driver location. Keep it to yourself.</small></>}</div></main></div>;

  return <div className="app-shell">
    <header className="topbar"><button className="brand" onClick={()=>setView("order")}><span className="brand-mark">V</span><span><b>VIP DELIVERY</b><small>PATTAYA · THAILAND</small></span></button><nav><button className={view==="order"?"nav-active":""} onClick={()=>setView("order")}>Order delivery</button><button className={view==="my-orders"?"nav-active":""} onClick={()=>setView("my-orders")}>My orders</button></nav><span className="availability"><i/> Private service</span></header>

    {view==="order"&&<main>
      <section className="hero"><div className="hero-copy"><div className="eyebrow">YOUR PERSONAL SHOPPING & DELIVERY SERVICE</div><h1>Anything you need.<br/><em>Delivered privately.</em></h1><p>Tell us what you need, choose where it goes, and let us handle the shopping and delivery across Pattaya.</p><div className="hero-actions"><a href="#order-form" className="primary-btn">Order now ↗</a><span className="hero-note">One driver · Personal service · Upfront pricing</span></div></div><div className="hero-art"><div className="sun-disc"/><div className="route-line"/><div className="delivery-card"><div className="mini-icon">✦</div><div><b>Personal delivery</b><small>Made simple in Pattaya</small></div><span className="live-dot"/></div><div className="hero-stamp">P<br/><small>TH</small></div><div className="hero-caption">LOCAL KNOWLEDGE. PERSONAL SERVICE.</div></div></section>
      <section className="trust-strip"><div><b>01</b><span>Tell us what you need</span></div><div><b>02</b><span>Driver approves first</span></div><div><b>03</b><span>Follow your driver</span></div></section>
      <section className="order-layout" id="order-form"><div className="form-column"><div className="section-heading"><div><div className="eyebrow">START YOUR ORDER</div><h2>What can we get for you?</h2></div><span className="step-pill">GUEST CHECKOUT</span></div>
      <form onSubmit={submitOrder}>
        <div className="form-card"><div className="card-heading"><span className="number">01</span><div><h3>Your shopping list</h3><p>Add products and the shop where you want us to buy them.</p></div></div>
          {shops.map((shop,si)=><div className="shop-block" key={si}><div className="shop-title"><label>SHOP {si+1}</label>{shops.length>1&&<button type="button" className="text-button danger" onClick={()=>setShops(p=>p.filter((_,i)=>i!==si))}>Remove shop</button>}</div><input className="text-input shop-input" placeholder="Shop name (7-Eleven, supermarket, pharmacy…)" value={shop.name} onChange={e=>updateShop(si,{name:e.target.value})}/>{shop.items.map((item,ii)=><div className="item-row" key={ii}><span className="item-bullet">{ii+1}</span><input className="text-input" placeholder="Product name, size, brand or details" value={item} onChange={e=>updateItem(si,ii,e.target.value)}/><button type="button" className="remove-item" onClick={()=>removeItem(si,ii)}>×</button></div>)}<button type="button" className="add-link" onClick={()=>addItem(si)}>＋ Add another product</button><PinMap label={`Pin shop ${si+1} location`} value={shop.location} onChange={v=>updateShop(si,{location:v})}/></div>)}
          <button type="button" className="secondary-btn add-shop" onClick={addShop}>＋ Add another shop <small>+฿70 shopping fee</small></button>
          <div className="field-label spaced">Estimated product cost (THB)</div><div className="budget-wrap"><span>฿</span><input type="number" min="1" className="budget-input" value={budget} onChange={e=>setBudget(e.target.value)}/></div><p className="helper">The actual product cost is checked against receipts. Any extra cost needs your approval before purchase.</p>
          <div className="field-label spaced">Shopping instructions (optional)</div><textarea className="text-input textarea" value={instructions} onChange={e=>setInstructions(e.target.value)} placeholder="Preferred brands, sizes, colours or other instructions…"/>
          <div className="fee-note"><span>Shopping fee</span><b>{money(shoppingFee)}</b><small>First shop ฿100 · each additional shop +฿70. No product-type surcharge.</small></div>
        </div>
        <div className="form-card"><div className="card-heading"><span className="number">02</span><div><h3>Delivery destination</h3><p>Enter your contact details and pin the exact delivery location.</p></div></div>
          <div className="field-label">Your name</div><input required className="text-input full" value={customer.name} onChange={e=>setCustomerField("name",e.target.value)} placeholder="Name for the delivery"/>
          <div className="two-fields"><div><div className="field-label">Phone / WhatsApp</div><input required className="text-input full" value={customer.phone} onChange={e=>setCustomerField("phone",e.target.value)} placeholder="Your phone number"/></div><div><div className="field-label">Delivery area</div><select className="text-input full" value={customer.zone} onChange={e=>setCustomerField("zone",e.target.value)}>{ZONES.map(([id,name])=><option value={id} key={id}>{name} ({id==="east"?"฿150":"฿100"})</option>)}</select></div></div>
          <div className="field-label spaced">Email address</div><input required type="email" className="text-input full" autoComplete="email" value={customer.email} onChange={e=>setCustomerField("email",e.target.value)} placeholder="Where should we send your order updates?"/><p className="helper">We’ll email your order confirmation and important delivery updates.</p>
          <div className="field-label">Full delivery address</div><textarea required className="text-input textarea" value={customer.address} onChange={e=>setCustomerField("address",e.target.value)} placeholder="Condo / hotel / house, building, room number and directions"/>
          <PinMap label="Pin your delivery location" value={customer.location} onChange={v=>setCustomerField("location",v)}/>
          <div className="calculated-field">{money(deliveryFee)} fixed delivery fee<small>North, Central, South, Naklua, Pratumnak and Jomtien ฿100 · East Pattaya ฿150.</small></div>
        </div>
        <div className="form-card"><div className="card-heading"><span className="number">03</span><div><h3>What are we carrying?</h3><p>Help us check that the order can travel safely on a motorbike.</p></div></div>
          <div className="parcel-options">{[["shopping","Shopping bags","🛍"],["small","Small parcel","📦"],["medium","Medium box","🧰"],["large","Large / bulky","🖥"]].map(([v,label,ico])=><button type="button" key={v} className={`parcel-option ${parcel===v?"selected":""}`} onClick={()=>{setParcel(v);setOversized(v==="large");}}><span>{ico}</span><b>{label}</b><small>{v==="large"?"Driver approval required":"Subject to safe fit"}</small></button>)}</div>
          <label className="check-line"><input type="checkbox" checked={oversized} onChange={e=>setOversized(e.target.checked)}/><span>My order includes an oversized or unusual item and needs driver approval.</span></label>
          <p className="helper">We may decline goods that cannot be carried securely on a Honda Click 125cc.</p>
        </div>
        <div className="form-actions"><button type="submit" className="primary-btn wide" disabled={busy}>{busy?"Submitting securely…":"Submit order request →"}</button><p>No payment is taken now. The driver must approve your request first.</p></div>
      </form></div>
      <aside className="summary-column"><div className="summary-card"><div className="summary-top"><span>YOUR ESTIMATE</span><span className="secure-mark">✦ PRIVATE SERVICE</span></div><h3>Order summary</h3><div className="summary-line"><span>Estimated product cost</span><b>{money(Number(budget)||0)}</b></div><div className="summary-line"><span>Shopping service</span><b>{money(shoppingFee)}</b></div><div className="summary-line"><span>Delivery fee</span><b>{money(deliveryFee)}</b></div><div className="summary-line muted"><span>Area</span><span>{zoneName}</span></div><div className="summary-total"><span>Estimated upfront total</span><strong>{money(estimatedTotal)}</strong></div><p className="summary-disclaimer">You pay only after driver approval. Actual product cost is reconciled after shopping; additional cost requires your approval.</p></div><div className="help-card"><span className="help-icon">?</span><div><b>Simple, upfront pricing</b><p>First shop ฿100, each extra shop ฿70. Delivery is fixed by area.</p></div></div></aside></section>
    </main>}

    {view==="my-orders"&&<main className="confirmation-page"><div className="confirmation-card my-orders-card"><div className="eyebrow">YOUR PRIVATE ORDER HISTORY</div><h1>My orders</h1><p>Orders placed on this device are shown here automatically.</p>{myOrdersBusy&&<p>Loading your orders…</p>}{myOrdersError&&<div className="notice warning">{myOrdersError}</div>}{!myOrdersBusy&&!myOrdersError&&myOrders.length===0&&<p>No orders yet. Choose Order delivery to place one.</p>}{myOrders.map(order=><div className="my-order-item" key={order.order_ref}><div className="order-id">ORDER REFERENCE<b>{order.order_ref}</b></div><div className="summary-line"><span>Status</span><b>{STATUSES[order.status]||order.status}</b></div><div className="summary-line"><span>Payment</span><b>{order.payment_status||"—"}</b></div><div className="summary-line"><span>Estimated total</span><b>{money(order.estimated_total)}</b></div><a className="primary-btn wide" href={`/?track=${JSON.parse(localStorage.getItem("vip-delivery-order-token-map")||"{}")[order.order_ref]||""}`}>Follow your driver</a>{order.status==="awaiting_payment"&&<div className="payment-qr"><h3>Payment QR · Demo only</h3><img alt="Demo payment QR code — not a real payment destination" src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=VIP%20DELIVERY%20DEMO%20PAYMENT%20ONLY"/><p>This is a temporary demonstration QR. Do not send money using it. A real payment QR will be added later.</p></div>}</div>)}</div></main>}

    {view==="confirmation"&&submitted&&<main className="confirmation-page"><div className="confirmation-card"><div className="success-icon">✓</div><div className="eyebrow">ORDER SUBMITTED · AWAITING DRIVER APPROVAL</div><h1>Your request has been sent.</h1><p>The driver will review your request. Payment is only due after acceptance.</p><div className="order-id">ORDER REFERENCE<b>{submitted.order.order_ref}</b></div><div className="summary-line"><span>Estimated total</span><b>{money(submitted.order.estimated_total)}</b></div><div className="notice info">Your order is saved on this device. Open My orders any time to check its status and payment instructions.</div><div className="payment-qr"><h3>Payment QR · Demo only</h3><img alt="Demo payment QR code — not a real payment destination" src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=VIP%20DELIVERY%20DEMO%20PAYMENT%20ONLY"/><p>This is a temporary demonstration QR. Do not send money using it. A real payment QR will be added later.</p></div><input readOnly className="text-input full" value={submitted.trackingUrl}/><button className="primary-btn wide" onClick={()=>{navigator.clipboard?.writeText(submitted.trackingUrl);setNotice("Tracking link copied.");}}>Copy private tracking link</button><button className="text-button" onClick={()=>{setView("order");setSubmitted(null);}}>Place another request</button></div></main>}

    {view==="admin"&&<main className="admin-page"><div className="admin-heading"><div><div className="eyebrow">PRIVATE DRIVER AREA</div><h1>Driver dashboard</h1><p>One driver · One active delivery at a time.</p></div>{driverSession&&<button className="secondary-btn" onClick={async()=>{stopGps();await supabase.auth.signOut();setDriverOrders([]);setDriverSession(null);}}>Sign out</button>}</div>
      {!supabaseConfigured&&<div className="notice warning">Supabase browser settings are not configured. Add the public project URL and publishable key to the site's .env file.</div>}
      {!driverSession?<form className="form-card login-card" onSubmit={login}><h2>Driver sign in</h2><p>Use your invited driver account.</p><div className="field-label">Email</div><input className="text-input full" type="email" value={email} onChange={e=>setEmail(e.target.value)} required/><div className="field-label">Password</div><input className="text-input full" type="password" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary-btn wide" disabled={driverBusy||!supabaseConfigured}>{driverBusy?"Signing in…":"Sign in"}</button></form>:<><div className="stats-grid"><div className="stat-card"><span>ORDERS</span><b>{driverOrders.length}</b><small>Shared live orders</small></div><div className="stat-card"><span>ACTIVE DELIVERY</span><b>{activeOrder?"1":"0"}</b><small>One at a time</small></div><div className="stat-card"><span>PHONE GPS</span><b className="gps-off">{gpsState}</b><small>Runs while this page stays open</small></div><div className="stat-card"><span>DRIVER ACCOUNT</span><b className="gps-off">Verified</b><small>{driverSession.user.email}</small></div></div><div className="orders-panel"><div className="panel-heading"><div><h2>Customer orders</h2><p>New requests appear automatically.</p></div><button className="secondary-btn" onClick={()=>refreshDriverOrders()}>Refresh</button></div>{driverOrders.length===0&&<p>No customer orders yet.</p>}
      {driverOrders.map(order=><article className="order-row" key={order.id}><div className="order-main"><div className="order-id-small">{order.order_ref}<span className="status">{STATUSES[order.status]||order.status}</span></div><h3>{order.customer_name}</h3><p>{order.customer_phone} · {order.delivery_address}</p><small>{order.delivery_zone} · {prettyDate(order.created_at)}</small><div className="summary-line"><span>Estimated total</span><b>{money(order.estimated_total)}</b></div>{(order.order_shops||[]).map(s=><div key={s.id} className="shop-block"><b>Shop {s.shop_number}: {s.shop_name}</b><small>{(s.order_items||[]).map(i=>i.item_description).join(", ")}</small><small>Pin: {Number(s.latitude).toFixed(5)}, {Number(s.longitude).toFixed(5)}</small></div>)}<LiveMap order={order} driverLocation={Array.isArray(order.driver_locations)?(order.driver_locations[0]||null):(order.driver_locations||null)}/>{order.tracking_token_hash&&<small>Private tracking link created for customer.</small>}</div><div className="order-side"><b>{money(order.estimated_total)}</b><small>Payment: {order.payment_status}</small>
        {order.status==="awaiting_driver_approval"?<div className="approval-actions"><button className="approve-btn" disabled={driverBusy||!!activeOrder} onClick={()=>driverAction(order.id,"accept")}>Accept</button><button className="decline-btn" disabled={driverBusy} onClick={()=>driverAction(order.id,"decline")}>Decline</button></div>:null}
        {order.status==="awaiting_payment"&&<button className="approve-btn" disabled={driverBusy} onClick={()=>driverAction(order.id,"mark-paid")}>Confirm payment received</button>}
        {order.status==="payment_received"&&<button className="approve-btn" disabled={driverBusy} onClick={()=>driverAction(order.id,"status",{status:"order_confirmed"})}>Confirm order</button>}
        {order.status==="order_confirmed"&&<button className="approve-btn" disabled={driverBusy} onClick={()=>driverAction(order.id,"status",{status:"shopping_in_progress"})}>Start shopping</button>}
        {order.status==="shopping_in_progress"&&<button className="approve-btn" disabled={driverBusy} onClick={()=>driverAction(order.id,"status",{status:"shopping_completed"})}>Shopping completed</button>}
        {order.status==="shopping_completed"&&<button className="approve-btn" disabled={driverBusy} onClick={async()=>{if(await driverAction(order.id,"status",{status:"on_the_way_to_customer"}))startGps(order.id);}}>Start delivery & GPS</button>}
        {order.status==="on_the_way_to_customer"&&<><span className="gps-live">GPS: {gpsState}</span><button className="approve-btn" onClick={()=>startGps(order.id)}>Resume phone GPS</button><button className="decline-btn" disabled={driverBusy} onClick={async()=>{stopGps();await driverAction(order.id,"status",{status:"delivered"});}}>Mark delivered</button></>}
      </div></article>)}</div><div className="admin-warning">Payment must be checked manually before you confirm it here. GPS sharing works while this dashboard is open and your phone allows location access. It stops when delivery is marked delivered.</div></>}
    </main>}

    <footer><div className="footer-brand"><span className="brand-mark">V</span><b>VIP DELIVERY PATTAYA</b></div><span>Private shopping & delivery · Pattaya, Thailand</span><button type="button" className="driver-login-link" onClick={()=>{setNotice("");setView("admin");}}>Driver Login</button><span>© 2026 VIP Delivery</span></footer>
    {notice&&<div className="toast" role="alert">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
  </div>;
}
createRoot(document.getElementById("root")).render(<App/>);
