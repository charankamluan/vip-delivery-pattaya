(() => {
  const root = document.getElementById('root');
  if (!root) return;
  const css = document.createElement('style');
  css.textContent = '.vip-demo-payment{margin:16px auto;padding:16px;border:1px solid #f0d9a4;border-radius:14px;background:#fffaf0;color:#49320b;max-width:520px;text-align:center}.vip-demo-payment img{display:block;width:190px;height:190px;object-fit:contain;margin:12px auto;background:white;border:1px solid #ead9b8;border-radius:8px}.vip-demo-payment strong{display:block;font-size:16px}.vip-demo-payment p{font-size:13px;line-height:1.5;margin:8px 0}.vip-demo-payment .warn{font-weight:800;color:#b42318}';
  document.head.append(css);
  const render = () => {
    const status = [...root.querySelectorAll('.track-status')].find(el => el.textContent.trim().toLowerCase() === 'awaiting payment');
    const old = root.querySelector('#vip-demo-payment');
    if (!status) { old?.remove(); return; }
    if (old) return;
    const box = document.createElement('section');
    box.id = 'vip-demo-payment';
    box.className = 'vip-demo-payment';
    const title = document.createElement('strong'); title.textContent = 'Payment instructions';
    const img = document.createElement('img'); img.src = './assets/dummy-payment-qr.svg'; img.alt = 'Demo QR placeholder';
    const warning = document.createElement('p'); warning.className = 'warn'; warning.textContent = 'DEMO QR ONLY — DO NOT TRANSFER MONEY';
    const note = document.createElement('p'); note.textContent = 'This is a visual placeholder, not a real PromptPay or bank QR code. Please contact VIP Pattaya Delivery for actual payment details before making any transfer.';
    box.append(title, img, warning, note);
    const host = status.closest('.tracking-card, .shop-block, .confirmation-card') || status.parentElement;
    host.append(box);
  };
  new MutationObserver(render).observe(root, {childList:true,subtree:true,characterData:true});
  render();
})();
