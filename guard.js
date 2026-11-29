(function () {
    "use strict";

    var EXEMPT = ["/danzclean", "/danzclean.html", "/login", "/login.html", "/diblokir", "/diblokir.html"];
    var path = location.pathname.replace(/\/+$/, "").toLowerCase() || "/";
    if (EXEMPT.indexOf(path) !== -1) return;
    if (window.__dzGuardLoaded) return;
    window.__dzGuardLoaded = true;

    var CACHE_KEY = "dz_guard_cache";
    var APP_NAME = "dzGuardApp";
    var OVERLAY_ID = "dzGuardOverlay";

    var maintenance = null;   // {enabled, message, image}
    var blocked = null;       // {blocked, reason}
    var listeningUid = null;
    var offBlocked = null;

    function getUid() {
        try {
            var d = JSON.parse(localStorage.getItem("danzclean_logged_user") || "null");
            return d && d.uid ? String(d.uid) : null;
        } catch (e) { return null; }
    }
    function isOwner() {
        try { return localStorage.getItem("isOwner") === "true"; } catch (e) { return false; }
    }
    function safeImage(src) {
        src = String(src || "");
        return /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(src) || /^https:\/\//i.test(src) ? src : "";
    }
    function logout() {
        try {
            localStorage.removeItem("danzclean_logged_user");
            localStorage.removeItem("isOwner");
            localStorage.removeItem("isOwnerFor");
        } catch (e) {}
        function go() { location.replace("/login.html"); }
        try {
            if (window.firebase && firebase.auth) { firebase.auth().signOut().then(go, go); return; }
        } catch (e) {}
        go();
    }

    function saveCache() {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({
                uid: getUid(),
                m: maintenance && maintenance.enabled === true ? maintenance : null,
                b: blocked && blocked.blocked ? blocked : null
            }));
        } catch (e) {}
    }
    function loadCache() {
        try {
            var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
            if (!c) return;
            maintenance = c.m || null;
            if (c.uid && c.uid === getUid()) blocked = c.b || null;
        } catch (e) {}
    }

    var STYLE_ID = "dzGuardStyle";
    function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return;
        var st = document.createElement("style");
        st.id = STYLE_ID;
        st.textContent =
            "#" + OVERLAY_ID + "{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;" +
            "padding:28px 22px;box-sizing:border-box;text-align:center;overflow-y:auto;color:#fff;" +
            "background:radial-gradient(circle at 50% 0%,#141a3d 0%,#070a13 60%);" +
            "font-family:'Plus Jakarta Sans','Inter',system-ui,sans-serif}" +
            "#" + OVERLAY_ID + " .dzg-ico{width:84px;height:84px;margin-bottom:18px;border-radius:50%;display:grid;place-items:center}" +
            "#" + OVERLAY_ID + " .dzg-ico.mt{color:#7aa2ff;background:rgba(76,125,255,.14);box-shadow:0 0 0 6px rgba(76,125,255,.07)}" +
            "#" + OVERLAY_ID + " .dzg-ico.bl{color:#ff5d73;background:rgba(255,93,115,.12);box-shadow:0 0 0 6px rgba(255,93,115,.06)}" +
            "#" + OVERLAY_ID + " .dzg-img{width:100%;max-width:300px;max-height:360px;object-fit:contain;border-radius:22px;margin-bottom:18px;" +
            "box-shadow:0 10px 35px rgba(0,0,0,.35),0 0 25px rgba(76,125,255,.15)}" +
            "#" + OVERLAY_ID + " .dzg-title{font-size:26px;font-weight:800;line-height:1.25;margin-bottom:10px;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}" +
            "#" + OVERLAY_ID + " .dzg-title.mt{background-image:linear-gradient(135deg,#fff,#8fb0ff)}" +
            "#" + OVERLAY_ID + " .dzg-title.bl{background-image:linear-gradient(135deg,#fff,#ff8fa0)}" +
            "#" + OVERLAY_ID + " .dzg-desc{color:#b6bedf;font-size:14.5px;line-height:1.7;max-width:380px;white-space:pre-wrap;word-break:break-word}" +
            "#" + OVERLAY_ID + " .dzg-btn{margin-top:26px;background:#ff5d73;color:#fff;border:none;min-height:48px;padding:14px 30px;border-radius:14px;font-weight:700;font-size:14px;cursor:pointer}" +
            "html.dz-guard-lock,html.dz-guard-lock body{overflow:hidden!important}";
        (document.head || document.documentElement).appendChild(st);
    }

    var ICON_MT = '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6.5a4 4 0 0 1 4.9-4.9l-2.7 2.7 1.6 1.6 2.7-2.7a4 4 0 0 1-4.9 4.9L7 17.1a2.1 2.1 0 1 1-3-3z"/></svg>';
    var ICON_BL = '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="m5.3 5.3 13.4 13.4"/></svg>';

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function render() {
        var mode = null;
        if (isOwner()) mode = null;
        else if (blocked && blocked.blocked) mode = "blocked";
        else if (maintenance && maintenance.enabled === true) mode = "maintenance";

        var old = document.getElementById(OVERLAY_ID);

        if (!mode) {
            if (old) old.remove();
            document.documentElement.classList.remove("dz-guard-lock");
            return;
        }

        var sig = mode + "|" + (mode === "blocked" ? (blocked.reason || "") : (maintenance.message || "") + "|" + (maintenance.image || "").length);
        if (old && old.getAttribute("data-sig") === sig) return;
        if (old) old.remove();

        ensureStyle();
        var ov = el("div");
        ov.id = OVERLAY_ID;
        ov.setAttribute("data-sig", sig);
        ov.setAttribute("role", "alertdialog");
        ov.setAttribute("aria-modal", "true");

        if (mode === "blocked") {
            var ic = el("div", "dzg-ico bl"); ic.innerHTML = ICON_BL; ov.appendChild(ic);
            ov.appendChild(el("div", "dzg-title bl", "Akun Kamu Diblokir"));
            var d = el("div", "dzg-desc", "Akun ini telah diblokir oleh admin dan tidak bisa lagi mengakses layanan danzclean." +
                (blocked.reason ? "\n\nAlasan: " + blocked.reason : "") +
                "\n\nJika kamu merasa ini kesalahan, silakan hubungi admin.");
            ov.appendChild(d);
            var b = el("button", "dzg-btn", "LOGOUT");
            b.type = "button";
            b.addEventListener("click", logout);
            ov.appendChild(b);
        } else {
            var img = safeImage(maintenance.image);
            if (img) {
                var im = el("img", "dzg-img");
                im.alt = "";
                im.src = img;
                ov.appendChild(im);
            } else {
                var ic2 = el("div", "dzg-ico mt"); ic2.innerHTML = ICON_MT; ov.appendChild(ic2);
            }
            ov.appendChild(el("div", "dzg-title mt", "Sedang Perbaikan"));
            ov.appendChild(el("div", "dzg-desc", maintenance.message || "Website sedang diperbaiki"));
        }

        (document.body || document.documentElement).appendChild(ov);
        if (ov.parentNode !== document.documentElement) document.documentElement.appendChild(ov);
        document.documentElement.classList.add("dz-guard-lock");
    }

    function renderWhenReady() {
        if (document.documentElement) render();
    }

    function loadScript(src) {
        return new Promise(function (res, rej) {
            var s = document.createElement("script");
            s.src = src;
            s.onload = res;
            s.onerror = function () { rej(new Error("gagal memuat " + src)); };
            document.head.appendChild(s);
        });
    }

    function sdkBase() {
        var v = (window.firebase && String(firebase.SDK_VERSION || "")) || "";
        return v.indexOf("8.") === 0
            ? { app: "firebase-app.js", db: "firebase-database.js", ver: "8.10.1" }
            : { app: "firebase-app-compat.js", db: "firebase-database-compat.js", ver: "9.23.0" };
    }

    function ensureSdk() {
        var chain = Promise.resolve();
        if (!window.firebase || !firebase.initializeApp) {
            chain = chain.then(function () {
                return loadScript("https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js");
            }).then(function () {
                return loadScript("https://www.gstatic.com/firebasejs/9.23.0/firebase-app-check-compat.js");
            });
        }
        chain = chain.then(function () {
            if (firebase.database) return;
            var b = sdkBase();
            return loadScript("https://www.gstatic.com/firebasejs/" + b.ver + "/" + b.db);
        });
        chain = chain.then(function () {
            if (typeof FIREBASE_CONFIG_AUTH !== "undefined") return;
            return loadScript("/firebase-config.js");
        });
        return chain;
    }

    function getDb() {
        var cfg = FIREBASE_CONFIG_AUTH;
        var app = null;
        firebase.apps.forEach(function (a) {
            if (!app && a.options && a.options.projectId === cfg.projectId) app = a;
        });
        if (!app) {
            app = firebase.initializeApp(cfg, APP_NAME);
            try {
                if (!firebase.__dzAppCheckWrapped && typeof APPCHECK_SITE_KEYS !== "undefined" && typeof firebase.appCheck === "function") {
                    var key = APPCHECK_SITE_KEYS[cfg.projectId];
                    if (key && key.indexOf("ISI_") !== 0) {
                        var p = firebase.appCheck.ReCaptchaEnterpriseProvider
                            ? new firebase.appCheck.ReCaptchaEnterpriseProvider(key) : key;
                        firebase.appCheck(app).activate(p, true);
                    }
                }
            } catch (e) {}
        }
        return app.database();
    }

    function watchBlocked(db) {
        var uid = getUid();
        if (uid === listeningUid) return;
        if (offBlocked) { offBlocked(); offBlocked = null; }
        listeningUid = uid;
        if (!uid) {
            blocked = null;
            saveCache();
            renderWhenReady();
            return;
        }
        var ref = db.ref("blocked_users/" + uid);
        var cb = ref.on("value", function (snap) {
            blocked = snap.val();
            saveCache();
            renderWhenReady();
        }, function (err) { console.warn("[guard] blocked_users:", err && err.message); });
        offBlocked = function () { ref.off("value", cb); };
    }

    function start() {
        ensureSdk().then(function () {
            var db = getDb();

            db.ref("maintenance").on("value", function (snap) {
                maintenance = snap.val();
                saveCache();
                renderWhenReady();
            }, function (err) { console.warn("[guard] maintenance:", err && err.message); });

            watchBlocked(db);

            var last = getUid() + "|" + isOwner();
            setInterval(function () {
                var now = getUid() + "|" + isOwner();
                if (now === last) return;
                last = now;
                watchBlocked(db);
                renderWhenReady();
            }, 1000);
            window.addEventListener("storage", function () {
                watchBlocked(db);
                renderWhenReady();
            });
        }).catch(function (e) {
            console.warn("[guard]", e && e.message);
        });
    }

    loadCache();
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderWhenReady);
    }
    renderWhenReady();
    new MutationObserver(function () {
        if (!isOwner() && ((blocked && blocked.blocked) || (maintenance && maintenance.enabled === true))) {
            if (!document.getElementById(OVERLAY_ID)) renderWhenReady();
        }
    }).observe(document.documentElement, { childList: true });

    start();
})();
