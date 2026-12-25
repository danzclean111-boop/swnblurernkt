const admin = require("firebase-admin");
const crypto = require("crypto");

const SITE = "https://danzclean.arisu.biz.id";
const DB = "https://danzclean-auth-default-rtdb.asia-southeast1.firebasedatabase.app";
let secret = "";

function init() {
  let t = String(process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!t) throw new Error("FIREBASE_SERVICE_ACCOUNT belum diisi");
  if (t[0] !== "{") t = Buffer.from(t, "base64").toString("utf8");
  const c = JSON.parse(t);
  c.private_key = c.private_key.replace(/\\n/g, "\n");
  if (c.project_id !== "danzclean-auth") throw new Error("Service account salah project");
  secret = c.private_key;
  if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(c), databaseURL: DB });
}

class Fail extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");
const ref = (p) => admin.database().ref(p);
const read = async (p) => (await ref(p).get()).val();
const str = (v, max = 200) => (typeof v === "string" && v.length <= max ? v.trim() : "");
const okUid = (u) => /^[A-Za-z0-9_-]{1,128}$/.test(u);
const sign = (table, uid, exp, hash) => crypto.createHmac("sha256", secret).update([table, uid, exp, hash].join("|")).digest("hex");

function session(table, uid, data, withToken) {
  const { passwordHash, resetToken, resetTokenExpiry, otpMeta, token, ...out } = data;
  out.uid = uid;
  out.timestamp = Date.now();
  if (withToken) {
    const exp = Date.now() + 180 * 86400000;
    out.token = [table, uid, exp, sign(table, uid, exp, passwordHash || "")].join(".");
  }
  return out;
}

const variants = (v) => {
  const l = v.toLowerCase();
  return [...new Set([v, l, v.toUpperCase(), l.charAt(0).toUpperCase() + l.slice(1)])];
};

async function search(field, value) {
  const found = [];
  for (const table of ["users", "manual_users"]) {
    for (const v of field === "phone" ? [value] : variants(value)) {
      const snap = await ref(table).orderByChild(field).equalTo(v).get();
      snap.forEach((c) => { found.push({ table, uid: c.key, data: c.val() }); });
    }
  }
  return found;
}

const taken = async (field, value, except) => (await search(field, value)).some((f) => f.uid !== except);

async function idToken(t) {
  try { return await admin.auth().verifyIdToken(String(t)); }
  catch (e) { throw new Fail(401, "Sesi Google tidak valid. Keluar lalu masuk lagi."); }
}

async function who(b) {
  if (b.token) {
    const [table, uid, exp, sig] = String(b.token).split(".");
    if ((table === "users" || table === "manual_users") && okUid(uid || "") && Number(exp) > Date.now()) {
      const data = await read(table + "/" + uid);
      if (data) {
        const good = sign(table, uid, exp, data.passwordHash || "");
        if (sig && sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) {
          return { table, uid, data };
        }
      }
    }
  } else if (b.idToken) {
    const d = await idToken(b.idToken);
    return { table: "users", uid: d.uid, data: (await read("users/" + d.uid)) || {} };
  }
  throw new Fail(401, "Sesi sudah berakhir. Keluar dari akun lalu masuk lagi.");
}

async function checkPassword(uid, data, password) {
  const tries = ref("login_attempts/" + uid);
  const now = Date.now();
  const t = await tries.transaction((v) =>
    !v || now - v.since > 900000 ? { count: 1, since: now } : { count: v.count + 1, since: v.since });
  if (t.snapshot.val().count > 8) throw new Fail(429, "Terlalu banyak percobaan. Coba lagi 15 menit lagi.");
  if (String(data.passwordHash || "").toLowerCase() !== sha(password)) throw new Fail(403, "Password yang kamu masukkan salah.");
  await tries.remove();
}

function profileInput(b) {
  const username = str(b.username, 40);
  const phone = str(b.phone, 20);
  if (username.length < 3) throw new Fail(400, "Username minimal 3 karakter.");
  if (!/^\d{8,16}$/.test(phone)) throw new Fail(400, "Nomor HP tidak valid.");
  return { username, phone };
}

async function mustBeFree(fields, except) {
  if (fields.email && await taken("email", fields.email, except)) throw new Fail(409, "Email sudah terdaftar. Silakan masuk.");
  if (await taken("username", fields.username, except)) throw new Fail(409, "Username sudah dipakai.");
  if (await taken("phone", fields.phone, except)) throw new Fail(409, "Nomor ini sudah dipakai akun lain.");
}

