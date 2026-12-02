const express = require('express');
const session = require('express-session');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, 'data');
if (!fs.existsSync(DATA)) fs.mkdirSync(DATA);

const UPLOADS = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname))
});
const upload = multer({ storage });

function read(name, def = []) {
  const f = path.join(DATA, name + '.json');
  if (!fs.existsSync(f)) return def;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; }
}
function write(name, data) {
  fs.writeFileSync(path.join(DATA, name + '.json'), JSON.stringify(data, null, 2));
}

if (!fs.existsSync(path.join(DATA, 'settings.json'))) {
  write('settings', {
    siteName: 'Digital pro', phone: '+963 999 999 999', whatsapp: '963999999999',
    address: 'النبك - ريف دمشق', adminPassword: 'admin123', currency: 'ل.س'
  });
}

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.set('trust proxy', true); // هام جداً لمعرفة IP الحقيقي
app.use(session({
  secret: 'change-this-secret-2024', resave: false, saveUninitialized: false, cookie: { maxAge: 86400000 }
}));

async function sendTelegramMessage(text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text, parse_mode: 'Markdown' })
    });
  } catch (err) { console.error('فشل إرسال إشعار تلجرام:', err); }
}

// === تتبع الزوار بدقة عالية ===
app.get('/', async (req, res) => {
  if (!req.session.visited) {
    req.session.visited = true;
    
    // 1. استخراج الآي بي الحقيقي
    let ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    if (ip && ip.includes(',')) ip = ip.split(',')[0].trim();
    if (ip === '::1' || ip === '127.0.0.1') ip = 'Localhost';

    // 2. تحليل جهاز الزائر
    const ua = req.headers['user-agent'] || '';
    let device = 'كمبيوتر 🖥️';
    if (/mobile/i.test(ua)) device = 'هاتف 📱';
    if (/tablet|ipad/i.test(ua)) device = 'تابلت 📟';
    
    let os = 'نظام غير معروف';
    if (/windows/i.test(ua)) os = 'Windows';
    else if (/mac/i.test(ua)) os = 'MacOS';
    else if (/android/i.test(ua)) os = 'Android';
    else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
    else if (/linux/i.test(ua)) os = 'Linux';

    let browser = 'متصفح غير معروف';
    if (/chrome/i.test(ua) && !/edg/i.test(ua)) browser = 'Google Chrome';
    else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari';
    else if (/firefox/i.test(ua)) browser = 'Firefox';
    else if (/edg/i.test(ua)) browser = 'Microsoft Edge';

    // 3. جلب الموقع الجغرافي (بخدمة أدق)
    let location = 'غير معروف 🌐';
    let isVPN = false;
    try {
      if (ip !== 'Localhost') {
        const geoRes = await fetch(`https://ipapi.co/${ip}/json/`);
        const geoData = await geoRes.json();
        
        if (!geoData.error) {
          location = `${geoData.country_name || geoData.country} - ${geoData.city || geoData.region}`;
          // إذا كانت الشركة المزودة هي جوجل أو أمازون أو Cloudflare، فهذا يعني غالباً VPN
          if (geoData.org && (geoData.org.includes('Google') || geoData.org.includes('Amazon') || geoData.org.includes('Cloudflare'))) {
             isVPN = true;
          }
        }
      }
    } catch (e) { console.error('GeoIP Error'); }

    // 4. صياغة الرسالة بشكل احترافي وواضح
    let msg = `👁️ *زائر جديد دخل الموقع!*\n\n`;
    msg += `🌐 *الآي بي:* \`${ip}\`\n`;
    msg += `📍 *الموقع:* ${location} ${isVPN ? '⚠️ (VPN محتمل)' : ''}\n`;
    msg += `💻 *الجهاز:* ${device} - ${os}\n`;
    msg += `🌍 *المتصفح:* ${browser}\n`;
    msg += `⏰ *الوقت:* ${new Date().toLocaleString('ar-SY')}\n\n`;
    msg += `ℹ️ _ملاحظة: لا يمكن معرفة اسم أو يوزر تلجرام الزائر إلا إذا قام بتسجيل الدخول._`;

    sendTelegramMessage(msg);
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

const admin = (req, res, next) => req.session.isAdmin ? next() : res.status(401).json({ error: 'غير مصرح' });

app.get('/api/products', (req, res) => res.json(read('products')));
app.get('/api/banners', (req, res) => res.json(read('banners')));
app.get('/api/settings', (req, res) => { const { adminPassword, ...s } = read('settings', {}); res.json(s); });

// === استقبال الطلبات ===
app.post('/api/orders', async (req, res) => {
  const orders = read('orders');
  const order = { id: 'ORD' + Date.now(), ...req.body, status: 'pending', createdAt: new Date().toISOString() };
  orders.push(order);
  write('orders', orders);
  
  try {
    const products = read('products');
    const product = products.find(p => p.id === order.productId);
    const pName = product ? product.name : 'غير معروف';
    const type = order.isBooking ? 'حجز' : 'طلب';
    
    // إضافة تفاصيل التوصيل
    let deliveryInfo = order.delivery ? `نعم (+$${order.deliveryFee})` : 'لا (استلام)';

    const msg = `🚨 *${type} جديد!*\n\n` +
                `📦 *المنتج:* ${pName}\n` +
                `👤 *الاسم:* ${order.customerName}\n` +
                `📱 *الهاتف:* ${order.phone}\n` +
                `📍 *المدينة:* ${order.city}\n` +
                `🚚 *التوصيل:* ${deliveryInfo}\n` +
                `💰 *الدفعة الأولى:* $${Number(order.downPayment).toLocaleString()}\n` +
                `📅 *الأشهر:* ${order.months}`;
    sendTelegramMessage(msg);
  } catch (err) {}
  
  res.json({ ok: true, orderId: order.id });
});

// === Auth ===
app.post('/api/login', (req, res) => {
  const s = read('settings', {});
  if (req.body.password === (s.adminPassword || 'admin123')) {
    req.session.isAdmin = true;
    res.json({ ok: true });
  } else res.status(401).json({ error: 'كلمة مرور خاطئة' });
});
app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ ok: true }); });
app.get('/api/auth', (req, res) => res.json({ isAdmin: !!req.session.isAdmin }));

