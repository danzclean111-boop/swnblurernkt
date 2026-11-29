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

    var maintenance = null;
    var blocked = null;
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
        if (!document.getElementById(STYLE_ID)) {
            var st = document.createElement("style");
            st.id = STYLE_ID;
            st.textContent =
                "#" + OVERLAY_ID + "{position:fixed;inset:0;z-index:2147483647;overflow-y:auto;color:#fff;" +
                "background-color:#070a13;background-image:radial-gradient(900px 520px at 8% -6%,rgba(77,124,255,.14) 0%,transparent 62%),radial-gradient(760px 480px at 96% 104%,rgba(54,226,168,.07) 0%,transparent 60%);" +
                "font-family:'Plus Jakarta Sans','Inter',system-ui,sans-serif}" +
                "#" + OVERLAY_ID + ".dzg-blocked{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 24px;text-align:center;background:#070a13}" +
                "#" + OVERLAY_ID + " .dzg-msg{width:100%;margin:2px 0 22px;padding:16px 18px;border-radius:18px;font-size:19px;font-weight:800;line-height:1.45;color:#fff;white-space:pre-wrap;word-break:break-word;" +
                "background:linear-gradient(135deg,rgba(76,125,255,.22),rgba(54,226,168,.14));border:1px solid rgba(115,165,255,.35);box-shadow:0 0 24px rgba(76,125,255,.18)}" +
                "#" + OVERLAY_ID + " .dzg-dots{display:flex;gap:9px;justify-content:center;margin-bottom:16px}" +
                "#" + OVERLAY_ID + " .dzg-dots span{width:11px;height:11px;border-radius:50%;background:#73a5ff;animation:dzgBounce 1.1s ease-in-out infinite}" +
                "#" + OVERLAY_ID + " .dzg-dots span:nth-child(2){animation-delay:.15s;background:#8fb0ff}" +
                "#" + OVERLAY_ID + " .dzg-dots span:nth-child(3){animation-delay:.3s;background:#36e2a8}" +
                "#" + OVERLAY_ID + " .dzg-bar{width:100%;max-width:240px;height:6px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin-bottom:24px}" +
                "#" + OVERLAY_ID + " .dzg-bar span{display:block;width:40%;height:100%;border-radius:99px;background:linear-gradient(90deg,#4d7cff,#36e2a8);animation:dzgSlide 1.4s ease-in-out infinite}" +
                "#" + OVERLAY_ID + " .dzg-info{width:100%;max-width:300px;height:52px;border:none;border-radius:16px;font-size:15px;font-weight:800;color:#fff;cursor:pointer;background:linear-gradient(135deg,#4d7cff,#6a5cff);box-shadow:0 8px 24px rgba(77,124,255,.35)}" +
                "#" + OVERLAY_ID + " .dzg-pop{position:fixed;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(3,5,12,.72);backdrop-filter:blur(6px)}" +
                "#" + OVERLAY_ID + " .dzg-pop-box{width:100%;max-width:360px;padding:26px 22px;border-radius:26px;text-align:center;background:linear-gradient(145deg,rgba(14,18,45,.98),rgba(6,9,24,.98));border:1px solid rgba(255,255,255,.08)}" +
                "#" + OVERLAY_ID + " .dzg-pop-title{font-size:20px;font-weight:800;margin-bottom:12px}" +
                "#" + OVERLAY_ID + " .dzg-pop-text{font-size:16px;font-weight:700;line-height:1.55;margin-bottom:10px;white-space:pre-wrap;word-break:break-word}" +
                "#" + OVERLAY_ID + " .dzg-pop-sub{font-size:13px;color:#aeb8e8;line-height:1.6;margin-bottom:20px}" +
                "#" + OVERLAY_ID + " .dzg-pop-btn{width:100%;height:48px;border:none;border-radius:14px;font-weight:800;font-size:14px;color:#fff;cursor:pointer;background:linear-gradient(135deg,#4d7cff,#6a5cff)}" +
                "@keyframes dzgBounce{0%,80%,100%{transform:translateY(0);opacity:.5}40%{transform:translateY(-9px);opacity:1}}" +
                "@keyframes dzgSlide{0%{transform:translateX(-110%)}100%{transform:translateX(260%)}}" +
                "html.dz-guard-lock,html.dz-guard-lock body{overflow:hidden!important}";
            (document.head || document.documentElement).appendChild(st);
        }
        var hasCss = false;
        for (var i = 0; i < document.styleSheets.length; i++) {
            var h = document.styleSheets[i].href || "";
            if (h.indexOf("style.css") !== -1) { hasCss = true; break; }
        }
        if (!hasCss && !document.getElementById("dzGuardCss")) {
            var lk = document.createElement("link");
            lk.id = "dzGuardCss";
            lk.rel = "stylesheet";
            lk.href = "/style.css";
            (document.head || document.documentElement).appendChild(lk);
        }
    }

    var ICON_MT = '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 1 4.9-4.9l-2.7 2.7 1.6 1.6 2.7-2.7a4 4 0 0 1-4.9 4.9L7 17.1a2.1 2.1 0 1 1-3-3z"/></svg>';
    var ICON_BL = '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m5.3 5.3 13.4 13.4"/></svg>';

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

        if (mode === "blocked") {
            ov.className = "dzg-blocked";
            ov.innerHTML =
                '<div style="width:84px;height:84px;margin-bottom:18px;border-radius:50%;display:grid;place-items:center;color:#ff5d73;background:rgba(255,93,115,.12);box-shadow:0 0 0 6px rgba(255,93,115,.06);">' + ICON_BL + '</div>' +
                '<div style="font-size:24px;font-weight:800;margin-bottom:10px;background:linear-gradient(135deg,#ffffff,#ff8fa0);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">Akun Kamu Diblokir</div>' +
                '<div id="dzgBlockedDesc" style="color:#b6bedf;font-size:14px;max-width:360px;line-height:1.7;margin-bottom:26px;">Akun ini telah diblokir oleh admin dan tidak bisa lagi mengakses layanan danzclean.<span id="dzgReason"></span><br><br>Jika kamu merasa ini kesalahan, silakan hubungi admin.</div>' +
                '<button id="dzgLogoutBtn" type="button" style="background:#ff5d73;color:#fff;border:none;min-height:48px;padding:14px 30px;border-radius:14px;font-weight:700;font-size:14px;cursor:pointer;">LOGOUT</button>';
            if (blocked.reason) {
                var rs = ov.querySelector("#dzgReason");
                rs.appendChild(document.createElement("br"));
                rs.appendChild(document.createElement("br"));
                var bb = document.createElement("b");
                bb.textContent = "Alasan:";
                rs.appendChild(bb);
                rs.appendChild(document.createTextNode(" " + blocked.reason));
            }
            ov.querySelector("#dzgLogoutBtn").addEventListener("click", logout);
        } else {
            var page = el("div", "maintenance-page");
            for (var i = 0; i < 7; i++) page.appendChild(el("div", "line"));

            var card = el("div", "maintenance-card");
            var ic = el("div", "icon"); ic.innerHTML = ICON_MT; card.appendChild(ic);

            var title = el("div", "maintenance-title");
            title.appendChild(document.createTextNode("Perbaikan"));
            title.appendChild(document.createElement("br"));
            title.appendChild(document.createTextNode("Danzclean"));
            card.appendChild(title);

            var img = safeImage(maintenance.image);
            if (img) {
                var wrap = el("div", "maintenance-image-wrapper");
                var im = el("img", "maintenance-image");
                im.alt = "";
                im.src = img;
                wrap.appendChild(im);
                card.appendChild(wrap);
            }

            var msgText = maintenance.message || "Website sedang perbaikan";
            card.appendChild(el("div", "dzg-msg", msgText));

            var dots = el("div", "dzg-dots");
            for (var d = 0; d < 3; d++) dots.appendChild(el("span"));
            card.appendChild(dots);

            var bar = el("div", "dzg-bar");
            bar.appendChild(el("span"));
            card.appendChild(bar);

            var info = el("button", "dzg-info", "Informasi");
            info.type = "button";
            info.addEventListener("click", function () {
                var pop = el("div", "dzg-pop");
                var box = el("div", "dzg-pop-box");
                box.appendChild(el("div", "dzg-pop-title", "Informasi"));
                box.appendChild(el("div", "dzg-pop-text", msgText));
                box.appendChild(el("div", "dzg-pop-sub", "Halaman akan terbuka otomatis setelah perbaikan selesai."));
                var ok = el("button", "dzg-pop-btn", "OKE");
                ok.type = "button";
                ok.addEventListener("click", function () { pop.remove(); });
                pop.addEventListener("click", function (e) { if (e.target === pop) pop.remove(); });
                box.appendChild(ok);
                pop.appendChild(box);
                ov.appendChild(pop);
            });
            card.appendChild(info);
            page.appendChild(card);
            ov.appendChild(page);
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

    var started = false;
    function start() {
        if (started) return;
        started = true;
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

    if (document.readyState === "complete") start();
    else {
        window.addEventListener("load", start);
        setTimeout(start, 8000);
    }
})();
