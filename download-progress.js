// Tombol unduh dengan progres asli: file diambil dulu, lalu disimpan ke perangkat.
// Menggantikan forceDownload bawaan halaman.
window.forceDownload = async function (fileUrl, fileName, btn) {
    if (btn.dataset.busy) return;
    btn.dataset.busy = "1";
    btn.disabled = true;
    const label = btn.innerText;

    function save(href, name) {
        const a = document.createElement("a");
        a.href = href;
        a.download = name;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    // Nama file dari server (parameter n) lebih diutamakan.
    let name = fileName || "danzclean_file";
    try {
        name = new URL(fileUrl, location.href).searchParams.get("n") || name;
    } catch {}

    try {
        btn.innerText = "Menyiapkan...";
        const response = await fetch(fileUrl);
        if (!response.ok) throw new Error("HTTP " + response.status);

        const total = Number(response.headers.get("content-length")) || 0;
        const reader = response.body.getReader();
        const chunks = [];
        let loaded = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            loaded += value.length;
            if (total) {
                const percent = Math.min(100, Math.floor((loaded / total) * 100));
                btn.innerText = "Mengunduh " + percent + "%";
                btn.style.backgroundImage =
                    "linear-gradient(90deg, rgba(0,0,0,.25) " + percent + "%, transparent " + percent + "%)";
            } else {
                btn.innerText = "Mengunduh " + (loaded / 1048576).toFixed(1) + " MB";
            }
        }

        const blob = new Blob(chunks, { type: response.headers.get("content-type") || "application/octet-stream" });
        const objectUrl = URL.createObjectURL(blob);
        save(objectUrl, name);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
        btn.innerText = "Selesai ✓";
    } catch (error) {
        console.error(error);
        // Kalau tidak bisa diambil lewat fetch, serahkan ke unduhan biasa milik browser.
        save(fileUrl, name);
        btn.innerText = "Membuka unduhan...";
    }

    setTimeout(() => {
        btn.innerText = label;
        btn.style.backgroundImage = "";
        btn.disabled = false;
        delete btn.dataset.busy;
    }, 2000);
};
