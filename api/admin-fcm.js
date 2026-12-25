const admin = require('firebase-admin');

const SITE = 'https://danzclean.arisu.biz.id';
const TOPIC = 'danz_push';

function init() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    });
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const origin = req.headers.origin;
  if (origin && origin !== SITE) return res.status(403).json({ error: 'Origin ditolak' });

  try {
    init();

    const input = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (input.chat) {
      const to = String(input.chat);
      if (!/^(admin|u_[A-Za-z0-9_.~-]{1,128})$/.test(to)) return res.status(400).json({ error: 'tujuan tidak valid' });
      await admin.messaging().send({
        topic: 'chat_' + to,
        data: { type: 'chat' },
        android: { priority: 'high', ttl: 24 * 60 * 60 * 1000 },
      });
      return res.status(200).json({ ok: true });
    }

    const auth = req.headers.authorization || '';
    const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!idToken) return res.status(401).json({ error: 'Belum login' });

    const decoded = await admin.auth().verifyIdToken(idToken);
    const owners = (process.env.ADMIN_EMAILS || '')
      .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    const email = (decoded.email || '').toLowerCase();
    if (!decoded.email_verified || !owners.includes(email)) {
      return res.status(403).json({ error: 'Bukan akun owner' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const key = String(body.key || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) return res.status(400).json({ error: 'key tidak valid' });

    const id = await admin.messaging().send({
      topic: TOPIC,
      data: { type: 'push', key },
      android: { priority: 'high', ttl: 24 * 60 * 60 * 1000 },
    });
    return res.status(200).json({ ok: true, id });
  } catch (e) {
    return res.status(500).json({ error: String((e && e.message) || e) });
  }
};
