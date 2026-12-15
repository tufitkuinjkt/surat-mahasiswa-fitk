import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  apiRequest,
  clearAuthSession,
  clearDevPreviewKey,
  getAuthToken,
  getBootstrapCached,
  getCachedUser,
  getDevPreviewKey,
  invalidateBootstrapCache,
  isSessionIdleExpired,
  setAuthToken,
  setBootstrapCached,
  setCachedUser,
  setDevPreviewKey,
  subscribeApiLoading,
  touchUserActivity,
} from "../lib/api";

const AppContext = createContext(null);

const DEFAULT_SITE_SETTINGS = {
  portal_base_url: "https://surat-mahasiswa-fitk.pages.dev",
  banner_enabled: "1",
  banner_image_url: "",
  banner_title: "Layanan Surat Mahasiswa FITK",
  banner_subtitle: "UIN Syarif Hidayatullah Jakarta",
  maintenance_mode: "0",
  maintenance_message:
    "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi.",
  footer_copyright: "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist",
  dev_access_valid: false,
};

function syncDevKeyFromUrl() {
  if (typeof window === "undefined") return "";
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("exit_dev") === "1") {
      clearDevPreviewKey();
      url.searchParams.delete("exit_dev");
      url.searchParams.delete("dev");
      window.history.replaceState({}, "", url);
      return "";
    }
    const devParam = url.searchParams.get("dev");
    if (devParam) {
      setDevPreviewKey(devParam);
      return devParam;
    }
  } catch (_) {}
  return getDevPreviewKey();
}

function parseUrlRoute() {
  syncDevKeyFromUrl();
  const sp = new URLSearchParams(window.location.search);
  const p = sp.get("page") || "home";
  return {
    page: p,
    no: sp.get("no") || "",
    sig: sp.get("sig") || "",
    token: sp.get("token") || "",
  };
}

function getInitialSessionUser() {
  const tok = getAuthToken();
  if (!tok) return null;
  if (isSessionIdleExpired()) {
    clearAuthSession();
    return null;
  }
  touchUserActivity();
  return getCachedUser();
}

