import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { createRoot } from 'react-dom/client';
import './style.css';


const PATTAYA_CENTER = [12.9236, 100.8825];

function OrderLocationMap({ order }) {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const locations = [
    ...(order.shops || []).filter(shop => shop.location).map((shop, index) => ({
      point: shop.location,
      label: `Shop ${index + 1}: ${shop.name || 'Shop'}`,
      color: '#c9253b'
    })),
    ...(order.deliveryLocation ? [{ point: order.deliveryLocation, label: 'Customer delivery address', color: '#18345b' }] : [])
  ];

  useEffect(() => {
    if (!mapElement.current || mapRef.current || locations.length === 0) return;
    const map = L.map(mapElement.current, { scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    const bounds = [];
    locations.forEach(location => {
      const point = [location.point.lat, location.point.lng];
      bounds.push(point);
      const marker = L.circleMarker(point, {
        radius: 9, color: '#ffffff', weight: 2, fillColor: location.color, fillOpacity: 1
      }).addTo(map);
      marker.bindPopup(`<strong>${location.label.replace(/[&<>"']/g, '')}</strong><br>${location.point.lat.toFixed(5)}, ${location.point.lng.toFixed(5)}`);
    });
    if (bounds.length === 1) map.setView(bounds[0], 16);
    else map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 100);
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  if (!locations.length) return <div className="order-map-empty">No shop or delivery map pins were saved for this order.</div>;
  return <div className="order-location-wrap">
    <div className="order-map-legend"><span><i className="shop-pin"/> Shop location(s)</span><span><i className="home-pin"/> Customer delivery</span></div>
    <div ref={mapElement} className="order-location-map" />
  </div>;
}

function MapPicker({ label, value, onChange }) {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!mapElement.current || mapRef.current) return;
    const initial = value ? [value.lat, value.lng] : PATTAYA_CENTER;
    const map = L.map(mapElement.current, { scrollWheelZoom: false }).setView(initial, value ? 16 : 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    const marker = L.marker(initial, { draggable: true }).addTo(map);
    marker.on('dragend', () => {
      const p = marker.getLatLng();
      onChange({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
    });
    map.on('click', event => {
      marker.setLatLng(event.latlng);
      onChange({ lat: Number(event.latlng.lat.toFixed(6)), lng: Number(event.latlng.lng.toFixed(6)) });
    });
    mapRef.current = map;
    markerRef.current = marker;
    setTimeout(() => map.invalidateSize(), 100);
    return () => { map.remove(); mapRef.current = null; markerRef.current = null; };
  }, []);

  useEffect(() => {
    if (value && mapRef.current && markerRef.current) {
      const point = [value.lat, value.lng];
      markerRef.current.setLatLng(point);
      mapRef.current.setView(point, Math.max(mapRef.current.getZoom(), 15));
    }
  }, [value?.lat, value?.lng]);

  async function findPlace(event) {
    event.preventDefault();
    if (!search.trim()) return;
    setSearching(true); setError('');
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(search + ', Pattaya, Thailand')}`;
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Search is temporarily unavailable.');
      const results = await response.json();
      if (!results.length) throw new Error('No match found. Try a nearby landmark or move the pin manually.');
      const point = { lat: Number(results[0].lat), lng: Number(results[0].lon) };
      onChange(point);
      mapRef.current?.setView([point.lat, point.lng], 17);
      markerRef.current?.setLatLng([point.lat, point.lng]);
    } catch (e) { setError(e.message || 'Could not search this location.'); }
    finally { setSearching(false); }
  }

  return <div className="map-picker">
    <div className="map-picker-heading"><b>{label}</b><span>{value ? `${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}` : 'Choose a pin'}</span></div>
    <form className="map-search" onSubmit={findPlace}>
      <input className="text-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search shop, condo, street or landmark"/>
      <button className="secondary-btn" type="submit" disabled={searching}>{searching ? 'Searching…' : 'Find'}</button>
    </form>
    <div ref={mapElement} className="location-map" />
    <p className="map-help">Tap the map or drag the pin to the exact location. Search uses OpenStreetMap.</p>
    {error && <p className="map-error">{error}</p>}
  </div>;
}

const ZONES = [
  { id: 'central', name: 'Central Pattaya', extra: 0, note: 'Central and beach-side areas' },
  { id: 'north', name: 'North Pattaya', extra: 0, note: 'North Pattaya and Wongamat' },
  { id: 'naklua', name: 'Naklua', extra: 0, note: 'Naklua and nearby Wongamat' },
  { id: 'south', name: 'South Pattaya', extra: 0, note: 'South Pattaya' },
  { id: 'pratumnak', name: 'Pratumnak', extra: 0, note: 'Pratumnak Hill' },
  { id: 'jomtien', name: 'Jomtien', extra: 0, note: 'Jomtien and nearby areas' },
  { id: 'east', name: 'East Pattaya', extra: 50, note: 'Higher fixed delivery fee; outer areas subject to driver approval' },
];
const money = n => `฿${Number(n || 0).toLocaleString('en-US')}`;
const newId = () => `VIP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

function App() {
  const [view, setView] = useState('order');
  const [customer, setCustomer] = useState({ name: '', phone: '', address: '', zone: 'central', location: null });
  const [budget, setBudget] = useState('500');
  const [shops, setShops] = useState([{ name: 'Shop 1', items: [''], location: null }]);
  const [parcel, setParcel] = useState('shopping');
  const [photoName, setPhotoName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [oversize, setOversize] = useState(false);
  const [orders, setOrders] = useState([
    { id: 'VIP-82K4P', name: 'Demo customer', phone: '08X XXX XXXX', address: 'Central Pattaya (demo)', total: 680, status: 'Delivered', paid: 'Demo only', created: 'Today, 10:24', items: 4, zone: 'Central Pattaya' },
  ]);
  const [activeOrder, setActiveOrder] = useState(null);
  const [notice, setNotice] = useState('');

  const productCount = shops.reduce((sum, shop) => sum + shop.items.filter(x => x.trim()).length, 0);
  const shopCount = shops.filter(s => s.items.some(x => x.trim())).length;
  const extraProductBlocks = Math.ceil(Math.max(0, productCount - 10) / 5);
  const shoppingFee = shopCount ? 100 + Math.max(0, shopCount - 1) * 70 + extraProductBlocks * 30 : 100;
  const zone = ZONES.find(z => z.id === customer.zone);
  // Fixed delivery fees: all standard Pattaya zones ฿100; East Pattaya ฿150.
  const deliveryFee = customer.zone === 'east' ? 150 : 100;
  const shoppingBudget = Math.max(0, Number(budget) || 0);
  const total = shoppingBudget + shoppingFee + deliveryFee;
  const ACTIVE_STATUSES = ['Awaiting payment', 'Payment received', 'Order confirmed', 'Shopping in progress', 'Shopping completed', 'On the way to customer'];
  const activeDelivery = orders.find(o => ACTIVE_STATUSES.includes(o.status));

  const updateCustomer = (key, value) => setCustomer(prev => ({ ...prev, [key]: value }));
  const updateItem = (shopIndex, itemIndex, value) => setShops(prev => prev.map((s, i) => i === shopIndex ? { ...s, items: s.items.map((v, j) => j === itemIndex ? value : v) } : s));
  const addItem = shopIndex => setShops(prev => prev.map((s, i) => i === shopIndex ? { ...s, items: [...s.items, ''] } : s));
  const addShop = () => setShops(prev => [...prev, { name: `Shop ${prev.length + 1}`, items: [''], location: null }]);
  const updateShopLocation = (shopIndex, location) => setShops(prev => prev.map((s, i) => i === shopIndex ? { ...s, location } : s));
  const removeShop = index => setShops(prev => prev.length === 1 ? prev : prev.filter((_, i) => i !== index));

  function submitOrder(e) {
    e.preventDefault();
    if (!customer.name.trim() || !customer.phone.trim() || !customer.address.trim()) return setNotice('Please complete your name, phone number and delivery address.');
    if (productCount === 0) return setNotice('Please add at least one product.');
    if (!customer.location) return setNotice('Please pin your delivery location on the map.');
    if (shops.some(s => !s.location)) return setNotice('Please pin the location of every shop on the map.');
    const id = newId();
    const order = { id, name: customer.name, phone: customer.phone, address: customer.address, deliveryLocation: customer.location, shops: shops.map(s => ({ name: s.name, items: s.items.filter(x => x.trim()), location: s.location })), itemList: shops.flatMap(s => s.items.filter(x => x.trim())), total, status: 'Awaiting driver approval', paid: 'Not paid', created: new Date().toLocaleString(), items: productCount, zone: zone.name, budget: shoppingBudget, shoppingFee, deliveryFee, notes: instructions };
    setOrders(prev => [order, ...prev]);
    setActiveOrder(order);
    setNotice('');
    setView('confirmation');
  }

  function updateStatus(id, status) { setOrders(prev => prev.map(o => o.id === id ? { ...o, status, updated: new Date().toLocaleString() } : o)); }
  function acceptOrder(id) {
    const alreadyActive = orders.some(o => o.id !== id && ACTIVE_STATUSES.includes(o.status));
    if (alreadyActive) { setNotice('You already have an active delivery. Complete or cancel it before accepting another order.'); return; }
    updateStatus(id, 'Awaiting payment');
  }
  function declineOrder(id) { updateStatus(id, 'Declined'); }

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => setView('order')} aria-label="VIP Delivery home"><span className="brand-mark">V</span><span><b>VIP DELIVERY</b><small>PATTAYA · THAILAND</small></span></button>
      <nav><button className={view === 'order' ? 'nav-active' : ''} onClick={() => setView('order')}>Order delivery</button><button className={view === 'admin' ? 'nav-active' : ''} onClick={() => setView('admin')}>Driver dashboard</button></nav>
      <span className="availability"><i/> Private service</span>
    </header>

    {view === 'order' && <main>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow">YOUR PERSONAL SHOPPING & DELIVERY SERVICE</div><h1>Anything you need.<br/><em>Delivered privately.</em></h1><p>Tell us what you need, choose where it goes, and let us handle the shopping and delivery across Pattaya.</p><div className="hero-actions"><a href="#order-form" className="primary-btn">Order now <span>↗</span></a><span className="hero-note">One driver · Personal service · Upfront pricing</span></div></div>
        <div className="hero-art"><div className="sun-disc"/><div className="route-line"/><div className="delivery-card"><div className="mini-icon">✦</div><div><b>Personal delivery</b><small>Made simple in Pattaya</small></div><span className="live-dot"/></div><div className="hero-stamp">P<br/><small>TH</small></div><div className="hero-caption">LOCAL KNOWLEDGE. PERSONAL SERVICE.</div></div>
      </section>
      <section className="trust-strip"><div><b>01</b><span>Tell us what you need</span></div><div><b>02</b><span>Pay upfront</span></div><div><b>03</b><span>Track your delivery</span></div></section>

      <section className="order-layout" id="order-form">
        <div className="form-column">
          <div className="section-heading"><div><div className="eyebrow">START YOUR ORDER</div><h2>What can we get for you?</h2></div><span className="step-pill">ORDER FORM <b>01 / 03</b></span></div>
          <form onSubmit={submitOrder}>
            <div className="form-card"><div className="card-heading"><span className="number">01</span><div><h3>Your shopping list</h3><p>Add products and the shop where you want us to buy them.</p></div></div>
              {shops.map((shop, si) => <div className="shop-block" key={si}><div className="shop-title"><label>SHOP {si + 1}</label>{shops.length > 1 && <button type="button" className="text-button danger" onClick={() => removeShop(si)}>Remove shop</button>}</div><input className="text-input shop-input" placeholder="Shop name or type (e.g. 7-Eleven, supermarket, pharmacy)" value={shop.name} onChange={e => setShops(prev => prev.map((s, i) => i === si ? {...s, name: e.target.value} : s))}/>
                {shop.items.map((item, ii) => <div className="item-row" key={ii}><span className="item-bullet">{ii + 1}</span><input className="text-input" placeholder="Product name, size / brand / details" value={item} onChange={e => updateItem(si, ii, e.target.value)}/><button type="button" className="remove-item" aria-label="Remove product" onClick={() => setShops(prev => prev.map((s, i) => i === si ? {...s, items: s.items.filter((_, j) => j !== ii)} : s))}>×</button></div>)}
                <button type="button" className="add-link" onClick={() => addItem(si)}>＋ Add another product</button><MapPicker label={`Pin location for shop ${si + 1}`} value={shop.location} onChange={location => updateShopLocation(si, location)}/>
              </div>)}
              <button type="button" className="secondary-btn add-shop" onClick={addShop}>＋ Add another shop <small>+฿70 shopping fee</small></button>
              <div className="field-label spaced">Estimated product cost (THB)<span>Estimated money needed to buy the requested items</span></div><div className="budget-wrap"><span>฿</span><input type="number" min="1" className="budget-input" value={budget} onChange={e => setBudget(e.target.value)} placeholder="500"/></div><p className="helper">Enter your estimate for the products. We confirm the actual cost after shopping; any difference must be settled before delivery.</p>
              <div className="field-label spaced">Anything else we should know? <span>Optional</span></div><textarea className="text-input textarea" placeholder="Preferred brands, sizes, colours or shopping instructions..." value={instructions} onChange={e => setInstructions(e.target.value)}/>
              <div className="fee-note"><span>Shopping fee estimate</span><b>{money(shoppingFee)}</b><small>First shop ฿100 · each extra shop ฿70 · first 10 product types included, then ฿30 per additional 5.</small></div>
            </div>
            <div className="form-card"><div className="card-heading"><span className="number">02</span><div><h3>Where should we deliver?</h3><p>Enter your address and select the nearest area.</p></div></div>
              <div className="field-label">Your name</div><input required className="text-input full" value={customer.name} onChange={e => updateCustomer('name', e.target.value)} placeholder="Name for the delivery"/>
              <div className="two-fields"><div><div className="field-label">Phone / WhatsApp</div><input required className="text-input full" value={customer.phone} onChange={e => updateCustomer('phone', e.target.value)} placeholder="Your phone number"/></div><div><div className="field-label">Delivery area</div><select className="text-input full" value={customer.zone} onChange={e => updateCustomer('zone', e.target.value)}>{ZONES.map(z => <option value={z.id} key={z.id}>{z.name}{z.id === 'east' ? ' (฿150 delivery)' : ' (฿100 delivery)'}</option>)}</select></div></div>
              <div className="field-label">Full delivery address</div><textarea required className="text-input textarea" placeholder="Condo / hotel / house, building, room number, street and useful directions" value={customer.address} onChange={e => updateCustomer('address', e.target.value)}/>
              <MapPicker label="Pin your home / delivery location" value={customer.location} onChange={location => updateCustomer('location', location)}/>
              <div className="field-label">Fixed delivery fee</div><div className="calculated-field">{money(deliveryFee)}<small>No distance calculation. Standard Pattaya areas ฿100; East Pattaya ฿150.</small></div>
              {customer.zone === 'east' && <div className="notice warning">East Pattaya fixed delivery fee: ฿150. Very remote locations may still be declined after review.</div>}
              <div className="notice info">The app will verify your exact map pin against the service boundary before accepting payment. This prototype uses an area selector.</div>
            </div>
            <div className="form-card"><div className="card-heading"><span className="number">03</span><div><h3>What are we carrying?</h3><p>Help us check that the order can travel safely on a motorbike.</p></div></div>
              <div className="parcel-options">{[['shopping','Shopping bags','🛍'],['small','Small parcel','📦'],['medium','Medium box','🧰'],['large','Large / bulky item','🖥']].map(([v,label,ico]) => <button type="button" key={v} className={`parcel-option ${parcel === v ? 'selected' : ''}`} onClick={() => {setParcel(v); setOversize(v === 'large')}}><span>{ico}</span><b>{label}</b><small>{v === 'large' ? 'Driver approval required' : 'Subject to safe fit'}</small></button>)}</div>
              <label className="upload-box"><span className="upload-icon">＋</span><span><b>Add a product photo</b><small>{photoName || 'Optional · Helpful for bulky or unusual items'}</small></span><input type="file" accept="image/*" onChange={e => setPhotoName(e.target.files?.[0]?.name || '')}/></label>
              <label className="check-line"><input type="checkbox" checked={oversize} onChange={e => setOversize(e.target.checked)}/><span>My order includes an oversized or unusual item and needs driver approval.</span></label>
              <p className="helper">We may decline goods that cannot be carried securely on a Honda Click 125cc. No load may obstruct lights, mirrors, number plate, steering or safe balance.</p>
            </div>
            <div className="form-actions"><button type="submit" className="primary-btn wide">Review order & pricing <span>→</span></button><p>Submitting this form does not charge you. Payment integration is not connected in this prototype.</p></div>
          </form>
        </div>
        <aside className="summary-column"><div className="summary-card"><div className="summary-top"><span>YOUR ESTIMATE</span><span className="secure-mark">✦ PRIVATE SERVICE</span></div><h3>Order summary</h3><div className="summary-line"><span>Estimated product cost</span><b>{money(shoppingBudget)}</b></div><div className="summary-line"><span>Shopping service</span><b>{money(shoppingFee)}</b></div><div className="summary-line"><span>Delivery fee</span><b>{money(deliveryFee)}</b></div><div className="summary-line muted"><span>Area</span><span>{zone?.name || '—'}</span></div><div className="summary-total"><span>Estimated upfront total</span><strong>{money(total)}</strong></div><p className="summary-disclaimer">The delivery fee is fixed by area, not distance. The estimated product cost is reconciled against actual receipts after shopping. Any extra cost requires your approval.</p><div className="included-list"><b>Included in your service</b><span>✓ Personal shopping</span><span>✓ One delivery destination</span><span>✓ Order status updates</span><span>✓ Live tracking when connected</span></div></div><div className="help-card"><span className="help-icon">?</span><div><b>Simple, upfront pricing</b><p>Shopping and delivery are separate fees. You see both before paying.</p></div></div><div className="coverage-card"><div className="eyebrow">SERVICE AREA</div><h3>Pattaya, covered.</h3><p>North, Central, South, Naklua, Pratumnak and Jomtien, plus selected East Pattaya areas.</p><div className="coverage-chips"><span>North</span><span>Central</span><span>South</span><span>Jomtien</span><span>Pratumnak</span><span>East*</span></div><small>*East Pattaya surcharge applies. Outer eastern areas are excluded.</small></div></aside>
      </section>
    </main>}

    {view === 'confirmation' && activeOrder && <main className="confirmation-page"><div className="confirmation-card"><div className="success-icon">✓</div><div className="eyebrow">ORDER SUBMITTED · AWAITING APPROVAL</div><h1>Your request has been sent.</h1><p>Your order is waiting for the driver to review and accept it. You will only be asked to pay after the driver accepts.</p><div className="order-id">ORDER REFERENCE <b>{activeOrder.id}</b></div><div className="summary-line"><span>Estimated product cost + shopping fee</span><b>{money(activeOrder.budget + activeOrder.shoppingFee)}</b></div><div className="summary-line"><span>Delivery fee</span><b>{money(activeOrder.deliveryFee)}</b></div><div className="notice warning">No payment is due yet. The driver must approve your request first. This prototype does not send real notifications or collect payments.</div><button className="primary-btn wide" onClick={() => setView('admin')}>Open driver dashboard →</button><button className="text-button" onClick={() => setView('order')}>Back to home</button></div></main>}

    {view === 'admin' && <main className="admin-page"><div className="admin-heading"><div><div className="eyebrow">PRIVATE DRIVER AREA</div><h1>Driver dashboard</h1><p>Review requests 24/7. Only one accepted delivery can be active at a time.</p>{activeDelivery && <div className="notice warning">You are busy with {activeDelivery.id}. Complete or cancel it before accepting another order.</div>}</div><span className="demo-badge">DEMO DATA</span></div><div className="stats-grid"><div className="stat-card"><span>ORDERS</span><b>{orders.length}</b><small>In this prototype</small></div><div className="stat-card"><span>AWAITING ACTION</span><b>{orders.filter(o => !['Delivered','Cancelled'].includes(o.status)).length}</b><small>Needs attention</small></div><div className="stat-card"><span>GPS STATUS</span><b className="gps-off">Offline</b><small>GPS integration not connected</small></div><div className="stat-card"><span>PAYMENT</span><b className="gps-off">Demo</b><small>No real payments</small></div></div><div className="orders-panel"><div className="panel-heading"><div><h2>Orders</h2><p>New requests need your approval before payment.</p></div><span className="count-pill">{orders.length} total</span></div>{orders.map(order => <div className="order-row" key={order.id}><div className="order-main"><div className="order-id-small">{order.id} <span className={`status status-${order.status.toLowerCase().replaceAll(' ','-')}`}>{order.status}</span></div><h3>{order.name}</h3><p>{order.address}</p>{order.deliveryLocation && <small>Delivery pin: {order.deliveryLocation.lat}, {order.deliveryLocation.lng}<br/></small>}{order.shops?.map((s, i) => <small key={i}>Shop {i + 1}: {s.name} · {s.location ? `${s.location.lat}, ${s.location.lng}` : 'No pin'}<br/></small>)}<small>{order.zone} · {order.items} product types · {order.created}</small><OrderLocationMap order={order}/></div><div className="order-side"><b>{money(order.total)}</b><small>{order.paid}</small>{order.status === 'Awaiting driver approval' ? <div className="approval-actions"><button className="approve-btn" disabled={!!activeDelivery} onClick={() => acceptOrder(order.id)}>{activeDelivery ? 'Busy — finish current delivery' : 'Accept order'}</button><button className="decline-btn" onClick={() => declineOrder(order.id)}>Decline</button></div> : <><select value={order.status} onChange={e => updateStatus(order.id, e.target.value)} className="status-select"><option>Awaiting payment</option><option>Payment received</option><option>Order confirmed</option><option>Shopping in progress</option><option>Shopping completed</option><option>On the way to customer</option><option>Delivered</option><option>Declined</option></select>{order.status === 'Awaiting payment' && <small className="payment-next">Accepted — customer can now be sent payment details.</small>}</>}</div></div>)}</div><div className="admin-warning"><b>Prototype limitation:</b> Orders are stored only in this browser session. Real customer-to-driver notifications, shared order storage and verified PromptPay payments must be connected before public launch. Accepting an order here changes its demo status only.</div></main>}

    <footer><div className="footer-brand"><span className="brand-mark">V</span><b>VIP DELIVERY PATTAYA</b></div><span>Private shopping & delivery · Pattaya, Thailand</span><span>© 2026 VIP Delivery</span></footer>
    {notice && <div className="toast" role="alert">{notice}<button onClick={() => setNotice('')}>×</button></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