// === رفع الصور والبانرات ===
app.post('/api/upload', admin, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'لم يتم اختيار صورة' });
  res.json({ ok: true, url: '/uploads/' + req.file.filename });
});

app.post('/api/banners', admin, (req, res) => {
  const banners = read('banners');
  const b = { id: Date.now().toString(), url: req.body.url };
  banners.push(b); write('banners', banners); res.json(b);
});
app.delete('/api/banners/:id', admin, (req, res) => {
  write('banners', read('banners').filter(b => b.id !== req.params.id)); res.json({ ok: true });
});

// === إدارة المنتجات والطلبات والإعدادات ===
app.post('/api/products', admin, (req, res) => {
  const products = read('products');
  const p = { id: Date.now().toString(), ...req.body, createdAt: new Date().toISOString() };
  products.push(p); write('products', products); res.json(p);
});
app.put('/api/products/:id', admin, (req, res) => {
  const products = read('products'); const i = products.findIndex(p => p.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  products[i] = { ...products[i], ...req.body }; write('products', products); res.json(products[i]);
});
app.delete('/api/products/:id', admin, (req, res) => {
  write('products', read('products').filter(p => p.id !== req.params.id)); res.json({ ok: true });
});

app.get('/api/orders', admin, (req, res) => res.json(read('orders')));
app.put('/api/orders/:id', admin, (req, res) => {
  const orders = read('orders'); const i = orders.findIndex(o => o.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  orders[i] = { ...orders[i], ...req.body }; write('orders', orders); res.json(orders[i]);
});
app.put('/api/settings', admin, (req, res) => {
  const current = read('settings', {}); write('settings', { ...current, ...req.body }); res.json({ ok: true });
});

app.listen(PORT, '0.0.0.0', () => console.log('✅ السيرفر يعمل على المنفذ ' + PORT));
