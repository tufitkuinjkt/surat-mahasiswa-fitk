export function getAuthToken() {
  return localStorage.getItem("fitk_token") || "";
}

export function setAuthToken(tok) {
  if (tok) localStorage.setItem("fitk_token", tok);
  else localStorage.removeItem("fitk_token");
}

const GAS_WEBAPP_URL = import.meta.env.VITE_GAS_WEBAPP_URL || "";

export async function apiRequest(url, options = {}) {
  const tok = getAuthToken();
  const method = (options.method || "GET").toUpperCase();
  const bodyObj = options.body && typeof options.body === "object" ? options.body : undefined;

  // Mode 1: Running embedded inside Google Apps Script HtmlService
  if (typeof window !== "undefined" && window.google?.script?.run) {
    return new Promise((resolve, reject) => {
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
}

export function applyTextCase(value, mode) {
  const str = String(value || "");
  if (mode === "UPPER") return str.toUpperCase();
  if (mode === "LOWER") return str.toLowerCase();
  if (mode === "TITLE") {
    return str.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  }
  return str;
}

export function extractOtherText(val, rawOther = "") {
  if (val === "__OTHER__") return rawOther;
  return val;
}
