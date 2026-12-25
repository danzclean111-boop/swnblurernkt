(function () {
    "use strict";

    var tripped = false;

    function punish() {
        if (tripped) return;
        tripped = true;
        try { document.documentElement.innerHTML = ""; } catch (e) {}
        location.replace("about:blank");
    }

    function blockKeys(event) {
        var key = (event.key || "").toLowerCase();
        if (
            event.key === "F12" ||
            (event.ctrlKey && event.shiftKey && ["i", "j", "c"].indexOf(key) !== -1) ||
            (event.ctrlKey && (key === "u" || key === "s")) ||
            (event.metaKey && event.altKey && ["i", "j", "c", "u"].indexOf(key) !== -1)
        ) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    
    function hasInjectedConsole() {
        return !!(window.eruda || window.VConsole || window.vConsole ||
            document.querySelector("#eruda, #__vconsole, #FirebugUI"));
    }

    
    function debuggerOpen() {
        var start = performance.now();
        debugger;
        return performance.now() - start > 200;
    }

    function check() {
        if (tripped || document.visibilityState !== "visible") return;
        if (hasInjectedConsole() || debuggerOpen()) punish();
    }

    document.addEventListener("keydown", blockKeys, true);
    document.addEventListener("contextmenu", function (e) { e.preventDefault(); }, true);

    check();
    setInterval(check, 1000);
})();
