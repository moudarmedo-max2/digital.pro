const express = require('express');
const compression = require('compression');
const session = require('express-session');
const path = require('path');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const mongoose = require('mongoose');
const MongoStore = require('connect-mongo');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;

if (MONGODB_URI) {
  mongoose.connect(MONGODB_URI).then(() => console.log('✅ متصل بقاعدة البيانات MongoDB بنجاح'));
} else {
  console.error('❌ تنبيه: لم يتم العثور على MONGODB_URI');
}

// --- قاعدة البيانات الأساسية للموقع ---
const StateSchema = new mongoose.Schema({ data: Object });
const State = mongoose.model('State', StateSchema);

// --- 👑 قاعدة بيانات المحادثات 👑 ---
const ChatSchema = new mongoose.Schema({
  chatId: { type: String, required: true, index: true },
  sender: { type: String, enum: ['user', 'admin'], required: true },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});
const Chat = mongoose.model('Chat', ChatSchema);

async function read(name, def = []) {
  try {
    const state = await State.findOne();
    if (!state || !state.data[name]) return def;
    return state.data[name];
  } catch (err) { return def; }
}

async function write(name, data) {
  try {
    let state = await State.findOne();
    if (!state) state = new State({ data: {} });
    state.data[name] = data;
    state.markModified('data');
    await state.save();
  } catch (err) { console.error('DB Write Error:', err); }
}

async function initDB() {
  if (!MONGODB_URI) return;
  const state = await State.findOne();
  if (!state) {
    await State.create({
      data: {
        products: [], banners: [], orders: [], promos: [],
        settings: {
          siteName: 'Digital pro', phone: '+963 999 999 999', whatsapp: '963999999999',
          address: 'النبك - ريف دمشق', adminPassword: 'admin123', currency: 'ل.س'
        }
      }
    });
    console.log('✅ تم إنشاء قاعدة البيانات الأولية');
  }
}
initDB();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: { folder: 'digital_pro_uploads', allowed_formats: ['jpg', 'png', 'jpeg', 'webp'], resource_type: 'auto' },
});
const upload = multer({ storage: storage });

app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.set('trust proxy', true);

app.use(session({
  secret: 'change-this-secret-2024',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: MONGODB_URI }),
  cookie: { maxAge: 86400000 }
}));

async function sendTelegramMessage(text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN || '9180082468:AAGJLj_dLxNqx5X7eQxoEO4_YxJHA2wMgPI';
  const chatId = process.env.TELEGRAM_CHAT_ID || '5785915708';
  if (!botToken || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text, parse_mode: 'Markdown' })
    });
  } catch (err) { console.error('فشل إرسال إشعار تلجرام:', err); }
}

