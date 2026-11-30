let settings = {}, products = [];
let currentDetailProduct = null;
let currentSearch = '';
let currentSort = 'newest';

// مبلغ التوصيل (يُدفع فوري - غير مشمول بالقسط)
const DELIVERY_FEE = 2; 

function toast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const colors = { success: 'bg-green-500', error: 'bg-red-500', info: 'bg-brand', warning: 'bg-orange-500' };
  const icons = { success: 'fa-check-circle', error: 'fa-circle-exclamation', info: 'fa-circle-info', warning: 'fa-triangle-exclamation' };
  const div = document.createElement('div');
  div.className = `${colors[type] || colors.info} text-white px-3 py-1.5 rounded-md shadow-lg font-bold text-xs flex items-center gap-1.5 toast-item pointer-events-auto max-w-xs`;
  div.innerHTML = `<i class="fa-solid ${icons[type] || icons.info}"></i> <span>${message}</span>`;
  container.appendChild(div);
  setTimeout(() => {
    div.style.transition = 'all 0.3s';
    div.style.opacity = '0';
    div.style.transform = 'translateY(-10px)';
    setTimeout(() => div.remove(), 300);
  }, 3000);
}

function checkWelcome() {
  if (!localStorage.getItem('welcomeShown')) {
    const modal = document.getElementById('welcomeModal');
    const content = document.getElementById('welcomeModalContent');
    if (modal && content) {
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      setTimeout(() => {
        content.classList.remove('scale-95');
        content.classList.add('scale-100');
      }, 10);
    }
  }
}

function closeWelcome() {
  const modal = document.getElementById('welcomeModal');
  const content = document.getElementById('welcomeModalContent');
  if (modal && content) {
    content.classList.remove('scale-100');
    content.classList.add('scale-95');
    setTimeout(() => {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      localStorage.setItem('welcomeShown', 'true');
    }, 300);
  }
}

async function init() {
  try {
    const [s, p] = await Promise.all([
      fetch('/api/settings').then(r => r.json()),
      fetch('/api/products').then(r => r.json())
    ]);
    settings = s;
    products = Array.isArray(p) ? p : [];

    const siteName = s.siteName || "Digital pro";
    document.getElementById('siteName').textContent = siteName;
    if (document.getElementById('footerSiteName')) document.getElementById('footerSiteName').textContent = siteName;

    if (s.whatsapp) document.getElementById('whatsappBtn').href = 'https://wa.me/' + s.whatsapp;
    else document.getElementById('whatsappBtn').style.display = 'none';

    document.getElementById('contactInfo').innerHTML = `
      <div class="flex flex-col gap-1 w-full">
        <div class="bg-white p-2 rounded-md border border-slate-200 flex items-center gap-2 w-full text-right">
          <div class="w-7 h-7 bg-blue-50 text-brand rounded-md flex items-center justify-center text-xs"><i class="fa-solid fa-phone"></i></div>
          <div><p class="text-[9px] text-slate-400 font-bold">اتصل بنا</p><p class="font-bold text-royal text-xs" dir="ltr">${s.phone || ''}</p></div>
        </div>
        <div class="bg-white p-2 rounded-md border border-slate-200 flex items-center gap-2 w-full text-right">
          <div class="w-7 h-7 bg-blue-50 text-brand rounded-md flex items-center justify-center text-xs"><i class="fa-solid fa-location-dot"></i></div>
          <div><p class="text-[9px] text-slate-400 font-bold">موقعنا</p><p class="font-bold text-royal text-xs">${s.address || ''}</p></div>
        </div>
      </div>
      <a class="mt-1 bg-[#25D366] text-white px-3 py-1.5 rounded-md font-bold text-[10px] hover:bg-[#20ba59] transition-colors inline-flex items-center justify-center gap-1 w-full" target="_blank" href="https://wa.me/${s.whatsapp || ''}">
        <i class="fa-brands fa-whatsapp text-sm"></i> تواصل عبر واتساب
      </a>
    `;
    renderProducts();
    calc();
    checkWelcome();
  } catch (e) {
    toast('فشل الاتصال بالخادم', 'error');
  }
}

function sortProducts(arr) {
  const copy = [...arr];
  switch (currentSort) {
    case 'price-asc': return copy.sort((a, b) => (+a.priceUSD || 0) - (+b.priceUSD || 0));
    case 'price-desc': return copy.sort((a, b) => (+b.priceUSD || 0) - (+a.priceUSD || 0));
    case 'name': return copy.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
    default:
      return copy.sort((a, b) => {
        const aT = a.createdAt ? new Date(a.createdAt).getTime() : (+a.id || 0);
        const bT = b.createdAt ? new Date(b.createdAt).getTime() : (+b.id || 0);
        return bT - aT;
      });
  }
}

