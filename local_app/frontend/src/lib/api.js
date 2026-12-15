export const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const USER_CACHE_KEY = "fitk_user_cache_v1";
const LAST_ACTIVITY_KEY = "fitk_last_activity_ts";

export function getAuthToken() {
  return localStorage.getItem("fitk_token") || "";
}

export function setAuthToken(tok) {
  if (tok) {
    localStorage.setItem("fitk_token", tok);
    touchUserActivity();
  } else {
    localStorage.removeItem("fitk_token");
  }
}

export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function setCachedUser(u) {
  try {
    if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch (_) {}
}

export function touchUserActivity(ts = Date.now()) {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(ts));
  } catch (_) {}
}

export function getLastActivityTs() {
  try {
    const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
    return raw ? Number(raw) : 0;
  } catch (_) {
    return 0;
  }
}

export function isSessionIdleExpired() {
  const tok = getAuthToken();
  if (!tok) return false;
  const last = getLastActivityTs();
  if (!last) return false;
  return Date.now() - last > IDLE_TIMEOUT_MS;
}

export function clearAuthSession() {
  try {
    localStorage.removeItem("fitk_token");
    localStorage.removeItem(USER_CACHE_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch (_) {}
}

const DEV_PREVIEW_KEY_SS = "fitk_dev_preview_key_v1";

export function getDevPreviewKey() {
  try {
    return sessionStorage.getItem(DEV_PREVIEW_KEY_SS) || "";
  } catch (_) {
    return "";
  }
}

export function setDevPreviewKey(val) {
  try {
    const clean = String(val || "").trim();
    if (clean) sessionStorage.setItem(DEV_PREVIEW_KEY_SS, clean);
    else sessionStorage.removeItem(DEV_PREVIEW_KEY_SS);
  } catch (_) {}
}

export function clearDevPreviewKey() {
  try {
    sessionStorage.removeItem(DEV_PREVIEW_KEY_SS);
  } catch (_) {}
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
  const devKey = getDevPreviewKey();
  const method = (options.method || "GET").toUpperCase();
  const bodyObj = options.body && typeof options.body === "object" ? options.body : undefined;
  const silent = Boolean(options.silent);
  const [rawPath, rawQs] = String(url).split("?");
  let finalQs = rawQs || "";
  if (devKey && !/(?:^|&)dev=/.test(finalQs)) {
    finalQs = finalQs ? `${finalQs}&dev=${encodeURIComponent(devKey)}` : `dev=${encodeURIComponent(devKey)}`;
  }

  if (!silent) _bumpLoading(1);
  try {
    // Mode 1: Running embedded inside Google Apps Script HtmlService
    if (typeof window !== "undefined" && window.google?.script?.run) {
      return await new Promise((resolve, reject) => {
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
              query: finalQs,
              token: tok,
              body: bodyObj || {},
            })
          );
      });
    }

    // Mode 2: External React host talking to deployed Google Apps Script Web App URL
    if (GAS_WEBAPP_URL) {
      const payloadJson = JSON.stringify({
        method,
        path: rawPath,
        query: finalQs,
        token: tok,
        body: bodyObj || {},
      });
      const doGasFetch = async () => {
        const res = await fetch(GAS_WEBAPP_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: payloadJson,
        });
        const txt = await res.text();
        let parsed;
        try {
          parsed = JSON.parse(txt);
        } catch (_) {
          throw new Error(
            res.ok
              ? "Server mengembalikan respons non-JSON. Silakan coba lagi."
              : `HTTP Error ${res.status}`
          );
        }
        if (!res.ok || (parsed && parsed.error)) {
          throw new Error((parsed && parsed.error) || `HTTP Error ${res.status}`);
        }
        return parsed;
      };
      try {
        const out = await doGasFetch();
        if (!silent) touchUserActivity();
        return out;
      } catch (err) {
        // Retry once cleanly on transient network/cold-start failure for safe reads
        if (method === "GET" && /Failed to fetch|NetworkError|non-JSON/i.test(String(err?.message || ""))) {
          await new Promise((r) => setTimeout(r, 350));
          return await doGasFetch();
        }
        throw err;
      }
    }

    // Mode 3: Local Python/SQLite backend (/api/...)
    const headers = { ...(options.headers || {}) };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    if (devKey) headers["X-Dev-Key"] = devKey;

    const fetchOpts = { ...options, headers };
    if (bodyObj && !(bodyObj instanceof FormData)) {
      headers["Content-Type"] = "application/json; charset=utf-8";
      fetchOpts.body = JSON.stringify(bodyObj);
    }

    const fetchUrl = finalQs ? `${rawPath}?${finalQs}` : rawPath;
    const res = await fetch(fetchUrl, fetchOpts);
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

const ACRONYM_WORDS = new Set([
  "FITK", "UIN", "PGMI", "PIAUD", "PAUD", "PBA", "PBI", "PBSI", "PMTK", "PBIO", "PKIM", "PFIS",
  "MPI", "PAI", "TBIN", "TMTK", "IPS", "IPA", "PPKN", "BK", "SD", "SMP", "SMA", "SMK", "MA",
  "MTS", "MI", "RA", "TK", "S1", "S2", "S3", "D3", "D4", "SK", "SKL", "KRS", "KHS", "KTM",
  "KTP", "KK", "SIM", "STNK", "NIM", "NIP", "NIDN", "IPK", "TU", "LPDP", "BAZNAS", "BUMN",
  "PNS", "ASN", "PPPK", "BPJS", "NPWP", "RI", "DKI", "DIY", "NTB", "NTT", "JKT", "PP", "UU",
  "PT", "CV", "RS", "RSUD", "BRI", "BNI", "BSI", "BTN", "BEM", "DEMA", "SEMA", "HMPS", "UKM",
  "KKN", "PLP", "PPL", "PPG", "PKL", "TOEFL", "IELTS", "TOAFL", "PKH", "KIP", "RUU", "SOP",
  "SKPI", "LSM", "BKKBN", "PEMDA", "II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII",
  "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX",
]);

export function applyTextCase(value, mode, preserveTrailingSpace = false) {
  const str = String(value ?? "");
  if (mode === "UPPER") return str.toUpperCase();
  if (mode === "LOWER") return str.toLowerCase();
  if (mode === "TITLE") {
    const hasLower = /[a-z]/.test(str);
    const out = str.replace(/\S+/g, (tok) => {
      const m = tok.match(/^([^A-Za-z0-9]*)([A-Za-z0-9]+)([^A-Za-z0-9]*)$/);
      if (!m) return tok.charAt(0).toUpperCase() + tok.slice(1).toLowerCase();
      const [, lead, core, trail] = m;
      const upCore = core.toUpperCase();
      if (ACRONYM_WORDS.has(upCore)) return `${lead}${upCore}${trail}`;
      if (hasLower && core.length >= 2 && core.length <= 6 && core === upCore) return `${lead}${upCore}${trail}`;
      if (lead === "(" && trail === ")" && core.length >= 2 && core.length <= 6 && core === upCore) {
        return `${lead}${upCore}${trail}`;
      }
      return `${lead}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${trail}`;
    });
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