const actions = {
  async login(b) {
    const id = str(b.identifier, 150).toLowerCase();
    const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
    if (!id || !password) throw new Fail(400, "Isi email/username dan password.");
    const all = [...await search("email", id), ...await search("username", id)];
    const f = all.find((x) => x.data.passwordHash) || all[0];
    if (!f) throw new Fail(404, "Email/Username belum terdaftar.");
    if (!f.data.passwordHash) throw new Fail(403, "Akun ini terdaftar lewat Google. Gunakan tombol Lanjutkan dengan Google.");
    await checkPassword(f.uid, f.data, password);
    return { session: session(f.table, f.uid, f.data, true) };
  },

  async google(b) {
    const d = await idToken(b.idToken);
    const own = await read("users/" + d.uid);
    if (own && own.phone) return { session: session("users", d.uid, own, false) };
    if (d.email && d.email_verified) {
      const m = (await search("email", d.email)).find((x) => x.table === "manual_users");
      if (m) {
        await ref("manual_users/" + m.uid + "/googleUid").set(d.uid);
        return { session: session(m.table, m.uid, m.data, true) };
      }
    }
    return { session: null };
  },

  async googleRegister(b) {
    const d = await idToken(b.idToken);
    const f = profileInput(b);
    await mustBeFree(f, d.uid);
    const data = { uid: d.uid, ...f, email: d.email || "", photo: d.picture || "", loginType: "google", timestamp: Date.now() };
    await ref("users/" + d.uid).update(data);
    return { session: data };
  },

  async check(b) {
    const field = ["email", "username", "phone"].includes(b.field) ? b.field : "";
    const value = str(b.value, 150);
    if (!field || !value) throw new Fail(400, "Data tidak lengkap");
    return { taken: await taken(field, value, str(b.exclude, 128)) };
  },

  async otp(b) {
    const f = { ...profileInput(b), email: str(b.email, 150) };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) throw new Fail(400, "Alamat email belum valid.");
    await mustBeFree(f, "");
    const r = ref("pending_register/" + sha(f.email.toLowerCase()));
    const last = (await r.get()).val();
    if (last && Date.now() - last.sentAt < 55000) throw new Fail(429, "Tunggu 1 menit sebelum minta kode lagi.");
    const code = String(crypto.randomInt(100000, 1000000));
    await r.set({ hash: sha(code), sentAt: Date.now(), tries: 0 });
    const sent = await fetch(SITE + "/vps/send-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: SITE, Referer: SITE + "/", "User-Agent": "DanzcleanServer/1.0" },
      body: JSON.stringify({ type: "otp", targetEmail: f.email, targetName: f.username, otpCode: code })
    });
    if (!sent.ok) {
      await r.remove();
      throw new Fail(502, "Gagal mengirim email OTP. Coba lagi nanti.");
    }
    return {};
  },

  async register(b) {
    const f = { ...profileInput(b), email: str(b.email, 150) };
    const password = typeof b.password === "string" ? b.password : "";
    if (password.length < 6 || password.length > 200) throw new Fail(400, "Password minimal 6 karakter.");
    const r = ref("pending_register/" + sha(f.email.toLowerCase()));
    const t = await r.child("tries").transaction((v) => (v || 0) + 1);
    const saved = (await r.get()).val();
    if (!saved || !saved.hash || Date.now() - saved.sentAt > 600000 || t.snapshot.val() > 5) {
      throw new Fail(403, "Kode OTP kedaluwarsa. Minta kode baru.");
    }
    if (saved.hash !== sha(str(b.otp, 6))) throw new Fail(403, "Kode OTP tidak cocok.");
    await mustBeFree(f, "");
    const uid = "manual_" + Date.now() + crypto.randomBytes(3).toString("hex");
    const data = { uid, ...f, photo: "", loginType: "manual", timestamp: Date.now(), passwordHash: sha(password) };
    await ref("manual_users/" + uid).set(data);
    await r.remove();
    return { session: session("manual_users", uid, data, true) };
  },

  async update(b) {
    const me = await who(b);
    const change = {};
    if (b.username !== undefined || b.phone !== undefined) {
      Object.assign(change, profileInput(b));
      if (change.username !== me.data.username && await taken("username", change.username, me.uid)) throw new Fail(409, "Username sudah dipakai.");
      if (change.phone !== me.data.phone && await taken("phone", change.phone, me.uid)) throw new Fail(409, "Nomor ini sudah dipakai akun lain.");
    }
    if (typeof b.photo === "string" && b.photo.length <= 600000) change.photo = b.photo;
    if (!Object.keys(change).length) throw new Fail(400, "Tidak ada perubahan.");
    await ref(me.table + "/" + me.uid).update(change);
    return { fields: change };
  },

  async password(b) {
    const me = await who(b);
    const next = typeof b.newPassword === "string" ? b.newPassword : "";
    if (next.length < 6 || next.length > 200) throw new Fail(400, "Password baru minimal 6 karakter.");
    await checkPassword(me.uid, me.data, String(b.oldPassword || ""));
    await ref(me.table + "/" + me.uid).update({ passwordHash: sha(next) });
    return { session: session(me.table, me.uid, { ...me.data, passwordHash: sha(next) }, true) };
  },

  async delete(b) {
    const me = await who(b);
    await ref(me.table + "/" + me.uid).remove();
    return {};
  },

  async adminPassword(b) {
    const d = await idToken(b.idToken);
    const owners = String(process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
    if (!d.email_verified || !owners.includes(String(d.email).toLowerCase())) throw new Fail(403, "Akun ini bukan akun owner.");
    const uid = str(b.uid, 128);
    const next = typeof b.newPassword === "string" ? b.newPassword : "";
    if (!okUid(uid) || next.length < 6 || next.length > 200) throw new Fail(400, "Password minimal 6 karakter.");
    for (const table of ["users", "manual_users"]) {
      if (await read(table + "/" + uid)) {
        await ref(table + "/" + uid).update({ passwordHash: sha(next) });
        await ref("login_attempts/" + uid).remove();
        return {};
      }
    }
    throw new Fail(404, "Akun tidak ditemukan.");
  }
};

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method tidak diizinkan" });
  if (req.headers.origin && req.headers.origin !== SITE) return res.status(403).json({ error: "Origin tidak diizinkan" });
  try {
    let b = req.body;
    if (typeof b === "string") b = JSON.parse(b);
    b = b || {};
    if (!Object.prototype.hasOwnProperty.call(actions, b.action)) throw new Fail(400, "Aksi tidak dikenal");
    init();
    return res.status(200).json({ ok: true, ...(await actions[b.action](b)) });
  } catch (e) {
    if (e instanceof Fail) return res.status(e.code).json({ error: e.message });
    console.error("[account]", e.message);
    return res.status(500).json({ error: "Server gagal memproses" });
  }
};
