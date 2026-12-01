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
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + ext);
  }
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
    siteName: 'Digital pro',
    phone: '+963 999 999 999',
    whatsapp: '963999999999',
    address: 'النبك - ريف دمشق',
    adminPassword: 'admin123',
    currency: 'ل.س'
  });
}

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.set('trust proxy', true); // هام جداً لمعرفة IP الحقيقي خلف Render
app.use(session({
  secret: 'change-this-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 86400000 }
}));

app.use(express.static(path.join(__dirname, 'public')));

// دالة مساعدة لإرسال رسائل التلجرام
async function sendTelegramMessage(text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) return;

  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text, parse_mode: 'Markdown' })
    });
  } catch (err) {
    console.error('فشل إرسال إشعار تلجرام:', err);
  }
}

// === تتبع الزوار ===
app.get('/', async (req, res) => {
  // إذا كانت هذه أول زيارة في الجلسة (لتجنب إزعاج البوت مع كل تحديث)
  if (!req.session.visited) {
    req.session.visited = true;

    // استخراج IP الحقيقي
    let ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    if (ip && ip.includes(',')) ip = ip.split(',')[0]; // في حال وجود بروكسي
    if (ip === '::1' || ip === '127.0.0.1') ip = 'محلي';

    const userAgent = req.headers['user-agent'] || 'غير معروف';
    
    // تحديد الجهاز والمتصفح بشكل مبسط
    let device = 'كمبيوتر';
    if (/android/i.test(userAgent)) device = 'أندرويد 📱';
    if (/iphone|ipad|ipod/i.test(userAgent)) device = 'آيفون 📱';
    
    let browser = 'أخرى';
    if (/chrome/i.test(userAgent) && !/edg/i.test(userAgent)) browser = 'Chrome';
    if (/safari/i.test(userAgent) && !/chrome/i.test(userAgent)) browser = 'Safari';
    if (/firefox/i.test(userAgent)) browser = 'Firefox';
    if (/edg/i.test(userAgent)) browser = 'Edge';

    // جلب الموقع الجغرافي من الـ IP
    let location = 'غير معروف';
    try {
      if (ip !== 'محلي') {
        const geoRes = await fetch(`http://ip-api.com/json/${ip}?fields=country,city,isp`);
        const geoData = await geoRes.json();
        if (geoData.status === 'success') {
          location = `${geoData.country} - ${geoData.city} (${geoData.isp})`;
        }
      }
    } catch (e) {
      console.error('فشل جلب الموقع');
    }

    const msg = `👁️ *زائر جديد دخل الموقع!*\n\n` +
                `🌐 *الآي بي (IP):* \`${ip}\`\n` +
                `📍 *الموقع:* ${location}\n` +
                `💻 *الجهاز:* ${device}\n` +
                `🌍 *المتصفح:* ${browser}\n` +
                `⏰ *الوقت:* ${new Date().toLocaleString('ar-SY')}`;

    sendTelegramMessage(msg); // إرسال الإشعار في الخلفية
  }

  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const admin = (req, res, next) =>
  req.session.isAdmin ? next() : res.status(401).json({ error: 'غير مصرح' });

// === API عام ===
app.get('/api/products', (req, res) => res.json(read('products')));
app.get('/api/settings', (req, res) => {
  const { adminPassword, ...s } = read('settings', {});
  res.json(s);
});

// === استقبال الطلبات ===
app.post('/api/orders', async (req, res) => {
  const orders = read('orders');
  const order = {
    id: 'ORD' + Date.now(),
    ...req.body,
    status: 'pending',
    createdAt: new Date().toISOString()
  };
  orders.push(order);
  write('orders', orders);

  try {
    const products = read('products');
    const product = products.find(p => p.id === order.productId);
    const pName = product ? product.name : 'غير معروف';
    
    const msg = `🚨 *طلب جديد في المتجر!*\n\n` +
                `📦 *المنتج:* ${pName}\n` +
                `👤 *الاسم:* ${order.customerName}\n` +
                `📱 *الهاتف:* ${order.phone}\n` +
                `📍 *المدينة:* ${order.city}\n` +
                `💰 *الدفعة الأولى:* $${Number(order.downPayment).toLocaleString()}\n` +
                `📅 *الأشهر:* ${order.months}\n` +
                `🚚 *التوصيل:* ${order.delivery ? 'نعم (+$2)' : 'لا'}\n\n` +
                `🔗 _رقم الطلب: ${order.id}_`;

    sendTelegramMessage(msg);
  } catch (err) {
    console.error('فشل إرسال إشعار الطلب:', err);
  }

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

// === رفع الصور ===
app.post('/api/upload', admin, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'لم يتم اختيار صورة' });
  res.json({ ok: true, url: '/uploads/' + req.file.filename });
});

// === إدارة المنتجات ===
app.post('/api/products', admin, (req, res) => {
  const products = read('products');
  const p = { id: Date.now().toString(), ...req.body, createdAt: new Date().toISOString() };
  products.push(p);
  write('products', products);
  res.json(p);
});
app.put('/api/products/:id', admin, (req, res) => {
  const products = read('products');
  const i = products.findIndex(p => p.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  products[i] = { ...products[i], ...req.body };
  write('products', products);
  res.json(products[i]);
});
app.delete('/api/products/:id', admin, (req, res) => {
  write('products', read('products').filter(p => p.id !== req.params.id));
  res.json({ ok: true });
});

// === إدارة الطلبات ===
app.get('/api/orders', admin, (req, res) => res.json(read('orders')));
app.put('/api/orders/:id', admin, (req, res) => {
  const orders = read('orders');
  const i = orders.findIndex(o => o.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  orders[i] = { ...orders[i], ...req.body };
  write('orders', orders);
  res.json(orders[i]);
});

// === الإعدادات ===
app.put('/api/settings', admin, (req, res) => {
  const current = read('settings', {});
  write('settings', { ...current, ...req.body });
  res.json({ ok: true });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('✅ السيرفر يعمل على: http://localhost:' + PORT);
});