function applyFilters() {
  currentSearch = document.getElementById('searchInput').value.trim().toLowerCase();
  currentSort = document.getElementById('sortSelect').value;
  renderProducts();
}

function renderProducts() {
  const grid = document.getElementById('productsGrid');
  if (!products.length) {
    grid.innerHTML = '<div class="col-span-full text-center py-2 text-slate-400 font-bold text-xs">لا توجد منتجات.</div>';
    return;
  }

  let filtered = products;
  if (currentSearch) {
    filtered = filtered.filter(p => (p.name || '').toLowerCase().includes(currentSearch) || (p.description || '').toLowerCase().includes(currentSearch));
  }
  filtered = sortProducts(filtered);

  if (!filtered.length) {
    grid.innerHTML = '<div class="col-span-full text-center py-4 text-slate-400 font-bold text-xs"><i class="fa-solid fa-magnifying-glass text-xl mb-1 block opacity-50"></i>لا توجد نتائج.</div>';
    return;
  }

  grid.innerHTML = filtered.map(p => {
    return `
    <div class="bg-white rounded-lg p-2 border border-slate-200 hover:border-brand transition-all duration-300 shadow-sm flex gap-2 items-stretch relative overflow-hidden group">
      
      <div class="relative shrink-0 w-20 h-20 rounded-lg p-[2px] bg-gradient-to-tr from-brand via-blue-400 to-cyan-300 shadow-[0_0_8px_rgba(29,78,216,0.4)] group-hover:shadow-[0_0_12px_rgba(29,78,216,0.8)] transition-all duration-500 cursor-pointer flex items-center justify-center" onclick="openDetail('${p.id}')">
        <div class="w-full h-full bg-slate-50 rounded-[6px] overflow-hidden relative flex items-center justify-center p-0.5">
          <img src="${p.image || 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=200&auto=format&fit=crop'}" alt="${p.name}" class="w-full h-full object-contain group-hover:scale-110 transition-transform duration-500 mix-blend-multiply drop-shadow-sm">
          <div class="absolute top-0 left-0 w-full h-1/3 bg-gradient-to-b from-white/80 to-transparent opacity-70 pointer-events-none"></div>
        </div>
        <div class="absolute -top-1 -right-1 bg-brand text-white text-[7px] font-bold px-1 py-0.5 rounded shadow-sm z-10 border border-white">تقسيط</div>
      </div>
      
      <div class="flex-1 min-w-0 flex flex-col justify-between py-0.5">
        <div>
          <div class="flex justify-between items-start">
            <h3 class="text-xs font-extrabold text-royal line-clamp-1 cursor-pointer hover:text-brand transition-colors" onclick="openDetail('${p.id}')">${p.name}</h3>
            <button onclick="event.stopPropagation(); shareProductById('${p.id}')" class="text-slate-300 hover:text-brand transition-colors shrink-0 p-0.5" title="مشاركة">
              <i class="fa-solid fa-share-nodes text-[9px]"></i>
            </button>
          </div>
          <p class="text-slate-400 text-[9px] line-clamp-1 mt-0.5">${p.description || 'لا يوجد وصف.'}</p>
        </div>
        
        <div class="flex items-end justify-between mt-1">
          <div class="flex flex-col">
            <span class="text-sm font-extrabold text-brand block leading-none" dir="ltr">$${p.priceUSD || '0'}</span>
          </div>
          
          <button class="bg-brand text-white px-2 py-1 rounded-md font-bold text-[9px] hover:bg-blue-700 transition-colors shadow-glow-sm shrink-0 whitespace-nowrap" onclick="openModal('${p.id}','${p.name}')">
            <i class="fa-solid fa-cart-shopping ml-0.5"></i> اطلب
          </button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function openDetail(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  currentDetailProduct = p;
  
  const totalPrice = +p.priceUSD || 0;
  const downPayment = Math.round(totalPrice * 0.5);
  const remainingPrice = totalPrice - downPayment;

  document.getElementById('detailContent').innerHTML = `
    <div class="relative h-40 md:h-48 bg-slate-50 rounded-t-xl overflow-hidden flex items-center justify-center p-2 border-b border-slate-100">
      <img src="${p.image || 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=600&auto=format&fit=crop'}" alt="${p.name}" class="max-w-full max-h-full object-contain mix-blend-multiply drop-shadow-lg">
      <div class="absolute top-2 right-2 bg-brand text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-sm"><i class="fa-solid fa-percent ml-0.5"></i> تقسيط</div>
    </div>
    <div class="p-3">
      <h2 class="text-base font-extrabold text-royal mb-0.5">${p.name}</h2>
      <p class="text-slate-500 text-[10px] mb-2 leading-relaxed">${p.description || 'لا يوجد وصف.'}</p>
      
      <div class="bg-slate-50 rounded-lg p-2 mb-2 border border-slate-100">
        <div class="flex justify-between items-center mb-1.5">
          <div class="text-[9px] text-slate-400 font-bold">السعر الكلي</div>
          <div class="text-base font-extrabold text-royal" dir="ltr">$${totalPrice.toLocaleString()}</div>
        </div>
        
        <div class="space-y-1">
          <div class="flex justify-between text-[10px]">
            <span class="text-slate-500 font-bold">الدفعة الأولى (50%)</span>
            <span class="text-brand font-extrabold" dir="ltr">$${downPayment.toLocaleString()}</span>
          </div>
          <div class="w-full bg-slate-200 rounded-full h-1.5">
            <div class="bg-brand h-1.5 rounded-full" style="width: 50%"></div>
          </div>
          <div class="flex justify-between text-[9px] text-slate-400 pt-0.5">
            <span>المتبقي للتقسيط (50%)</span>
            <span class="font-bold" dir="ltr">$${remainingPrice.toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div class="border-t border-slate-200 pt-2 mb-2">
        <h3 class="text-[10px] font-extrabold text-royal mb-1"><i class="fa-solid fa-calculator text-brand ml-0.5"></i> احسب قسطك</h3>
        <div class="grid grid-cols-2 gap-1.5 mb-1.5">
          <div>
            <label class="text-[9px] text-slate-500 font-bold block mb-0.5">الدفعة الأولى ($) <i class="fa-solid fa-lock text-[7px] text-slate-400"></i></label>
            <input type="number" id="detailDown" value="${downPayment}" readonly class="w-full bg-slate-200 border border-slate-300 rounded-md px-1.5 py-1 text-xs text-slate-600 cursor-not-allowed">
          </div>
          <div>
            <label class="text-[9px] text-slate-500 font-bold block mb-0.5">الأشهر</label>
            <select id="detailMonths" onchange="detailCalc(${remainingPrice})" class="w-full bg-slate-50 border border-slate-200 rounded-md px-1.5 py-1 text-xs focus:outline-none focus:border-brand">
              <option value="3">3 أشهر</option><option value="6" selected>6 أشهر</option><option value="9">9 أشهر</option><option value="12">12 شهر</option><option value="18">18 شهر</option><option value="24">24 شهر</option>
            </select>
          </div>
        </div>
        <div class="bg-brand text-white rounded-lg p-2 flex justify-between items-center shadow-glow-sm">
          <span class="text-[10px] font-bold">القسط الشهري:</span>
          <strong id="detailMonthly" class="text-sm font-extrabold">$0</strong>
        </div>
      </div>
      <div class="flex gap-1.5">
        <button onclick="orderFromDetail()" class="flex-1 bg-brand text-white font-bold py-1.5 rounded-md text-xs shadow-glow-sm hover:bg-blue-700 transition-colors"><i class="fa-solid fa-cart-shopping ml-0.5"></i> اطلب الآن</button>
        <button onclick="shareProduct()" class="bg-slate-100 text-royal px-3 rounded-md text-xs font-bold hover:bg-slate-200 transition-colors" title="مشاركة"><i class="fa-solid fa-share-nodes"></i></button>
      </div>
    </div>
  `;

  const m = document.getElementById('detailModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
  
  const monthsVal = +document.getElementById('detailMonths').value || 1;
  const monthly = Math.ceil(remainingPrice / monthsVal);
  document.getElementById('detailMonthly').textContent = '$' + monthly.toLocaleString();
}

function detailCalc(remainingPrice) {
  const months = +document.getElementById('detailMonths').value || 1;
  const monthly = Math.ceil(remainingPrice / months);
  document.getElementById('detailMonthly').textContent = '$' + monthly.toLocaleString();
}

function closeDetail() {
  const m = document.getElementById('detailModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
  currentDetailProduct = null;
}

function orderFromDetail() {
  if (!currentDetailProduct) return;
  const p = currentDetailProduct;
  const months = +document.getElementById('detailMonths').value || 6;
  closeDetail();
  openModal(p.id, p.name, months);
}

function shareProductById(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const priceStr = `$${p.priceUSD || '0'}`;
  const text = `${p.name} - السعر: ${priceStr}\nتصفح الموقع: ${window.location.origin}`;
  if (navigator.share) {
    navigator.share({ title: p.name, text }).catch(() => {});
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
}

function shareProduct() {
  if (!currentDetailProduct) return;
  shareProductById(currentDetailProduct.id);
}

function calc() {
  const price = +document.getElementById('calcPrice').value || 0;
  const months = +document.getElementById('calcMonths').value || 1;
  
  const down = Math.round(price * 0.5);
  document.getElementById('calcDown').value = down;
  
  const remaining = Math.max(0, price - down);
  const monthly = remaining / months;
  
  document.getElementById('calcRemaining').textContent = '$' + remaining.toLocaleString();
  document.getElementById('calcMonthly').textContent = '$' + Math.ceil(monthly).toLocaleString();
}

document.addEventListener('input', e => { 
  if (['calcPrice','calcMonths'].includes(e.target.id)) calc(); 
});

function openModal(id, name, months) {
  const p = products.find(x => x.id === id);
  document.getElementById('orderProduct').value = id;
  document.getElementById('modalTitle').textContent = 'طلب: ' + name;
  
  // إلغاء تحديد التوصيل كخيار افتراضي
  document.getElementById('custDelivery').checked = false;
  
  if (months !== undefined) document.getElementById('custMonths').value = months;
  
  updateModalCalc();

  const modal = document.getElementById('modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function updateModalCalc() {
  const productId = document.getElementById('orderProduct').value;
  const p = products.find(x => x.id === productId);
  if (!p) return;

  // الأقساط تُحسب بناءً على سعر المنتج فقط (بدون التوصيل)
  const productPrice = (+p.priceUSD || 0);
  const downPayment = Math.round(productPrice * 0.5);
  const remaining = Math.max(0, productPrice - downPayment);
  
  const months = +document.getElementById('custMonths').value || 1;
  const monthly = Math.ceil(remaining / months);

  // تعبئة حقل الدفعة الأولى
  document.getElementById('custDown').value = downPayment;

  // تحديث صندوق الملخص (المتبقي والقسط)
  document.getElementById('modalRemaining').textContent = '$' + remaining.toLocaleString();
  document.getElementById('modalMonthly').textContent = '$' + monthly.toLocaleString();
}

function closeModal() {
  const modal = document.getElementById('modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function submitOrder(e) {
  e.preventDefault();
  
  const isDelivery = document.getElementById('custDelivery').checked;
  
  const order = {
    productId: document.getElementById('orderProduct').value,
    customerName: document.getElementById('custName').value,
    phone: document.getElementById('custPhone').value,
    city: document.getElementById('custCity').value,
    downPayment: +document.getElementById('custDown').value,
    months: +document.getElementById('custMonths').value,
    delivery: isDelivery, // إرسال حالة التوصيل للسيرفر
    deliveryFee: isDelivery ? DELIVERY_FEE : 0
  };

  const product = products.find(p => p.id === order.productId);
  // حساب الأقساط بناءً على سعر المنتج فقط
  const basePrice = product ? (+product.priceUSD || 0) : 0;
  const remainingPrice = Math.max(0, basePrice - order.downPayment);
  const monthly = Math.ceil(remainingPrice / order.months);
  
  // صياغة رسالة الواتساب مع التنبيه
  let deliveryMsg = '';
  if (isDelivery) {
    deliveryMsg = `\n🚚 خدمة التوصيل: مطلوبة (+$${DELIVERY_FEE})\n⚠️ ملاحظة: مبلغ التوصيل يُدفع فوري ولا يُضاف للقسط.`;
  } else {
    deliveryMsg = `\n🚚 خدمة التوصيل: لا (استلام من المحل)`;
  }

  try {
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) });
    const data = await res.json();

    if (data.ok) {
      document.getElementById('successOrderId').textContent = data.orderId;
      document.getElementById('successProduct').textContent = product ? product.name : 'غير محدد';
      document.getElementById('successMonthly').textContent = '$' + monthly.toLocaleString();

      const msg = `مرحباً، أريد تأكيد طلبي 🙏\n\n📦 رقم الطلب: ${data.orderId}\n🛍️ المنتج: ${product ? product.name : 'غير محدد'}\n👤 العميل: ${order.customerName}\n📱 الهاتف: ${order.phone}\n📍 المدينة: ${order.city}${deliveryMsg}\n💰 الدفعة الأولى (50%): $${Number(order.downPayment).toLocaleString()}\n📅 عدد الأشهر: ${order.months}\n💳 القسط الشهري: $${monthly.toLocaleString()}`;

      document.getElementById('successWhatsapp').href = 'https://wa.me/' + (settings.whatsapp || '') + '?text=' + encodeURIComponent(msg);

      closeModal();
      const sm = document.getElementById('successModal');
      sm.classList.remove('hidden');
      sm.classList.add('flex');
      e.target.reset();
      toast('تم استلام طلبك بنجاح ✅', 'success');
    } else { toast('حدث خطأ، يرجى المحاولة مرة أخرى', 'error'); }
  } catch (err) { toast('فشل الاتصال بالخادم', 'error'); }
}

function closeSuccess() {
  const m = document.getElementById('successModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeDetail(); closeSuccess(); closeModal(); } });
document.getElementById('searchInput').addEventListener('input', applyFilters);
document.getElementById('sortSelect').addEventListener('change', applyFilters);

init();
