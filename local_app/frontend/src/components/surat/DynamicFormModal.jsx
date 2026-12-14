import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, ExternalLink, Eye, FileUp, Loader2, Plus, Send, Trash2 } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest, applyTextCase, toIsoDateInput } from "../../lib/api";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import { FieldLabel, Input, Textarea } from "../ui/Input";
import SearchableSelect, { sortOptionsAlpha } from "../ui/SearchableSelect";

const _WILAYAH_LOCAL_CACHE = {};
let _WILAYAH_STATIC_TREE = null;
let _WILAYAH_STATIC_PROMISE = null;

async function getStaticWilayahTree() {
  if (_WILAYAH_STATIC_TREE) return _WILAYAH_STATIC_TREE;
  if (!_WILAYAH_STATIC_PROMISE) {
    _WILAYAH_STATIC_PROMISE = (async () => {
      try {
        const res = await fetch("/data/wilayah_tree.json", { cache: "force-cache" });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
            _WILAYAH_STATIC_TREE = parsed;
            return parsed;
          }
        }
      } catch (_) {}
      return null;
    })();
  }
  return _WILAYAH_STATIC_PROMISE;
}

async function fetchWilayahCached(level, params = {}) {
  const qs = new URLSearchParams({ level, ...params }).toString();
  if (_WILAYAH_LOCAL_CACHE[qs]) return _WILAYAH_LOCAL_CACHE[qs];

  // Fast path: static Cloudflare CDN JSON tree (0ms cascading after initial cached load)
  const tree = await getStaticWilayahTree();
  if (tree) {
    let items = [];
    if (level === "prov") items = Object.keys(tree).sort();
    else if (level === "kab" && params.prov && tree[params.prov]) {
      items = Object.keys(tree[params.prov]).sort();
    } else if (level === "kec" && params.prov && params.kab && tree[params.prov]?.[params.kab]) {
      items = Object.keys(tree[params.prov][params.kab]).sort();
    } else if (
      params.prov &&
      params.kab &&
      params.kec &&
      tree[params.prov]?.[params.kab]?.[params.kec]
    ) {
      items = tree[params.prov][params.kab][params.kec].slice().sort();
    }
    _WILAYAH_LOCAL_CACHE[qs] = items;
    return items;
  }

  // Fallback for embedded GAS or API-only mode: request entire province subtree once on kab
  if (level === "kab" && params.prov) {
    try {
      const subRes = await apiRequest(
        `/api/masters/wilayah?${new URLSearchParams({ level: "subtree", prov: params.prov }).toString()}`,
        { silent: true }
      );
      if (subRes?.kabMap && typeof subRes.kabMap === "object") {
        const kabList = Object.keys(subRes.kabMap).sort();
        _WILAYAH_LOCAL_CACHE[qs] = kabList;
        kabList.forEach((kb) => {
          const kecMap = subRes.kabMap[kb] || {};
          const kecList = Object.keys(kecMap).sort();
          _WILAYAH_LOCAL_CACHE[
            new URLSearchParams({ level: "kec", prov: params.prov, kab: kb }).toString()
          ] = kecList;
          kecList.forEach((kc) => {
            _WILAYAH_LOCAL_CACHE[
              new URLSearchParams({ level: "kel", prov: params.prov, kab: kb, kec: kc }).toString()
            ] = (kecMap[kc] || []).slice().sort();
          });
        });
        return kabList;
      }
    } catch (_) {}
  }

  const d = await apiRequest(`/api/masters/wilayah?${qs}`, { silent: true });
  const items = d.items || [];
  _WILAYAH_LOCAL_CACHE[qs] = items;
  return items;
}

function getMasterOptionsList(masters, code, jenjangFilter = null) {
  if (!masters) return [];
  if (code === "MASTER_PRODI") {
    if (jenjangFilter === "__JENJANG__") {
      return sortOptionsAlpha((masters.prodi || []).map((p) => p.jenjang));
    }
    const list = jenjangFilter
      ? (masters.prodi || []).filter(
          (p) => String(p.jenjang || "").toLowerCase() === String(jenjangFilter).toLowerCase()
        )
      : masters.prodi || [];
    return sortOptionsAlpha(list.map((p) => p.nama_lengkap_upper));
  }
  if (code === "MASTER_KAPRODI") {
    return sortOptionsAlpha((masters.kaprodi || []).map((k) => k.nama_kaprodi));
  }
  if (code === "MASTER_DOSEN") {
    return sortOptionsAlpha((masters.dosen || []).map((d) => d.nama_pegawai));
  }
  if (code === "MASTER_PEJABAT") {
    return sortOptionsAlpha((masters.pejabat || []).map((p) => p.nama_pejabat));
  }
  const cm = masters.custom_masters?.[code];
  if (cm && cm.items) {
    const col0 = cm.columns?.[0];
    return sortOptionsAlpha(cm.items.map((it) => it[col0] || Object.values(it)[1] || ""));
  }
  return [];
}

