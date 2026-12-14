// Alamat VPS diambil dari Environment Variable VPS_API di Vercel.
// Kalau variable kosong, dipakai alamat bawaan di bawah.
const VPS_API = (process.env.VPS_API || "http://danz-api-all.arisu.biz.id:10547").trim().replace(/\/+$/, "");

export const config = {
  "cleanUrls": true,
  "redirects": [
    {
      "source": "/(.*)",
      "has": [
        {
          "type": "header",
          "key": "user-agent",
          "value": "(?i)(curl|wget|python|go-http-client|postman|sqlmap|nikto|scrapy|aiohttp|httpx|node-fetch|dirsearch|libwww|java)"
        }
      ],
      "destination": "https://http.cat/403",
      "permanent": false
    }
  ],
  "rewrites": [
    {
      "source": "/__/auth/:path*",
      "destination": "https://danzclean-auth.firebaseapp.com/__/auth/:path*"
    },
    {
      "source": "/vps/:path*",
      "destination": `${VPS_API}/:path*`
    }
  ]
};
