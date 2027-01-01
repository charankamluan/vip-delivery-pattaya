(()=>{
if(!('IntersectionObserver' in window))return;
const sel='.hero-copy>*,.trust-strip>div,.section-heading,.form-card,.summary-card,.help-card,.coverage-card,.zone-map,.faq>*,footer';
const io=new IntersectionObserver(es=>{let i=0;es.forEach(e=>{if(!e.isIntersecting)return;const t=e.target;io.unobserve(t);setTimeout(()=>t.dataset.reveal='shown',100+i++*120);});},{threshold:.08});
const scan=()=>document.querySelectorAll(sel).forEach(el=>{if(el.dataset.reveal)return;el.dataset.reveal='wait';io.observe(el);});
new MutationObserver(scan).observe(document.getElementById('root'),{childList:true,subtree:true});
scan();
})();