export function AppProvider({ children }) {
  const [user, _setUserState] = useState(getInitialSessionUser);
  const [authPending, setAuthPending] = useState(
    () => Boolean(getAuthToken()) && !getInitialSessionUser()
  );
  const lastTouchRef = useRef(Date.now());
  const setUser = useCallback((u) => {
    _setUserState(u);
    if (u) {
      setCachedUser(u);
      touchUserActivity();
    } else {
      setCachedUser(null);
    }
  }, []);
  const [letters, setLetters] = useState([]);
  const [siteSettings, setSiteSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [masters, setMasters] = useState({
    prodi: [],
    kaprodi: [],
    dosen: [],
    pejabat: [],
    custom_masters: {},
  });
  const [outboxCount, setOutboxCount] = useState(0);
  const [route, setRoute] = useState(parseUrlRoute);
  const [booting, setBooting] = useState(() => !getBootstrapCached()?.data);
  const [apiBusy, setApiBusy] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Modals managed globally so Hero/Catalog/History can trigger cleanly
  const [formModalState, setFormModalState] = useState({ open: false, letter: null, reviseSub: null });
  const [outboxOpen, setOutboxOpen] = useState(false);

  const toast = useCallback((message, type = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 4200);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const navigate = useCallback((page, params = {}) => {
    const url = new URL(window.location.href);
    if (!page || page === "home") {
      url.searchParams.delete("page");
    } else {
      url.searchParams.set("page", page);
    }
    ["no", "sig", "token"].forEach((k) => {
      if (params[k]) url.searchParams.set(k, params[k]);
      else url.searchParams.delete(k);
    });
    if (page !== "admin") url.searchParams.delete("tab");
    window.history.pushState({}, "", url);
    setRoute({
      page: page || "home",
      no: params.no || "",
      sig: params.sig || "",
      token: params.token || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const refreshOutboxCount = useCallback(async () => {
    try {
      const data = await apiRequest("/api/email-outbox", { silent: true });
      setOutboxCount((data.emails || []).length);
    } catch (_) {
      // Ignore transient errors
    }
  }, []);

  const refreshPublicData = useCallback(async (forceFresh = false) => {
    if (forceFresh) invalidateBootstrapCache();
    const boot = await apiRequest("/api/bootstrap", { silent: !forceFresh && Boolean(getBootstrapCached()?.data) });
    const { letters: bootLetters = [], settings: bootSettings, ...mRest } = boot || {};
    setMasters(mRest);
    setLetters(bootLetters);
    if (bootSettings) {
      setSiteSettings((prev) => ({ ...prev, ...bootSettings }));
    }
    setBootstrapCached(boot);
  }, []);

  const exitDevPreview = useCallback(async () => {
    clearDevPreviewKey();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("dev");
      url.searchParams.delete("exit_dev");
      window.history.replaceState({}, "", url);
    } catch (_) {}
    await refreshPublicData(true);
  }, [refreshPublicData]);

  const refreshAuth = useCallback(async () => {
    const tok = getAuthToken();
    if (!tok) {
      setUser(null);
      setAuthPending(false);
      return null;
    }
    if (isSessionIdleExpired()) {
      clearAuthSession();
      setUser(null);
      setAuthPending(false);
      return null;
    }
    try {
      const me = await apiRequest("/api/auth/me", { silent: Boolean(getCachedUser()) });
      setUser(me.user);
      return me.user;
    } catch (err) {
      const msg = String(err?.message || "").toLowerCase();
      if (
        msg.includes("401") ||
        msg.includes("403") ||
        msg.includes("unauthorized") ||
        msg.includes("sesi") ||
        msg.includes("token") ||
        msg.includes("nonaktif")
      ) {
        clearAuthSession();
        setUser(null);
      }
      return null;
    } finally {
      setAuthPending(false);
    }
  }, [setUser]);

  useEffect(() => {
    const onPop = () => setRoute(parseUrlRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const unsub = subscribeApiLoading((busy) => setApiBusy(busy));
    return unsub;
  }, []);

  useEffect(() => {
    syncDevKeyFromUrl();
    const cached = getBootstrapCached();
    if (cached?.data) {
      const { letters: cLetters = [], settings: cSettings, ...cMasters } = cached.data;
      setMasters(cMasters);
      setLetters(cLetters);
      if (cSettings) setSiteSettings((prev) => ({ ...prev, ...cSettings }));
      setBooting(false);
    }
    (async () => {
      try {
        // Always revalidate bootstrap in background so maintenance mode & banner toggles take effect immediately
        const jobs = [refreshPublicData(false)];
        if (getAuthToken()) jobs.push(refreshAuth());
        await Promise.all(jobs);
      } catch (_) {
        // Keep cached view if background revalidate has transient error
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshPublicData, refreshAuth]);

  const logout = useCallback(
    async (reasonMsg = "Anda telah keluar dari sesi.") => {
      try {
        await apiRequest("/api/auth/logout", { method: "POST", silent: true });
      } catch (_) {
        // Ignore
      }
      clearAuthSession();
      setUser(null);
      toast(reasonMsg, reasonMsg.includes("aktivitas") ? "warn" : "ok");
      navigate("home");
    },
    [navigate, setUser, toast]
  );

  // Track real user activity & auto-logout after 5 minutes of inactivity
  useEffect(() => {
    if (!user) return;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastTouchRef.current >= 10000) {
        lastTouchRef.current = now;
        touchUserActivity(now);
      }
    };
    const evs = ["pointerdown", "keydown", "mousemove", "scroll", "touchstart"];
    evs.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    const timer = setInterval(() => {
      if (isSessionIdleExpired()) {
        logout("Sesi berakhir karena tidak ada aktivitas lebih dari 5 menit.");
      }
    }, 10000);
    return () => {
      evs.forEach((ev) => window.removeEventListener(ev, onActivity));
      clearInterval(timer);
    };
  }, [user, logout]);

  const openLetterForm = useCallback(
    (letter, reviseSub = null) => {
      if (!user) {
        toast("Silakan login terlebih dahulu untuk mengajukan surat.", "warn");
        navigate("login");
        return;
      }
      if (["SUPERADMIN", "DOSEN"].includes(user.role_code)) {
        toast(
          "Akun Admin dan Dosen tidak memiliki akses pengisian surat. Layanan ini khusus pemohon mahasiswa.",
          "warn"
        );
        return;
      }
      setFormModalState({ open: true, letter, reviseSub });
    },
    [user, navigate, toast]
  );

  const closeLetterForm = useCallback(() => {
    setFormModalState({ open: false, letter: null, reviseSub: null });
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        letters,
        setLetters,
        siteSettings,
        setSiteSettings,
        exitDevPreview,
        masters,
        setMasters,
        outboxCount,
        apiBusy,
        refreshOutboxCount,
        refreshPublicData,
        refreshAuth,
        logout,
        route,
        navigate,
        booting,
        authPending,
        toasts,
        toast,
        removeToast,
        formModalState,
        openLetterForm,
        closeLetterForm,
        outboxOpen,
        setOutboxOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