app.get('/', async (req, res) => {
  if (!req.session.visited) {
    req.session.visited = true;
    let ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    if (ip && ip.includes(',')) ip = ip.split(',')[0].trim();
    if (ip === '::1' || ip === '127.0.0.1') ip = 'Localhost';
    const ua = req.headers['user-agent'] || '';
    let device = 'كمبيوتر 🖥️';
    if (/mobile/i.test(ua)) device = 'هاتف 📱';
    if (/tablet|ipad/i.test(ua)) device = 'تابلت 📟';
    let location = 'غير معروف 🌐';
    try {
      if (ip !== 'Localhost') {
        const geoRes = await fetch(`https://ipapi.co/${ip}/json/`);
        const geoData = await geoRes.json();
        if (!geoData.error) location = `${geoData.country_name || geoData.country} - ${geoData.city || geoData.region}`;
      }
    } catch (e) {}
    let msg = `👁️ *زائر جديد دخل الموقع!*\n\n🌐 *الآي بي:* \`${ip}\`\n📍 *الموقع:* ${location}\n💻 *الجهاز:* ${device}\n⏰ *الوقت:* ${new Date().toLocaleString('ar-SY')}`;
    sendTelegramMessage(msg);
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

const admin = (req, res, next) => req.session.isAdmin ? next() : res.status(401).json({ error: 'غير مصرح' });

app.get('/api/track/:id', async (req, res) => {
  try {
    const orders = await read('orders');
    const order = orders.find(o => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'لم يتم العثور على طلب بهذا الرقم.' });
    
    const products = await read('products');
    const product = products.find(p => p.id === order.productId);
    
    res.json({
      id: order.id,
      customerName: order.customerName,
      city: order.city,
      status: order.status,
      paymentMethod: order.paymentMethod,
      createdAt: order.createdAt,
      productName: product ? product.name : 'منتج غير معروف',
      months: order.months,
      downPayment: order.downPayment
    });
  } catch (err) {
    res.status(500).json({ error: 'حدث خطأ في الخادم' });
  }
});

app.get('/api/products', async (req, res) => res.json(await read('products')));

app.get('/api/banners', async (req, res) => {
  try {
    const result = await cloudinary.api.resources_by_tag('banner', { max_results: 20 });
    const banners = result.resources.map(img => ({ id: img.public_id, url: img.secure_url }));
    res.json(banners);
  } catch (err) { res.json([]); }
});

app.get('/api/settings', async (req, res) => { const { adminPassword, ...s } = await read('settings', {}); res.json(s); });

app.post('/api/orders', async (req, res) => {
  const orders = await read('orders');
  const { txid, paymentMethod } = req.body;

  if (txid && txid.trim() !== '') {
    const isDuplicate = orders.some(o => o.txid === txid.trim());
    if (isDuplicate) {
      return res.status(400).json({ error: 'رقم المعاملة (TXID) هذا مستخدم مسبقاً في طلب آخر.' });
    }
  }

  const order = { 
    id: 'ORD' + Date.now(), 
    ...req.body, 
    txid: txid ? txid.trim() : null,
    paymentMethod: paymentMethod || 'transfer',
    status: paymentMethod === 'usdt' ? 'pending_verification' : 'pending',
    createdAt: new Date().toISOString() 
  };
  
  orders.push(order);
  await write('orders', orders);

  try {
    const products = await read('products');
    const productIndex = products.findIndex(p => p.id === order.productId);
    if (productIndex !== -1 && products[productIndex].stock !== undefined && products[productIndex].stock > 0) {
      products[productIndex].stock -= 1;
      await write('products', products);
    }
  } catch(e) { console.error('Error updating stock:', e); }

  try {
    const products = await read('products');
    const product = products.find(p => p.id === order.productId);
    const pName = product ? product.name : 'غير معروف';
    const type = order.isBooking ? 'حجز' : 'طلب';
    let deliveryInfo = order.delivery ? `نعم (+$${order.deliveryFee})` : 'لا (استلام)';
    const msg = `🚨 *${type} جديد!*\n\n📦 *المنتج:* ${pName}\n👤 *الاسم:* ${order.customerName}\n📱 *الهاتف:* ${order.phone}\n📍 *المدينة:* ${order.city}\n🚚 *التوصيل:* ${deliveryInfo}\n💰 *الدفعة الأولى:* $${Number(order.downPayment).toLocaleString()}\n📅 *الأشهر:* ${order.months}\n💳 *طريقة الدفع:* ${paymentMethod === 'usdt' ? 'USDT' : 'حوالة'}\n${txid ? `🔗 *TXID:* \`${txid}\`` : ''}`;
    sendTelegramMessage(msg);
  } catch (err) {}
  res.json({ ok: true, orderId: order.id });
});

app.post('/api/login', async (req, res) => {
  const s = await read('settings', {});
  if (req.body.password === (s.adminPassword || 'admin123')) {
    req.session.isAdmin = true; res.json({ ok: true });
  } else res.status(401).json({ error: 'كلمة مرور خاطئة' });
});
app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ ok: true }); });
app.get('/api/auth', (req, res) => res.json({ isAdmin: !!req.session.isAdmin }));

app.post('/api/upload', admin, (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) return res.status(500).json({ error: 'حدث خطأ: ' + err.message });
    if (!req.file) return res.status(400).json({ error: 'لم يتم استلام أي صورة.' });
    res.json({ ok: true, url: req.file.path });
  });
});

app.post('/api/banners', admin, (req, res) => { res.json({ ok: true }); });
app.delete('/api/banners/:id', admin, async (req, res) => {
  try { await cloudinary.uploader.destroy(req.params.id); res.json({ ok: true }); } catch (err) { res.status(500).json({ error: 'حدث خطأ' }); }
});

app.post('/api/products', admin, async (req, res) => {
  const products = await read('products');
  const p = { id: Date.now().toString(), stock: 10, ...req.body, createdAt: new Date().toISOString() };
  products.push(p); await write('products', products); res.json(p);
});
app.put('/api/products/:id', admin, async (req, res) => {
  const products = await read('products'); const i = products.findIndex(p => p.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  products[i] = { ...products[i], ...req.body }; await write('products', products); res.json(products[i]);
});
app.delete('/api/products/:id', admin, async (req, res) => {
  await write('products', (await read('products')).filter(p => p.id !== req.params.id)); res.json({ ok: true });
});

app.get('/api/orders', admin, async (req, res) => res.json(await read('orders')));
app.put('/api/orders/:id', admin, async (req, res) => {
  const orders = await read('orders'); const i = orders.findIndex(o => o.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  orders[i] = { ...orders[i], ...req.body }; await write('orders', orders); res.json(orders[i]);
});
app.delete('/api/orders/:id', admin, async (req, res) => {
  let orders = await read('orders');
  orders = orders.filter(o => o.id !== req.params.id);
  await write('orders', orders);
  res.json({ ok: true });
});

// 👑 مسار مسح كل الطلبات (جديد) 👑
app.delete('/api/orders/all', admin, async (req, res) => {
  try {
    await write('orders', []);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/settings', admin, async (req, res) => {
  const current = await read('settings', {}); await write('settings', { ...current, ...req.body }); res.json({ ok: true });
});

// ==========================================
// 👑 روابط الكوبونات 👑
// ==========================================
app.get('/api/promos', admin, async (req, res) => res.json(await read('promos', [])));
app.post('/api/promos', admin, async (req, res) => {
  const promos = await read('promos', []);
  promos.push(req.body);
  await write('promos', promos);
  res.json({ ok: true });
});
app.delete('/api/promos/:code', admin, async (req, res) => {
  let promos = await read('promos', []);
  promos = promos.filter(p => p.code !== req.params.code);
  await write('promos', promos);
  res.json({ ok: true });
});

// ==========================================
// 👑 روابط نظام المحادثة الحية 👑
// ==========================================
app.post('/api/chat/send', async (req, res) => {
  try {
    const { chatId, text, sender } = req.body;
    const newMsg = new Chat({ chatId, text, sender });
    await newMsg.save();

    if (sender === 'user') {
      const msgText = `🔔 *رسالة جديدة من زبون* 🔔\n🆔 *رقم المحادثة:* \`${chatId}\`\n💬 *الرسالة:* ${text}\n\n👉 افتح لوحة الإدارة: admin.html`;
      sendTelegramMessage(msgText);
    }
    res.json({ success: true, message: newMsg });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/chat/messages/:chatId', async (req, res) => {
  try {
    const messages = await Chat.find({ chatId: req.params.chatId }).sort({ createdAt: 1 });
    res.json(messages);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/admin/chats', async (req, res) => {
  try {
    const chats = await Chat.aggregate([
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$chatId", lastMessage: { $first: "$text" }, lastTime: { $first: "$createdAt" } } },
      { $sort: { lastTime: -1 } }
    ]);
    res.json(chats);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/chat/message/:msgId', admin, async (req, res) => {
  try {
    await Chat.findByIdAndDelete(req.params.msgId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 👑 مسار مسح كل المحادثات (جديد) 👑
app.delete('/api/admin/chats/all', admin, async (req, res) => {
  try {
    await Chat.deleteMany({}); 
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => console.log('✅ السيرفر يعمل على المنفذ ' + PORT));
