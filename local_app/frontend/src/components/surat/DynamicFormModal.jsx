import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileUp, Loader2, Plus, Trash2 } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest, applyTextCase, toIsoDateInput } from "../../lib/api";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import { FieldLabel, Input, Select, Textarea } from "../ui/Input";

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
      return [...new Set((masters.prodi || []).map((p) => p.jenjang))];
    }
    const list = jenjangFilter
      ? (masters.prodi || []).filter(
          (p) => String(p.jenjang || "").toLowerCase() === String(jenjangFilter).toLowerCase()
        )
      : masters.prodi || [];
    return list.map((p) => p.nama_lengkap_upper);
  }
  if (code === "MASTER_KAPRODI") return (masters.kaprodi || []).map((k) => k.nama_kaprodi);
  if (code === "MASTER_DOSEN") return (masters.dosen || []).map((d) => d.nama_pegawai);
  const cm = masters.custom_masters?.[code];
  if (cm && cm.items) {
    const col0 = cm.columns?.[0];
    return cm.items.map((it) => it[col0] || Object.values(it)[1] || "");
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
  const submittingRef = useRef(false);
  const lastInitKeyRef = useRef("");

  const fields = useMemo(() => letter?.fields || [], [letter]);

  // Initialize form state ONLY when modal opens for a letter/revision (never reset on background cache refresh)
  useEffect(() => {
    if (!open || !letter) {
      lastInitKeyRef.current = "";
      return;
    }
    const initKey = `${letter.id}:${reviseSub?.nomor_ajuan || "NEW"}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;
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

    submittingRef.current = true;
    setSubmitting(true);
    try {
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

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) closeLetterForm();
      }}
      title={reviseSub ? `Perbaikan Ajuan: ${reviseSub.nomor_ajuan}` : `Ajukan: ${letter.nama_surat}`}
      subtitle={
        letter.requires_validation
          ? letter.verifier_type === "PRODI"
            ? "Diverifikasi otomatis oleh Verifikator / Kaprodi Program Studi"
            : "Diverifikasi oleh Tim Akademik / TU FITK"
          : "Tanpa Validasi — Langsung terbit & kirim email otomatis"
      }
      maxWidth="max-w-3xl"
    >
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
                              const opts =
                                c.text_case && c.text_case !== "NONE"
                                  ? rawOpts.map((o) => applyTextCase(o, c.text_case))
                                  : rawOpts;
                              return (
                                <td key={ch} className="px-2 py-1.5 min-w-[145px] space-y-1">
                                  <select
                                    value={cellVal}
                                    onChange={(e) => updateGroupCell(k, rIdx, ch, e.target.value)}
                                    className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-brand-500"
                                  >
                                    <option value="">-- Pilih --</option>
                                    {opts.map((o) => (
                                      <option key={o} value={o}>
                                        {o}
                                      </option>
                                    ))}
                                    {Boolean(c.allow_other) && (
                                      <option value="__OTHER__">Lainnya (Ketik)...</option>
                                    )}
                                  </select>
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
                              const opts =
                                c.text_case && c.text_case !== "NONE"
                                  ? rawOpts.map((o) => applyTextCase(o, c.text_case))
                                  : rawOpts;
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
            const showFallbackSavedOpt =
              Boolean(val) && val !== "__OTHER__" && !opts.includes(val);

            return (
              <FieldLabel key={f.id || k} label={f.label} required={Boolean(f.is_required)} hint={ruleHints}>
                <div className="relative">
                  <Select
                    value={val}
                    disabled={isWilLoading}
                    required={Boolean(f.is_required)}
                    onChange={(e) => {
                      const chosen = e.target.value;
                      if (f.master_code === "MASTER_WILAYAH") {
                        handleWilayahChange(k, chosen);
                      } else if (f.master_code === "MASTER_PRODI" && k === "Jenjang") {
                        updateField("Jenjang", chosen);
                        updateField("Program Studi", "");
                      } else {
                        updateField(k, chosen);
                      }
                    }}
                  >
                    <option value="">
                      {isWilLoading ? `Memuat ${f.label}...` : `-- Pilih ${f.label} --`}
                    </option>
                    {showFallbackSavedOpt && <option value={val}>{val}</option>}
                    {opts.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                    {Boolean(f.allow_other) && (
                      <option value="__OTHER__">Lainnya (Ketik Sendiri)...</option>
                    )}
                  </Select>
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
            {submitting
              ? "Mengirim Pengajuan..."
              : reviseSub
              ? "Kirim Perbaikan"
              : "Kirim Pengajuan Surat"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
