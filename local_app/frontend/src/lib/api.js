export function getAuthToken() {
  return localStorage.getItem("fitk_token") || "";
}

export function setAuthToken(tok) {
  if (tok) localStorage.setItem("fitk_token", tok);
  else localStorage.removeItem("fitk_token");
}

const GAS_WEBAPP_URL = import.meta.env.VITE_GAS_WEBAPP_URL || "";
const BOOTSTRAP_CACHE_KEY = "fitk_bootstrap_swr_v1";
const BOOTSTRAP_TTL_MS = 120 * 1000;

let _activeRequests = 0;
const _loadingListeners = new Set();

export function subscribeApiLoading(fn) {
  _loadingListeners.add(fn);
  return () => _loadingListeners.delete(fn);
}

function _bumpLoading(delta) {
  _activeRequests = Math.max(0, _activeRequests + delta);
  const busy = _activeRequests > 0;
  _loadingListeners.forEach((fn) => {
    try {
      fn(busy, _activeRequests);
    } catch (_) {}
  });
}

export function getBootstrapCached() {
  try {
    const raw = localStorage.getItem(BOOTSTRAP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data) return null;
    return {
      data: parsed.data,
      fresh: Date.now() - Number(parsed.ts || 0) < BOOTSTRAP_TTL_MS,
    };
  } catch (_) {
    return null;
  }
}

export function setBootstrapCached(data) {
  try {
    localStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch (_) {}
}

export function invalidateBootstrapCache() {
  try {
    localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
  } catch (_) {}
}

export async function apiRequest(url, options = {}) {
  const tok = getAuthToken();
  const method = (options.method || "GET").toUpperCase();
  const bodyObj = options.body && typeof options.body === "object" ? options.body : undefined;
  const silent = Boolean(options.silent);

  if (!silent) _bumpLoading(1);
  try {
    // Mode 1: Running embedded inside Google Apps Script HtmlService
    if (typeof window !== "undefined" && window.google?.script?.run) {
      return await new Promise((resolve, reject) => {
        const [rawPath, rawQs] = String(url).split("?");
        window.google.script.run
          .withSuccessHandler((resStr) => {
            const parsed = typeof resStr === "string" ? JSON.parse(resStr) : resStr;
            if (parsed && parsed.error) reject(new Error(parsed.error));
            else resolve(parsed);
          })
          .withFailureHandler((err) => reject(new Error(err?.message || String(err))))
          .apiProxy(
            JSON.stringify({
              method,
              path: rawPath,
              query: rawQs || "",
              token: tok,
              body: bodyObj || {},
            })
          );
      });
    }

    // Mode 2: External React host talking to deployed Google Apps Script Web App URL
    if (GAS_WEBAPP_URL) {
      const [rawPath, rawQs] = String(url).split("?");
      const res = await fetch(GAS_WEBAPP_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          method,
          path: rawPath,
          query: rawQs || "",
          token: tok,
          body: bodyObj || {},
        }),
      });
      const parsed = await res.json();
      if (!res.ok || (parsed && parsed.error)) {
        throw new Error((parsed && parsed.error) || `HTTP Error ${res.status}`);
      }
      return parsed;
    }

    // Mode 3: Local Python/SQLite backend (/api/...)
    const headers = { ...(options.headers || {}) };
    if (tok) headers.Authorization = `Bearer ${tok}`;

    const fetchOpts = { ...options, headers };
    if (bodyObj && !(bodyObj instanceof FormData)) {
      headers["Content-Type"] = "application/json; charset=utf-8";
      fetchOpts.body = JSON.stringify(bodyObj);
    }

    const res = await fetch(url, fetchOpts);
    const ctype = res.headers.get("content-type") || "";
    const data = ctype.includes("application/json") ? await res.json() : await res.text();
    if (!res.ok) {
      throw new Error((data && data.error) || `HTTP Error ${res.status}`);
    }
    return data;
  } finally {
    if (!silent) _bumpLoading(-1);
  }
}

export function applyTextCase(value, mode, preserveTrailingSpace = false) {
  const str = String(value ?? "");
  if (mode === "UPPER") return str.toUpperCase();
  if (mode === "LOWER") return str.toLowerCase();
  if (mode === "TITLE") {
    const out = str.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    return preserveTrailingSpace ? out : out.trim();
  }
  return str;
}

const INDO_MONTHS = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function formatDateIndoDisplay(val) {
  const s = String(val ?? "").trim();
  const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mIso) {
    const mIdx = parseInt(mIso[2], 10);
    return `${parseInt(mIso[3], 10)} ${INDO_MONTHS[mIdx] || mIso[2]} ${mIso[1]}`;
  }
  return s;
}

export function toIsoDateInput(val) {
  const s = String(val ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mIndo = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (mIndo) {
    const mIdx = INDO_MONTHS.findIndex((nm) => nm.toLowerCase() === mIndo[2].toLowerCase());
    if (mIdx > 0) {
      return `${mIndo[3]}-${String(mIdx).padStart(2, "0")}-${String(mIndo[1]).padStart(2, "0")}`;
    }
  }
  return "";
}

export function extractOtherText(val, rawOther = "") {
  if (val === "__OTHER__") return rawOther;
  return val;
}
