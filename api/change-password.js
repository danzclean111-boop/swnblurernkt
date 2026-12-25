const admin = require("firebase-admin");
const crypto = require("crypto");

const PROJECT_ID = "danzclean-auth";
const DATABASE_URL = "https://danzclean-auth-default-rtdb.asia-southeast1.firebasedatabase.app";
const ALLOWED_ORIGINS = ["https://danzclean.arisu.biz.id"];
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

function initAdmin() {
  if (admin.apps.length) return;
  let text = String(process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!text) throw new Error("FIREBASE_SERVICE_ACCOUNT belum diisi");
  if (text[0] !== "{") text = Buffer.from(text, "base64").toString("utf8");
  const cred = JSON.parse(text);
  if (cred.private_key) cred.private_key = cred.private_key.replace(/\\n/g, "\n");
  if (cred.project_id !== PROJECT_ID) throw new Error("Service account salah project");
  admin.initializeApp({ credential: admin.credential.cert(cred), databaseURL: DATABASE_URL });
}

const sha256 = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method tidak diizinkan" });

  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.indexOf(origin) === -1) {
    return res.status(403).json({ error: "Origin tidak diizinkan" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const { uid, oldPassword, newPassword } = body || {};

  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
      typeof oldPassword !== "string" || !oldPassword || oldPassword.length > 200) {
    return res.status(400).json({ error: "Data tidak lengkap" });
  }
  if (typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 200) {
    return res.status(400).json({ error: "Password baru minimal 6 karakter" });
  }

  try {
    initAdmin();
    const db = admin.database();
    const userRef = db.ref("manual_users/" + uid);
    const tryRef = db.ref("password_attempts/" + uid);
    const now = Date.now();

    const attempt = await tryRef.transaction((v) => {
      if (!v || now - v.since > LOCK_MS) return { count: 1, since: now };
      return { count: v.count + 1, since: v.since };
    });
    if (attempt.snapshot.val().count > MAX_FAILS) {
      return res.status(429).json({ error: "Terlalu banyak percobaan. Coba lagi 15 menit lagi." });
    }

    const stored = (await userRef.child("passwordHash").get()).val();
    if (!stored || String(stored).toLowerCase() !== sha256(oldPassword)) {
      return res.status(403).json({ error: "Password saat ini salah" });
    }

    await userRef.update({ passwordHash: sha256(newPassword), resetToken: null, resetTokenExpiry: null });
    await tryRef.remove();
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("[change-password]", e.message);
    return res.status(500).json({ error: "Server gagal memproses" });
  }
};
