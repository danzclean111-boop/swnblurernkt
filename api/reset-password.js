const admin = require("firebase-admin");
const crypto = require("crypto");

const SITE = "https://danzclean.arisu.biz.id";
const PROJECT_ID = "danzclean-auth";
const DATABASE_URL = "https://danzclean-auth-default-rtdb.asia-southeast1.firebasedatabase.app";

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

async function findByEmail(db, email) {
  const low = email.toLowerCase();
  for (const v of new Set([email, low, low.charAt(0).toUpperCase() + low.slice(1), email.toUpperCase()])) {
    const snap = await db.ref("manual_users").orderByChild("email").equalTo(v).limitToFirst(1).get();
    if (snap.exists()) {
      const [uid, data] = Object.entries(snap.val())[0];
      return { uid, data };
    }
  }
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const fail = (code, error) => res.status(code).json({ error });
  if (req.method !== "POST") return fail(405, "Method tidak diizinkan");
  if (req.headers.origin && req.headers.origin !== SITE) return fail(403, "Origin tidak diizinkan");

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const { action, email, uid, token, newPassword } = body || {};

  try {
    initAdmin();
    const db = admin.database();

    if (action === "request") {
      if (typeof email !== "string" || !email.includes("@") || email.length > 150) return fail(400, "Email tidak valid");
      const found = await findByEmail(db, email.trim());
      if (!found) return fail(404, "Email ini belum terdaftar atau memakai login Google");
      const ref = db.ref("password_resets/" + found.uid);
      const last = (await ref.get()).val();
      if (last && Date.now() - last.sentAt < 60000) return fail(429, "Tunggu 1 menit sebelum minta link lagi");
      const fresh = crypto.randomBytes(32).toString("hex");
      await ref.set({ hash: sha256(fresh), sentAt: Date.now(), expiry: Date.now() + 30 * 60 * 1000 });
      const sent = await fetch(SITE + "/vps/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: SITE, Referer: SITE + "/", "User-Agent": "DanzcleanServer/1.0" },
        body: JSON.stringify({
          type: "reset",
          targetEmail: found.data.email,
          targetName: found.data.username || "Pengguna",
          resetLink: SITE + "/login.html?reset=" + fresh + "&uid=" + found.uid
        })
      });
      if (!sent.ok) {
        await ref.remove();
        return fail(502, "Gagal mengirim email. Coba lagi nanti.");
      }
      return res.status(200).json({ ok: true });
    }

    if (action !== "check" && action !== "confirm") return fail(400, "Aksi tidak dikenal");
    if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || typeof token !== "string") {
      return fail(400, "Link tidak valid");
    }
    const ref = db.ref("password_resets/" + uid);
    const saved = (await ref.get()).val();
    if (!saved || saved.hash !== sha256(token) || Date.now() > saved.expiry) {
      return fail(403, "Link sudah kedaluwarsa atau tidak valid");
    }
    if (action === "confirm") {
      if (typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 200) {
        return fail(400, "Password minimal 6 karakter");
      }
      await db.ref("manual_users/" + uid).update({ passwordHash: sha256(newPassword), resetToken: null, resetTokenExpiry: null });
      await ref.remove();
      await db.ref("password_attempts/" + uid).remove();
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("[reset-password]", e.message);
    return fail(500, "Server gagal memproses");
  }
};
