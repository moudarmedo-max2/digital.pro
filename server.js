const express = require('express');
const session = require('express-session');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const crypto = require('crypto'); // أضفنا هذه المكتبة

const app = express();
const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, 'data');
if (!fs.existsSync(DATA)) fs.mkdirSync(DATA);

const UPLOADS = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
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
app.set('trust proxy', true);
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

// === تتبع الزوار ===
app.get('/', async (req, res) => {
  if (!req.session.visited) {
    req.session.visited = true;
    let ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    if (ip && ip.includes(',')) ip = ip.split(',')[0];
    
    // محاولة جلب الموقع
    let location = 'غير معروف';
    try {
      if (ip !== '::1' && ip !== '127.0.0.1') {
        const geoRes = await fetch(`https://ipwho.is/${ip}`);
        const geoData = await geoRes.json();
        if (geoData.success) location = `${geoData.country} - ${geoData.city}`;
      }
    } catch (e) {}

    const msg = `👁️ *زائر جديد (مجهول)*\n🌐 *الآي بي:* \`${ip}\`\n📍 *الموقع:* ${location}\n💻 *الجهاز:* ${req.headers['user-agent']?.includes('iPhone') ? 'آيفون' : 'أندرويد/كمبيوتر'}`;
    sendTelegramMessage(msg);
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

// === التحقق من تسجيل الدخول عبر تلجرام ===
app.post('/api/telegram-login', (req, res) => {
  const { hash, ...data } = req.body;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return res.status(500).json({ ok: false });

  const secret = crypto.createHash('sha256').update(botToken).digest();
  const checkString = Object.keys(data).sort().map(k => `${k}=${data[k]}`).join('\n');
  const hmac = crypto.createHmac('sha256', secret).update(checkString).digest('hex');

  if (hmac === hash) {
    // الحفظ في الجلسة
    req.session.telegramUser = data;
    
    // إرسال إشعار لك بالزائر الحقيقي
    const msg = `🔐 *زائر قام بتسجيل الدخول عبر تلجرام!*\n\n` +
                `👤 *الاسم:* ${data.first_name} ${data.last_name || ''}\n` +
                `🏷️ *المعرف (Username):* @${data.username || 'لا يوجد'}\n` +
                `🆔 *الآيدي:* \`${data.id}\``;
    sendTelegramMessage(msg);

    res.json({ ok: true, user: data });
  } else {
    res.status(401).json({ ok: false, error: 'بيانات غير صالحة' });
  }
});

// === API عام ===
app.get('/api/products', (req, res) => res.json(read('products')));
app.get('/api/settings', (req, res) => { const { adminPassword, ...s } = read('settings', {}); res.json(s); });

// === استقبال الطلبات ===
app.post('/api/orders', async (req, res) => {
  const orders = read('orders');
  const order = { id: 'ORD' + Date.now(), ...req.body, status: 'pending', createdAt: new Date().toISOString() };
  
  // إضافة بيانات تلجرام للطلب إن وجدت
  if (req.session.telegramUser) {
    order.telegramUsername = req.session.telegramUser.username;
    order.telegramId = req.session.telegramUser.id;
  }

  orders.push(order);
  write('orders', orders);

  try {
    const products = read('products');
    const product = products.find(p => p.id === order.productId);
    const pName = product ? product.name : 'غير معروف';
    
    let tgInfo = req.session.telegramUser ? `\n🏷️ *تلجرام:* @${req.session.telegramUser.username || req.session.telegramUser.id}` : '';

    const msg = `🚨 *طلب جديد!*\n\n📦 *المنتج:* ${pName}\n👤 *الاسم:* ${order.customerName}\n📱 *الهاتف:* ${order.phone}${tgInfo}\n💰 *الدفعة:* $${order.downPayment}\n📅 *الأشهر:* ${order.months}`;
    sendTelegramMessage(msg);
  } catch (err) {}

  res.json({ ok: true, orderId: order.id });
});

// ... (باقي مسارات Auth والمنتجات والإعدادات كما هي) ...
const admin = (req, res, next) => req.session.isAdmin ? next() : res.status(401).json({ error: 'غير مصرح' });
app.post('/api/login', (req, res) => { const s = read('settings', {}); if (req.body.password === (s.adminPassword || 'admin123')) { req.session.isAdmin = true; res.json({ ok: true }); } else res.status(401).json({ error: 'كلمة مرور خاطئة' }); });
app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ ok: true }); });
app.get('/api/auth', (req, res) => res.json({ isAdmin: !!req.session.isAdmin }));
app.post('/api/upload', admin, upload.single('image'), (req, res) => { if (!req.file) return res.status(400).json({ error: 'لم يتم اختيار صورة' }); res.json({ ok: true, url: '/uploads/' + req.file.filename }); });
app.post('/api/products', admin, (req, res) => { const products = read('products'); const p = { id: Date.now().toString(), ...req.body, createdAt: new Date().toISOString() }; products.push(p); write('products', products); res.json(p); });
app.put('/api/products/:id', admin, (req, res) => { const products = read('products'); const i = products.findIndex(p => p.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'غير موجود' }); products[i] = { ...products[i], ...req.body }; write('products', products); res.json(products[i]); });
app.delete('/api/products/:id', admin, (req, res) => { write('products', read('products').filter(p => p.id !== req.params.id)); res.json({ ok: true }); });
app.get('/api/orders', admin, (req, res) => res.json(read('orders')));
app.put('/api/orders/:id', admin, (req, res) => { const orders = read('orders'); const i = orders.findIndex(o => o.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'غير موجود' }); orders[i] = { ...orders[i], ...req.body }; write('orders', orders); res.json(orders[i]); });
app.put('/api/settings', admin, (req, res) => { const current = read('settings', {}); write('settings', { ...current, ...req.body }); res.json({ ok: true }); });

app.listen(PORT, '0.0.0.0', () => console.log('✅ السيرفر يعمل على المنفذ ' + PORT));