export default function DynamicFormModal({ onSuccess }) {
  const {
    user,
    masters,
    formModalState,
    closeLetterForm,
    toast,
    refreshOutboxCount,
    navigate,
  } = useApp();

  const { open, letter, reviseSub } = formModalState;
  const [payload, setPayload] = useState({});
  const [otherInputs, setOtherInputs] = useState({});
  const [tableRows, setTableRows] = useState({});
  const [filesB64, setFilesB64] = useState({});
  const [wilayahOpts, setWilayahOpts] = useState({ prov: [], kab: [], kec: [], kel: [] });
  const [wilayahLoading, setWilayahLoading] = useState({ prov: false, kab: false, kec: false, kel: false });
  const [submitting, setSubmitting] = useState(false);
  const [previewState, setPreviewState] = useState({ open: false, loading: false, data: null });
  const [previewViewMode, setPreviewViewMode] = useState("auto");
  const submittingRef = useRef(false);
  const lastInitKeyRef = useRef("");

  const fields = useMemo(() => letter?.fields || [], [letter]);
  const isAutoLetter = Boolean(letter) && !Boolean(Number(letter.requires_validation)) && !reviseSub;
  const isMobileUa =
    typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const pdfBlobUrl = useMemo(() => {
    const b64 = previewState.data?.pdf_base64;
    if (!b64 || typeof window === "undefined") return "";
    try {
      const binStr = window.atob(String(b64).replace(/\s+/g, ""));
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "application/pdf" });
      return URL.createObjectURL(blob);
    } catch (_) {
      return "";
    }
  }, [previewState.data?.pdf_base64]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  // Initialize form state ONLY when modal opens for a letter/revision (never reset on background cache refresh)
  useEffect(() => {
    if (!open || !letter) {
      lastInitKeyRef.current = "";
      setPreviewState({ open: false, loading: false, data: null });
      return;
    }
    const initKey = `${letter.id}:${reviseSub?.nomor_ajuan || "NEW"}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;
    setPreviewState({ open: false, loading: false, data: null });
    const oldPayload = reviseSub
      ? reviseSub.payload || JSON.parse(reviseSub.payload_json || "{}")
      : {};
    const oldTablesRaw = reviseSub
      ? reviseSub.table_rows || JSON.parse(reviseSub.table_rows_json || "{}")
      : {};
    const initP = {};
    const initOthers = {};
    const initTbl = {};

    for (const f of letter.fields || []) {
      const k = f.placeholder_key;
      if (f.category === "COLUMN_GROUP") {
        const arr = Array.isArray(oldTablesRaw) ? oldTablesRaw : oldTablesRaw[k] || [];
        const colsMeta = f.columns || [];
        const normalizedArr = arr.map((rItem) => {
          const rowCopy = { ...(rItem || {}) };
          colsMeta.forEach((cm) => {
            if (cm.input_format === "DATE" && rowCopy[cm.col_header]) {
              const iso = toIsoDateInput(rowCopy[cm.col_header]);
              if (iso) rowCopy[cm.col_header] = iso;
            }
          });
          return rowCopy;
        });
        initTbl[k] = normalizedArr.length ? normalizedArr : [{}];
        continue;
      }
      if (f.category === "UPLOAD") continue;

      let v = oldPayload[k];
      if ((v === undefined || v === "") && f.prefill_key && user) {
        if (f.prefill_key === "email") v = user.email;
        else if (f.prefill_key === "nama_lengkap") v = user.nama_lengkap;
        else if (f.prefill_key === "nim_nip") v = user.nim_nip;
        else if (f.prefill_key === "jenjang") v = user.prodi_jenjang || user.jenjang || "";
        else if (f.prefill_key === "prodi_nama") v = user.prodi_upper || user.nama_prodi || "";
      }
      if (f.input_format === "DATE" && v) {
        const iso = toIsoDateInput(v);
        if (iso) v = iso;
      }
      if (f.sub_type === "CHECKBOX") {
        initP[k] = Array.isArray(v)
          ? v
          : v
          ? String(v)
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean)
          : [];
      } else if (f.sub_type === "RADIO" && !v) {
        const opts =
          f.options_source === "MASTER"
            ? getMasterOptionsList(masters, f.master_code)
            : JSON.parse(f.custom_options_json || "[]");
        initP[k] = opts[0] || "";
      } else {
        initP[k] = v ?? "";
      }
    }

    // Ensure Program Studi has matching Jenjang during revision if user's prodi field saved it
    if (initP["Program Studi"] && !initP["Jenjang"]) {
      const matchedProdi = (masters.prodi || []).find(
        (p) =>
          p.nama_lengkap_upper === initP["Program Studi"] ||
          p.nama_prodi === initP["Program Studi"]
      );
      if (matchedProdi) initP["Jenjang"] = matchedProdi.jenjang;
    }

    setPayload(initP);
    setOtherInputs(initOthers);
    setTableRows(initTbl);
    setFilesB64({});
    setSubmitting(false);

    // Load Wilayah provinces & hydrate dependent Kab/Kec/Kel when revising
    if ((letter.fields || []).some((f) => f.master_code === "MASTER_WILAYAH")) {
      const savedProv = initP["Provinsi"] || "";
      const savedKab = initP["Kabupaten/Kota"] || "";
      const savedKec = initP["Kecamatan"] || "";
      setWilayahLoading({
        prov: true,
        kab: Boolean(savedProv),
        kec: Boolean(savedProv && savedKab),
        kel: Boolean(savedProv && savedKab && savedKec),
      });
      Promise.all([
        fetchWilayahCached("prov"),
        savedProv && savedProv !== "__OTHER__" ? fetchWilayahCached("kab", { prov: savedProv }) : Promise.resolve([]),
        savedProv && savedKab && savedKab !== "__OTHER__"
          ? fetchWilayahCached("kec", { prov: savedProv, kab: savedKab })
          : Promise.resolve([]),
        savedProv && savedKab && savedKec && savedKec !== "__OTHER__"
          ? fetchWilayahCached("kel", { prov: savedProv, kab: savedKab, kec: savedKec })
          : Promise.resolve([]),
      ])
        .then(([prov, kab, kec, kel]) => {
          setWilayahOpts({ prov, kab, kec, kel });
        })
        .catch(() => {})
        .finally(() => {
          setWilayahLoading({ prov: false, kab: false, kec: false, kel: false });
        });
    }
  }, [open, letter, reviseSub, user, masters]);

  if (!letter) return null;

  const updateField = (key, val) => {
    setPayload((prev) => ({ ...prev, [key]: val }));
  };

  const handleWilayahChange = async (key, val) => {
    updateField(key, val);
    if (key === "Provinsi") {
      updateField("Kabupaten/Kota", "");
      updateField("Kecamatan", "");
      updateField("Desa/Kelurahan", "");
      setWilayahOpts((w) => ({ ...w, kab: [], kec: [], kel: [] }));
      if (val && val !== "__OTHER__") {
        setWilayahLoading((l) => ({ ...l, kab: true }));
        try {
          const kabList = await fetchWilayahCached("kab", { prov: val });
          setWilayahOpts((w) => ({ ...w, kab: kabList, kec: [], kel: [] }));
        } finally {
          setWilayahLoading((l) => ({ ...l, kab: false }));
        }
      }
    } else if (key === "Kabupaten/Kota") {
      updateField("Kecamatan", "");
      updateField("Desa/Kelurahan", "");
      setWilayahOpts((w) => ({ ...w, kec: [], kel: [] }));
      const prov = payload["Provinsi"] || "";
      if (val && val !== "__OTHER__") {
        setWilayahLoading((l) => ({ ...l, kec: true }));
        try {
          const kecList = await fetchWilayahCached("kec", { prov, kab: val });
          setWilayahOpts((w) => ({ ...w, kec: kecList, kel: [] }));
        } finally {
          setWilayahLoading((l) => ({ ...l, kec: false }));
        }
      }
    } else if (key === "Kecamatan") {
      updateField("Desa/Kelurahan", "");
      setWilayahOpts((w) => ({ ...w, kel: [] }));
      const prov = payload["Provinsi"] || "";
      const kab = payload["Kabupaten/Kota"] || "";
      if (val && val !== "__OTHER__") {
        setWilayahLoading((l) => ({ ...l, kel: true }));
        try {
          const kelList = await fetchWilayahCached("kel", { prov, kab, kec: val });
          setWilayahOpts((w) => ({ ...w, kel: kelList }));
        } finally {
          setWilayahLoading((l) => ({ ...l, kel: false }));
        }
      }
    }
  };

  const handleFileChange = (key, file, allowedCsv, maxMb) => {
    if (!file) {
      setFilesB64((prev) => {
        const nxt = { ...prev };
        delete nxt[key];
        return nxt;
      });
      return;
    }
    const ext = file.name.split(".").pop().toLowerCase();
    const allowed = allowedCsv.split(",").map((x) => x.trim().toLowerCase());
    if (!allowed.includes(ext)) {
      toast(`Ekstensi .${ext} tidak diizinkan! Harus: ${allowedCsv.toUpperCase()}`, "err");
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      toast(
        `Ukuran file ${(file.size / 1048576).toFixed(2)} MB melebihi batas maksimal ${maxMb} MB!`,
        "err"
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFilesB64((prev) => ({
        ...prev,
        [key]: { name: file.name, size: file.size, base64: reader.result },
      }));
    };
    reader.readAsDataURL(file);
  };

  const addGroupRow = (key) => {
    setTableRows((prev) => ({ ...prev, [key]: [...(prev[key] || []), {}] }));
  };

  const removeGroupRow = (key, rIdx) => {
    const cur = tableRows[key] || [];
    if (cur.length <= 1) {
      toast("Minimal harus ada 1 baris anggota.", "err");
      return;
    }
    setTableRows((prev) => ({
      ...prev,
      [key]: cur.filter((_, i) => i !== rIdx),
    }));
  };

  const updateGroupCell = (key, rIdx, colHeader, val, textCase = "NONE", preserveSpace = false) => {
    const cleanVal = applyTextCase(val, textCase, preserveSpace);
    setTableRows((prev) => {
      const copy = [...(prev[key] || [])];
      copy[rIdx] = { ...copy[rIdx], [colHeader]: cleanVal };
      if (colHeader === "Jenjang") copy[rIdx]["Program Studi"] = "";
      return { ...prev, [key]: copy };
    });
  };

  const buildMergedSubmissionBody = () => {
    const mergedPayload = {};
    for (const [k, v] of Object.entries(payload)) {
      mergedPayload[k] = typeof v === "string" ? v.trim() : v;
    }
    for (const [k, v] of Object.entries(otherInputs)) {
      mergedPayload[`${k}__other`] = typeof v === "string" ? v.trim() : v;
    }
    const filesClean = {};
    for (const [k, f] of Object.entries(filesB64)) {
      filesClean[k] = { name: f.name, base64: f.base64 };
    }
    return { mergedPayload, filesClean };
  };

  const resolveLocalValue = (rawVal, key) => {
    if (Array.isArray(rawVal)) {
      return rawVal
        .map((x) => (x === "__OTHER__" ? otherInputs[key] || "" : x))
        .filter(Boolean)
        .join(", ");
    }
    if (rawVal === "__OTHER__") return String(otherInputs[key] || "").trim();
    return String(rawVal ?? "").trim();
  };

  const buildInstantDraftPreview = () => {
    let tplCfg = {};
    try {
      tplCfg =
        typeof letter?.template_body === "object" && letter.template_body
          ? letter.template_body
          : JSON.parse(letter?.template_body_json || "{}");
    } catch (_) {
      tplCfg = {};
    }

    const cleanP = {};
    fields.forEach((f) => {
      if (f.category === "UPLOAD" || f.category === "COLUMN_GROUP") return;
      const fk = f.placeholder_key;
      cleanP[fk] = resolveLocalValue(payload[fk], fk);
    });

    const prodiStr = cleanP["Program Studi"] || "";
    const prodiObj = (masters?.prodi || []).find(
      (p) =>
        String(p.nama_lengkap_upper || "").toUpperCase() === prodiStr.toUpperCase() ||
        Number(p.id) === Number(user?.prodi_id)
    );
    const kapObj = prodiObj?.kaprodi_id
      ? (masters?.kaprodi || []).find((k) => Number(k.id) === Number(prodiObj.kaprodi_id))
      : null;

    let signer = { a_n: "a.n. Dekan", jabatan: "", nama: "", nip: "-" };
    if (letter?.pejabat_kode === "KAPRODI") {
      signer = {
        a_n: "a.n. Dekan",
        jabatan: `Ketua Program Studi ${prodiStr || prodiObj?.nama_lengkap_upper || "-"}`,
        nama: kapObj?.nama_kaprodi || "Ketua Program Studi",
        nip: kapObj?.nip_nrp || "-",
      };
    } else {
      const pej = (masters?.pejabat || []).find((p) => p.kode === letter?.pejabat_kode);
      if (pej) {
        signer = { a_n: pej.a_n, jabatan: pej.jabatan, nama: pej.nama_pejabat, nip: pej.nip };
      }
    }

    const kvRows = [];
    if (Array.isArray(tplCfg.kv_keys) && tplCfg.kv_keys.length) {
      tplCfg.kv_keys.forEach(([lbl, key]) => {
        kvRows.push([lbl, cleanP[key] || "-"]);
      });
    } else {
      Object.entries(cleanP).forEach(([k, v]) => {
        if (k !== "Email Aktif") kvRows.push([k, v || "-"]);
      });
    }

    const replaceDraftVars = (txt) => {
      let out = String(txt || "");
      Object.entries(cleanP).forEach(([k, v]) => {
        out = out.split(`{{${k}}}`).join(v || "-");
      });
      out = out.split("{{Nama Kaprodi}}").join(signer.nama || "-");
      out = out.split("{{NIP Kaprodi}}").join(signer.nip || "-");
      return out;
    };

    const blocks = [];
    const tableFields = fields.filter((f) => f.category === "COLUMN_GROUP");
    const placedTbl = {};
    const bodyList = Array.isArray(tplCfg.body) && tplCfg.body.length
      ? tplCfg.body
      : ["adalah benar civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta."];

    bodyList.forEach((pLine) => {
      const matched = tableFields.find((tf) =>
        new RegExp(`\\{\\{\\s*${String(tf.placeholder_key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}`, "i").test(pLine)
      );
      if (matched) {
        const gKey = matched.placeholder_key;
        const rowsG = (tableRows[gKey] || []).map((r) => {
          const obj = {};
          (matched.columns || []).forEach((col) => {
            obj[col.col_header] = resolveLocalValue(r?.[col.col_header], col.col_header) || "-";
          });
          return obj;
        });
        if (rowsG.length) {
          blocks.push({ type: "table", name: gKey, with_heading: false, rows: rowsG });
          placedTbl[gKey] = true;
          return;
        }
      }
      blocks.push({ type: "text", text: replaceDraftVars(pLine) });
    });

    tableFields.forEach((tf) => {
      const gKey = tf.placeholder_key;
      if (placedTbl[gKey]) return;
      const rowsG = (tableRows[gKey] || []).map((r) => {
        const obj = {};
        (tf.columns || []).forEach((col) => {
          obj[col.col_header] = resolveLocalValue(r?.[col.col_header], col.col_header) || "-";
        });
        return obj;
      });
      if (rowsG.length) {
        blocks.push({ type: "table", name: gKey, with_heading: true, rows: rowsG });
      }
    });

    return {
      source_kind: "DRAFT",
      title: tplCfg.title || letter?.nama_surat,
      nomor_surat_preview: "Nomor Surat Resmi (Preview Saat Kirim)",
      tanggal_surat: new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
      theme_color_hex: letter?.theme_color_hex || "#0D949E",
      intro: (tplCfg.intro || ["Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:"]).map(replaceDraftVars),
      kv_rows: kvRows,
      blocks,
      signer,
    };
  };

  const executeFinalSubmit = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { mergedPayload, filesClean } = buildMergedSubmissionBody();
      const endpoint = reviseSub
        ? `/api/submissions/${encodeURIComponent(reviseSub.nomor_ajuan)}/revise`
        : "/api/submissions";

      const res = await apiRequest(endpoint, {
        method: "POST",
        body: {
          letter_id: letter.id,
          payload: mergedPayload,
          table_rows: tableRows,
          files: filesClean,
        },
      });

      closeLetterForm();
      toast(res.message);
      if (!import.meta.env.VITE_GAS_WEBAPP_URL) {
        refreshOutboxCount().catch(() => {});
      }
      if (onSuccess) onSuccess(res);
      if (res.status_surat === "Surat Terbit" && res.view_url) {
        const u = new URL(res.view_url, window.location.origin);
        navigate("surat", {
          no: u.searchParams.get("no"),
          sig: u.searchParams.get("sig"),
        });
      } else {
        navigate("my-history");
      }
    } catch (err) {
      toast(err.message, "err");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;

    // Fast 0ms client-side pre-validation before hitting backend/GAS
    for (const f of fields) {
      if (f.status && f.status !== "Aktif") continue;
      const k = f.placeholder_key;
      const lbl = f.label || k;
      const req = Boolean(f.is_required);
      if (f.category === "UPLOAD") {
        const hasNew = Boolean(filesB64[k]?.base64);
        const hasOld = Boolean(
          reviseSub && (reviseSub.files || []).some((sf) => sf.field_key === k)
        );
        if (req && !hasNew && !hasOld) {
          toast(`Berkas '${lbl}' wajib diunggah terlebih dahulu.`, "err");
          return;
        }
        continue;
      }
      if (f.category === "COLUMN_GROUP") {
        const rowsG = tableRows[k] || [];
        if (req && rowsG.length === 0) {
          toast(`'${lbl}' minimal harus memiliki 1 baris data.`, "err");
          return;
        }
        continue;
      }
      const rawV = payload[k];
      let valCheck = Array.isArray(rawV)
        ? rawV.map((x) => (x === "__OTHER__" ? otherInputs[k] || "" : x)).filter(Boolean).join(", ")
        : rawV === "__OTHER__"
        ? String(otherInputs[k] || "").trim()
        : String(rawV ?? "").trim();

      if (req && !valCheck) {
        toast(`Field '${lbl}' wajib diisi.`, "err");
        return;
      }
      if (valCheck) {
        const fmt = f.input_format || "PLAIN";
        if (Boolean(f.is_number_only) && fmt !== "DECIMAL" && !/^\d+$/.test(valCheck)) {
          toast(`Field '${lbl}' hanya boleh berisi angka.`, "err");
          return;
        }
        if (fmt === "DECIMAL" && !/^\d+([.,]\d+)?$/.test(valCheck)) {
          toast(`Field '${lbl}' harus berupa angka/desimal valid (mis. 3,85).`, "err");
          return;
        }
        const lenChk = fmt === "DECIMAL" ? valCheck.replace(/[.,]/g, "").length : valCheck.length;
        if (f.min_digit && lenChk < Number(f.min_digit)) {
          toast(`Field '${lbl}' minimal ${f.min_digit} karakter/digit.`, "err");
          return;
        }
        if (f.max_digit && lenChk > Number(f.max_digit)) {
          toast(`Field '${lbl}' maksimal ${f.max_digit} karakter/digit.`, "err");
          return;
        }
      }
    }

    // For auto/non-validated letters, render the real 100% template PDF/HTML preview before final submission
    if (isAutoLetter && !previewState.open) {
      setPreviewViewMode("auto");
      setPreviewState({ open: true, loading: true, data: null });
      try {
        const { mergedPayload, filesClean } = buildMergedSubmissionBody();
        const prevRes = await apiRequest("/api/submissions/preview", {
          method: "POST",
          body: {
            letter_id: letter.id,
            payload: mergedPayload,
            table_rows: tableRows,
            files: filesClean,
          },
          silent: true,
        });
        if (prevRes?.preview) {
          setPreviewState({ open: true, loading: false, data: prevRes.preview });
        } else {
          setPreviewState({ open: true, loading: false, data: buildInstantDraftPreview() });
        }
      } catch (err) {
        setPreviewState({ open: false, loading: false, data: null });
        toast(err.message, "err");
      }
      return;
    }

    await executeFinalSubmit();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) closeLetterForm();
      }}
      title={
        previewState.open
          ? `Preview Surat Final: ${letter.nama_surat}`
          : reviseSub
          ? `Perbaikan Ajuan: ${reviseSub.nomor_ajuan}`
          : `Ajukan: ${letter.nama_surat}`
      }
      subtitle={
        previewState.open
          ? "Preview dokumen asli 100% sesuai template sebelum diterbitkan otomatis."
          : letter.requires_validation
          ? letter.verifier_type === "PRODI"
            ? "Diverifikasi otomatis oleh Verifikator / Kaprodi Program Studi"
            : "Diverifikasi oleh Tim Akademik / TU FITK"
          : "Tanpa Validasi — Muncul preview surat terlebih dahulu sebelum terbit otomatis"
      }
      maxWidth={previewState.open ? "max-w-4xl" : "max-w-3xl"}
    >
      {previewState.open ? (
        <div className="space-y-4">
          {previewState.loading || !previewState.data ? (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl h-[58vh] flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-brand-600" />
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-slate-800">
                  Merender Preview Dokumen Asli dari Template...
                </p>
                <p className="text-xs text-slate-500 max-w-md">
                  Menyiapkan Kop Surat, isi naskah, format tanggal, dan tata letak tabel persis 100% seperti file PDF hasil akhir.
                </p>
              </div>
            </div>
          ) : (() => {
            const hasPdf = Boolean(pdfBlobUrl);
            const hasHtml = Boolean(previewState.data.html_preview);
            const resolvedMode =
              previewViewMode === "auto"
                ? isMobileUa && hasHtml
                  ? "html"
                  : hasPdf
                  ? "pdf"
                  : hasHtml
                  ? "html"
                  : "fallback"
                : previewViewMode;

            return (
              <>
                <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-900">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {hasPdf
                        ? "Preview PDF Asli 100% Sesuai Template"
                        : "Preview Naskah Surat Resmi"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {hasPdf && hasHtml && (
                      <div className="inline-flex bg-white border border-brand-200 rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => setPreviewViewMode("pdf")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                            resolvedMode === "pdf"
                              ? "bg-brand-600 text-white"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          PDF Asli (100%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewViewMode("html")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                            resolvedMode === "html"
                              ? "bg-brand-600 text-white"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Tampilan Mobile
                        </button>
                      </div>
                    )}
                    {hasPdf && (
                      <a
                        href={pdfBlobUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-brand-200 text-brand-700 hover:bg-brand-100/60 font-bold text-[11px]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Buka PDF Penuh
                      </a>
                    )}
                  </div>
                </div>

                {resolvedMode === "pdf" && hasPdf ? (
                  <iframe
                    src={`${pdfBlobUrl}#toolbar=0&navpanes=0&view=FitH`}
                    title="Preview Surat Asli 100%"
                    className="w-full h-[64vh] rounded-2xl border border-slate-200 bg-slate-100"
                  />
                ) : resolvedMode === "html" && hasHtml ? (
                  <iframe
                    srcDoc={previewState.data.html_preview}
                    sandbox="allow-same-origin"
                    title="Preview Dokumen Template"
                    className="w-full h-[64vh] rounded-2xl border border-slate-200 bg-white"
                  />
                ) : (
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-sm space-y-4 max-h-[58vh] overflow-y-auto text-slate-900 font-serif text-sm">
                    <div
                      className="text-center pb-3 border-b-2"
                      style={{ borderColor: previewState.data.theme_color_hex || "#0D949E" }}
                    >
                      <div className="text-xs font-bold tracking-wide">KEMENTERIAN AGAMA REPUBLIK INDONESIA</div>
                      <div className="text-sm font-extrabold">UIN SYARIF HIDAYATULLAH JAKARTA</div>
                      <div
                        className="text-sm font-extrabold"
                        style={{ color: previewState.data.theme_color_hex || "#0D949E" }}
                      >
                        FAKULTAS ILMU TARBIYAH DAN KEGURUAN
                      </div>
                      <div className="text-[11px] font-sans text-slate-500 mt-0.5">
                        Jl. Ir. H. Juanda No. 95 Ciputat 15412 • fitk.uinjkt.ac.id
                      </div>
                    </div>

                    {previewState.data.source_kind !== "GOOGLE_DOCS" && previewState.data.source_kind !== "DOCX" && (
                      <div className="text-center space-y-0.5">
                        <div className="font-bold underline text-base uppercase">{previewState.data.title}</div>
                        <div className="text-xs font-semibold text-slate-700 font-sans">
                          Nomor: {previewState.data.nomor_surat_preview}
                        </div>
                      </div>
                    )}

                    {(previewState.data.intro || []).length > 0 && (
                      <div className="space-y-1.5 leading-relaxed">
                        {previewState.data.intro.map((p, i) => (
                          <p key={i} className="whitespace-pre-line">{p}</p>
                        ))}
                      </div>
                    )}

                    {(previewState.data.kv_rows || []).length > 0 && (
                      <table className="w-full text-xs sm:text-sm font-serif border-collapse">
                        <tbody>
                          {previewState.data.kv_rows.map(([lbl, v], idx) => (
                            <tr key={idx}>
                              <td className="py-0.5 pr-2 font-semibold align-top w-44 text-slate-700">{lbl}</td>
                              <td className="py-0.5 pr-2 align-top w-3">:</td>
                              <td className="py-0.5 align-top font-medium whitespace-pre-line">{v || "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    <div className="space-y-2.5 leading-relaxed">
                      {(previewState.data.blocks || []).map((blk, idx) => {
                        if (blk.type === "table" && Array.isArray(blk.rows) && blk.rows.length > 0) {
                          const cols = Object.keys(blk.rows[0]);
                          return (
                            <div key={idx} className="my-2 font-sans">
                              {blk.with_heading && (
                                <div className="text-xs font-bold text-slate-800 mb-1.5">
                                  Lampiran: {blk.name}
                                </div>
                              )}
                              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr
                                      className="text-white"
                                      style={{ backgroundColor: previewState.data.theme_color_hex || "#0D949E" }}
                                    >
                                      <th className="border border-slate-300 px-2 py-1.5 text-center w-9">No</th>
                                      {cols.map((c) => (
                                        <th key={c} className="border border-slate-300 px-2 py-1.5 text-left whitespace-nowrap">
                                          {c}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {blk.rows.map((r, rIdx) => (
                                      <tr key={rIdx} className={rIdx % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                                        <td className="border border-slate-300 px-2 py-1.5 text-center">{rIdx + 1}</td>
                                        {cols.map((c) => (
                                          <td key={c} className="border border-slate-300 px-2 py-1.5 align-top">
                                            {r[c] || "-"}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <p key={idx} className="whitespace-pre-line leading-relaxed">
                            {blk.text}
                          </p>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {submitting && (
            <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 flex items-center gap-2.5 text-xs font-bold text-brand-800">
              <Loader2 className="w-4 h-4 animate-spin text-brand-600 shrink-0" />
              <span>
                Sedang menerbitkan surat & mengirim ke email Anda... Mohon tunggu hingga selesai.
              </span>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setPreviewState({ open: false, loading: false, data: null })}
            >
              <ArrowLeft className="w-4 h-4" /> Kembali Edit Data
            </Button>
            <Button
              type="button"
              loading={submitting}
              disabled={previewState.loading || submitting}
              onClick={executeFinalSubmit}
            >
              <Send className="w-4 h-4" />
              {submitting ? "Mengirim Final..." : "Konfirmasi & Kirim Final"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {reviseSub && (
        <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Catatan Perbaikan Verifikator:</div>
            <div className="mt-0.5">{reviseSub.catatan || "-"}</div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map((f) => {
          const k = f.placeholder_key;
          const ruleHints = (
            <>
              {f.text_case && f.text_case !== "NONE" && (
                <Badge tone="slate">{f.text_case === "TITLE" ? "Besar Depan" : f.text_case}</Badge>
              )}
              {Boolean(f.is_number_only) && <Badge tone="blue">Angka</Badge>}
              {(f.min_digit || f.max_digit) && (
                <Badge tone="teal">
                  {f.min_digit || 0}-{f.max_digit || "∞"} digit
                </Badge>
              )}
            </>
          );

          if (f.category === "UPLOAD") {
            const chosen = filesB64[k];
            return (
              <div key={f.id || k} className="p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100">
                <FieldLabel
                  label={f.label}
                  required={Boolean(f.is_required)}
                  hint={
                    <Badge tone="teal">
                      Maks {f.max_file_size_mb} MB • {f.allowed_extensions?.toUpperCase()}
                    </Badge>
                  }
                >
                  <label className="mt-1 flex items-center justify-between gap-3 px-4 py-3 bg-white border border-dashed border-brand-300 rounded-xl cursor-pointer hover:border-brand-500 transition">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileUp className="w-5 h-5 text-brand-600 shrink-0" />
                      <span className="text-xs font-medium text-slate-600 truncate">
                        {chosen
                          ? `${chosen.name} (${(chosen.size / 1024).toFixed(1)} KB)`
                          : reviseSub
                          ? "Klik untuk ganti berkas (kosongkan jika tetap)"
                          : "Pilih file untuk diunggah..."}
                      </span>
                    </div>
                    <input
                      type="file"
                      className="sr-only"
                      accept={String(f.allowed_extensions || "")
                        .split(",")
                        .map((x) => `.${x.trim()}`)
                        .join(",")}
                      onChange={(e) =>
                        handleFileChange(
                          k,
                          e.target.files?.[0],
                          f.allowed_extensions || "pdf",
                          f.max_file_size_mb || 2
                        )
                      }
                    />
                    {chosen && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </label>
                </FieldLabel>
              </div>
            );
          }

          if (f.category === "COLUMN_GROUP") {
            const cols = f.columns || [];
            const rows = tableRows[k] || [];
            return (
              <div
                key={f.id || k}
                className="p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-800">{f.label}</div>
                    <div className="text-[11px] text-slate-500">
                      Seluruh baris akan otomatis dirender sebagai 1 tabel resmi dalam surat.
                    </div>
                  </div>
                  <Button type="button" size="xs" variant="secondary" onClick={() => addGroupRow(k)}>
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris
                  </Button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <tr>
                        <th className="px-2.5 py-2 text-left">No</th>
                        {cols.map((c) => (
                          <th key={c.col_header} className="px-2.5 py-2 text-left whitespace-nowrap">
                            <div>
                              {c.col_header}
                              {Boolean(c.is_required) && <span className="text-rose-500 ml-0.5">*</span>}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-0.5 font-normal text-[10px] text-slate-400">
                              {c.text_case && c.text_case !== "NONE" && (
                                <span>{c.text_case === "TITLE" ? "Besar Depan" : c.text_case}</span>
                              )}
                              {Boolean(c.is_number_only) && <span>• Angka</span>}
                              {(c.min_digit || c.max_digit) && (
                                <span>• {c.min_digit || 0}-{c.max_digit || "∞"}d</span>
                              )}
                            </div>
                          </th>
                        ))}
                        <th className="px-2.5 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-2.5 py-2 font-bold text-slate-500">{rIdx + 1}</td>
                          {cols.map((c) => {
                            const ch = c.col_header;
                            const cellVal = row[ch] || "";
                            const parentCol = c.cascade_parent_col_header || "Jenjang";

                            if (c.sub_type === "DROPDOWN" || c.sub_type === "CASCADE") {
                              const rawOpts =
                                c.options_source === "MASTER"
                                  ? c.master_code === "MASTER_PRODI"
                                    ? getMasterOptionsList(
                                        masters,
                                        "MASTER_PRODI",
                                        ch === "Jenjang" ? "__JENJANG__" : row[parentCol] || null
                                      )
                                    : getMasterOptionsList(masters, c.master_code)
                                  : JSON.parse(c.custom_options_json || "[]");
                              const opts = sortOptionsAlpha(
                                c.text_case && c.text_case !== "NONE"
                                  ? rawOpts.map((o) => applyTextCase(o, c.text_case))
                                  : rawOpts
                              );
                              return (
                                <td key={ch} className="px-2 py-1.5 min-w-[165px] space-y-1">
                                  <SearchableSelect
                                    compact
                                    value={cellVal}
                                    options={opts}
                                    placeholder="-- Pilih --"
                                    searchPlaceholder={`Cari ${ch}...`}
                                    allowOther={Boolean(c.allow_other)}
                                    otherLabel="Lainnya (Ketik)..."
                                    onChange={(chosen) => updateGroupCell(k, rIdx, ch, chosen)}
                                  />
                                  {Boolean(c.allow_other) && cellVal === "__OTHER__" && (
                                    <input
                                      type="text"
                                      placeholder={`Ketik ${ch}...`}
                                      value={row[`${ch}__other`] || ""}
                                      onChange={(e) =>
                                        updateGroupCell(k, rIdx, `${ch}__other`, e.target.value, c.text_case, true)
                                      }
                                      className="w-full border border-brand-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-brand-500"
                                    />
                                  )}
                                </td>
                              );
                            }

                            if (c.sub_type === "RADIO") {
                              const rawOpts =
                                c.options_source === "MASTER"
                                  ? getMasterOptionsList(masters, c.master_code)
                                  : JSON.parse(c.custom_options_json || "[]");
                              const opts = sortOptionsAlpha(
                                c.text_case && c.text_case !== "NONE"
                                  ? rawOpts.map((o) => applyTextCase(o, c.text_case))
                                  : rawOpts
                              );
                              return (
                                <td key={ch} className="px-2 py-1.5 min-w-[150px] space-y-1">
                                  <div className="flex flex-wrap gap-1.5">
                                    {opts.map((o) => (
                                      <label
                                        key={o}
                                        className="inline-flex items-center gap-1 text-[11px] cursor-pointer"
                                      >
                                        <input
                                          type="radio"
                                          name={`tbl_${k}_${rIdx}_${ch}`}
                                          value={o}
                                          checked={cellVal === o}
                                          onChange={() => updateGroupCell(k, rIdx, ch, o)}
                                          className="accent-brand-600"
                                        />
                                        {o}
                                      </label>
                                    ))}
                                    {Boolean(c.allow_other) && (
                                      <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                                        <input
                                          type="radio"
                                          name={`tbl_${k}_${rIdx}_${ch}`}
                                          value="__OTHER__"
                                          checked={cellVal === "__OTHER__"}
                                          onChange={() => updateGroupCell(k, rIdx, ch, "__OTHER__")}
                                          className="accent-brand-600"
                                        />
                                        Lainnya
                                      </label>
                                    )}
                                  </div>
                                  {Boolean(c.allow_other) && cellVal === "__OTHER__" && (
                                    <input
                                      type="text"
                                      placeholder={`Ketik ${ch}...`}
                                      value={row[`${ch}__other`] || ""}
                                      onChange={(e) =>
                                        updateGroupCell(k, rIdx, `${ch}__other`, e.target.value, c.text_case, true)
                                      }
                                      className="w-full border border-brand-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-brand-500"
                                    />
                                  )}
                                </td>
                              );
                            }

                            if (c.sub_type === "LONG_TEXT") {
                              return (
                                <td key={ch} className="px-2 py-1.5 min-w-[170px]">
                                  <textarea
                                    rows={2}
                                    value={cellVal}
                                    onChange={(e) =>
                                      updateGroupCell(k, rIdx, ch, e.target.value, c.text_case, true)
                                    }
                                    className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-brand-500"
                                  />
                                </td>
                              );
                            }

                            const cit =
                              c.input_format === "DATE"
                                ? "date"
                                : c.input_format === "TIME"
                                ? "time"
                                : c.input_format === "EMAIL"
                                ? "email"
                                : "text";
                            const isDecCol = c.input_format === "DECIMAL";
                            return (
                              <td key={ch} className="px-2 py-1.5 min-w-[130px]">
                                <input
                                  type={cit}
                                  inputMode={isDecCol ? "decimal" : c.is_number_only ? "numeric" : undefined}
                                  value={cellVal}
                                  placeholder={isDecCol ? "mis. 3,85" : undefined}
                                  maxLength={isDecCol ? undefined : c.max_digit || undefined}
                                  onChange={(e) => {
                                    let raw = e.target.value;
                                    if (isDecCol) {
                                      raw = raw.replace(/[^0-9.,]/g, "");
                                      updateGroupCell(k, rIdx, ch, raw);
                                    } else if (c.is_number_only) {
                                      raw = raw.replace(/[^0-9]/g, "");
                                      updateGroupCell(k, rIdx, ch, raw);
                                    } else if (cit === "text") {
                                      updateGroupCell(k, rIdx, ch, raw, c.text_case, true);
                                    } else if (cit === "email") {
                                      updateGroupCell(k, rIdx, ch, raw.toLowerCase());
                                    } else {
                                      updateGroupCell(k, rIdx, ch, raw);
                                    }
                                  }}
                                  className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-brand-500"
                                />
                              </td>
                            );
                          })}
                          <td className="px-2 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => removeGroupRow(k, rIdx)}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }

          // Text / Choice categories
          const val = payload[k] ?? "";
          if (f.sub_type === "LONG_TEXT") {
            return (
              <FieldLabel key={f.id || k} label={f.label} required={Boolean(f.is_required)} hint={ruleHints}>
                <Textarea
                  value={val}
                  placeholder={f.input_placeholder}
                  required={Boolean(f.is_required)}
                  onChange={(e) => updateField(k, applyTextCase(e.target.value, f.text_case, true))}
                />
              </FieldLabel>
            );
          }

          if (f.sub_type === "DROPDOWN" || f.sub_type === "CASCADE") {
            let opts = [];
            let isWilLoading = false;
            if (f.options_source === "MASTER") {
              if (f.master_code === "MASTER_PRODI") {
                opts = getMasterOptionsList(
                  masters,
                  "MASTER_PRODI",
                  k === "Jenjang" ? "__JENJANG__" : payload["Jenjang"] || null
                );
              } else if (f.master_code === "MASTER_WILAYAH") {
                if (k === "Provinsi") {
                  opts = wilayahOpts.prov;
                  isWilLoading = wilayahLoading.prov;
                } else if (k === "Kabupaten/Kota") {
                  opts = wilayahOpts.kab;
                  isWilLoading = wilayahLoading.kab;
                } else if (k === "Kecamatan") {
                  opts = wilayahOpts.kec;
                  isWilLoading = wilayahLoading.kec;
                } else {
                  opts = wilayahOpts.kel;
                  isWilLoading = wilayahLoading.kel;
                }
              } else {
                opts = getMasterOptionsList(masters, f.master_code);
              }
            } else {
              try {
                opts = JSON.parse(f.custom_options_json || "[]");
              } catch (_) {
                opts = [];
              }
            }

            if (f.text_case && f.text_case !== "NONE") {
              opts = opts.map((o) => applyTextCase(o, f.text_case));
            }
            opts = sortOptionsAlpha(opts);

            return (
              <FieldLabel key={f.id || k} label={f.label} required={Boolean(f.is_required)} hint={ruleHints}>
                <div className="relative">
                  <SearchableSelect
                    value={val}
                    options={opts}
                    loading={isWilLoading}
                    disabled={isWilLoading}
                    loadingText={`Memuat ${f.label}...`}
                    placeholder={`-- Pilih ${f.label} --`}
                    searchPlaceholder={`Ketik untuk mencari ${f.label}...`}
                    allowOther={Boolean(f.allow_other)}
                    otherLabel="Lainnya (Ketik Sendiri)..."
                    onChange={(chosen) => {
                      if (f.master_code === "MASTER_WILAYAH") {
                        handleWilayahChange(k, chosen);
                      } else if (f.master_code === "MASTER_PRODI" && k === "Jenjang") {
                        updateField("Jenjang", chosen);
                        updateField("Program Studi", "");
                      } else {
                        updateField(k, chosen);
                      }
                    }}
                  />
                  {isWilLoading && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-700">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
                      <span>Mengambil data {f.label}...</span>
                    </div>
                  )}
                </div>
                {Boolean(f.allow_other) && val === "__OTHER__" && (
                  <Input
                    className="mt-2"
                    placeholder={`Ketik ${f.label} lainnya...`}
                    value={otherInputs[k] || ""}
                    onChange={(e) =>
                      setOtherInputs((prev) => ({
                        ...prev,
                        [k]: applyTextCase(e.target.value, f.text_case, true),
                      }))
                    }
                    required={Boolean(f.is_required)}
                  />
                )}
              </FieldLabel>
            );
          }

          if (f.sub_type === "RADIO") {
            let opts =
              f.options_source === "MASTER"
                ? getMasterOptionsList(masters, f.master_code)
                : JSON.parse(f.custom_options_json || "[]");
            if (f.text_case && f.text_case !== "NONE") {
              opts = opts.map((o) => applyTextCase(o, f.text_case));
            }
            opts = sortOptionsAlpha(opts);
            return (
              <FieldLabel key={f.id || k} label={f.label} required={Boolean(f.is_required)}>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {opts.map((o) => (
                    <label
                      key={o}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                        val === o
                          ? "bg-brand-50 border-brand-500 text-brand-700"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`rad_${k}`}
                        value={o}
                        checked={val === o}
                        onChange={() => updateField(k, o)}
                        className="accent-brand-600"
                      />
                      {o}
                    </label>
                  ))}
                  {Boolean(f.allow_other) && (
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">
                      <input
                        type="radio"
                        name={`rad_${k}`}
                        value="__OTHER__"
                        checked={val === "__OTHER__"}
                        onChange={() => updateField(k, "__OTHER__")}
                        className="accent-brand-600"
                      />
                      Lainnya
                    </label>
                  )}
                </div>
                {Boolean(f.allow_other) && val === "__OTHER__" && (
                  <Input
                    className="mt-2"
                    placeholder="Ketik pilihan lainnya..."
                    value={otherInputs[k] || ""}
                    onChange={(e) =>
                      setOtherInputs((prev) => ({
                        ...prev,
                        [k]: applyTextCase(e.target.value, f.text_case, true),
                      }))
                    }
                  />
                )}
              </FieldLabel>
            );
          }

          if (f.sub_type === "CHECKBOX") {
            let opts =
              f.options_source === "MASTER"
                ? getMasterOptionsList(masters, f.master_code)
                : JSON.parse(f.custom_options_json || "[]");
            if (f.text_case && f.text_case !== "NONE") {
              opts = opts.map((o) => applyTextCase(o, f.text_case));
            }
            opts = sortOptionsAlpha(opts);
            const arrVal = Array.isArray(val) ? val : [];
            const toggleItem = (item) => {
              if (arrVal.includes(item)) updateField(k, arrVal.filter((x) => x !== item));
              else updateField(k, [...arrVal, item]);
            };
            return (
              <FieldLabel key={f.id || k} label={f.label} required={Boolean(f.is_required)}>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {opts.map((o) => (
                    <label
                      key={o}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                        arrVal.includes(o)
                          ? "bg-brand-50 border-brand-500 text-brand-700"
                          : "bg-white border-slate-200 text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={arrVal.includes(o)}
                        onChange={() => toggleItem(o)}
                        className="accent-brand-600"
                      />
                      {o}
                    </label>
                  ))}
                  {Boolean(f.allow_other) && (
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={arrVal.includes("__OTHER__")}
                        onChange={() => toggleItem("__OTHER__")}
                        className="accent-brand-600"
                      />
                      Lainnya
                    </label>
                  )}
                </div>
                {Boolean(f.allow_other) && arrVal.includes("__OTHER__") && (
                  <Input
                    className="mt-2"
                    placeholder="Ketik pilihan lainnya..."
                    value={otherInputs[k] || ""}
                    onChange={(e) =>
                      setOtherInputs((prev) => ({
                        ...prev,
                        [k]: applyTextCase(e.target.value, f.text_case, true),
                      }))
                    }
                  />
                )}
              </FieldLabel>
            );
          }

          const itype =
            f.input_format === "DATE"
              ? "date"
              : f.input_format === "TIME"
              ? "time"
              : f.input_format === "EMAIL"
              ? "email"
              : "text";
          const isDecimal = f.input_format === "DECIMAL";
          return (
            <FieldLabel key={f.id || k} label={f.label} required={Boolean(f.is_required)} hint={ruleHints}>
              <Input
                type={itype}
                inputMode={isDecimal ? "decimal" : f.is_number_only ? "numeric" : undefined}
                value={val}
                placeholder={f.input_placeholder || (isDecimal ? "Contoh: 3,85 atau 3.85" : undefined)}
                required={Boolean(f.is_required)}
                maxLength={isDecimal ? undefined : f.max_digit || undefined}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (isDecimal) {
                    updateField(k, raw.replace(/[^0-9.,]/g, ""));
                  } else if (f.is_number_only) {
                    updateField(k, raw.replace(/[^0-9]/g, ""));
                  } else if (itype === "text") {
                    updateField(k, applyTextCase(raw, f.text_case, true));
                  } else if (itype === "email") {
                    updateField(k, raw.toLowerCase());
                  } else {
                    updateField(k, raw);
                  }
                }}
              />
            </FieldLabel>
          );
        })}

        {submitting && (
          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 flex items-center gap-2.5 text-xs font-bold text-brand-800">
            <Loader2 className="w-4 h-4 animate-spin text-brand-600 shrink-0" />
            <span>
              Sedang mengirim pengajuan surat ke server... Mohon tunggu hingga selesai, jangan klik ulang.
            </span>
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
          <Button type="button" variant="outline" disabled={submitting} onClick={closeLetterForm}>
            Batal
          </Button>
          <Button type="submit" loading={submitting}>
            {isAutoLetter ? (
              <>
                <Eye className="w-4 h-4" /> Preview Surat Sebelum Kirim
              </>
            ) : submitting ? (
              "Mengirim Pengajuan..."
            ) : reviseSub ? (
              "Kirim Perbaikan"
            ) : (
              "Kirim Pengajuan Surat"
            )}
          </Button>
        </div>
      </form>
        </>
      )}
    </Modal>
  );
}
