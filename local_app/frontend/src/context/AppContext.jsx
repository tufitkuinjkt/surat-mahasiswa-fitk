import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  apiRequest,
  getAuthToken,
  getBootstrapCached,
  invalidateBootstrapCache,
  setAuthToken,
  setBootstrapCached,
  subscribeApiLoading,
} from "../lib/api";

const AppContext = createContext(null);

function parseUrlRoute() {
  const sp = new URLSearchParams(window.location.search);
  const p = sp.get("page") || "home";
  return {
    page: p,
    no: sp.get("no") || "",
    sig: sp.get("sig") || "",
    token: sp.get("token") || "",
  };
}

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [letters, setLetters] = useState([]);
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
    const { letters: bootLetters = [], settings: _settings, ...mRest } = boot || {};
    setMasters(mRest);
    setLetters(bootLetters);
    setBootstrapCached(boot);
  }, []);

  const refreshAuth = useCallback(async () => {
    const tok = getAuthToken();
    if (!tok) {
      setUser(null);
      return null;
    }
    try {
      const me = await apiRequest("/api/auth/me");
      setUser(me.user);
      return me.user;
    } catch (_) {
      setAuthToken("");
      setUser(null);
      return null;
    }
  }, []);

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
    const cached = getBootstrapCached();
    if (cached?.data) {
      const { letters: cLetters = [], settings: _s, ...cMasters } = cached.data;
      setMasters(cMasters);
      setLetters(cLetters);
      setBooting(false);
    }
    (async () => {
      try {
        await Promise.all([refreshPublicData(false), refreshAuth()]);
      } catch (_) {
        // Keep cached view if background revalidate has transient error
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshPublicData, refreshAuth]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch (_) {
      // Ignore
    }
    setAuthToken("");
    setUser(null);
    toast("Anda telah keluar dari sesi.");
    navigate("home");
  }, [navigate, toast]);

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
