import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileCheck2,
  FileSearch,
  FileText,
  GraduationCap,
  Layers,
  MapPin,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import StatsStrip from "../components/ui/StatsStrip";
import { FadeUp, StaggerGrid, StaggerItem } from "../components/ui/Motion";

const ICON_TILES = [
  { bg: "bg-brand-500", icon: FileCheck2 },
  { bg: "bg-emerald-500", icon: GraduationCap },
  { bg: "bg-violet-500", icon: Users },
  { bg: "bg-amber-500", icon: Award },
  { bg: "bg-rose-500", icon: ScrollText },
  { bg: "bg-sky-500", icon: BookOpen },
  { bg: "bg-teal-600", icon: Compass },
  { bg: "bg-indigo-500", icon: Layers },
  { bg: "bg-cyan-600", icon: FileText },
];

export default function HomePage() {
  const { user, letters, masters, openLetterForm, navigate } = useApp();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("Semua");

  const categories = useMemo(() => {
    const cats = new Set(letters.map((x) => x.kategori).filter(Boolean));
    return ["Semua", ...Array.from(cats)];
  }, [letters]);

  const filteredLetters = useMemo(() => {
    return letters.filter((lt) => {
      const okCat = catFilter === "Semua" || lt.kategori === catFilter;
      const q = search.trim().toLowerCase();
      const okQ =
        !q ||
        lt.nama_surat.toLowerCase().includes(q) ||
        lt.kode.toLowerCase().includes(q) ||
        (lt.deskripsi || "").toLowerCase().includes(q);
      return okCat && okQ;
    });
  }, [letters, catFilter, search]);

  return (
    <div className="space-y-12 pb-8">
      {/* 1. Hero Banner (Mirrors clean cyan-white Gyanastra layout) */}
      <section className="hero-aura border-b border-brand-100/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 lg:pt-12 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Hero Left Copy */}
            <FadeUp className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/90 border border-brand-200/80 text-[11px] font-bold tracking-widest uppercase text-slate-500 shadow-sm">
                <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                <span>PENGAJUAN</span>
                <ArrowRight className="w-3 h-3 text-brand-500" />
                <span>VERIFIKASI</span>
                <ArrowRight className="w-3 h-3 text-brand-500" />
                <span>TERBIT QR</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
                Persuratan Cepat
                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-brand-600 to-cyan-500 mt-1">
                  Layanan Digital FITK
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                Platform persuratan terpadu Fakultas Ilmu Tarbiyah dan Keguruan UIN Jakarta.
                Pengisian form pintar terhubung Master Data, validasi Akademik &amp; Prodi
                secara daring, QR Code otentikasi surat, serta pengarsipan subfolder otomatis.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
                <a href="#katalog-surat">
                  <Button size="md">
                    <span>Pilih Layanan Surat</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </a>
                <Button variant="outline" size="md" onClick={() => navigate("tracking")}>
                  <FileSearch className="w-4 h-4 text-brand-600" />
                  <span>Lacak Surat</span>
                </Button>
                {!user && (
                  <Button variant="secondary" size="md" onClick={() => navigate("login")}>
                    Masuk / Daftar
                  </Button>
                )}
              </div>
            </FadeUp>

            {/* Hero Right Visual Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.1 }}
              className="lg:col-span-6 relative"
            >
              <div className="relative rounded-2xl overflow-hidden border border-white shadow-soft bg-gradient-to-br from-[#e7f7fa] to-[#f4fbfd] p-2">
                <img
                  src="/images/hero_illustration.jpg"
                  alt="Ilustrasi Layanan Persuratan Digital FITK"
                  className="w-full h-64 sm:h-80 lg:h-[340px] object-cover rounded-xl"
                />

                {/* Floating Micro Badge Top Right */}
                <motion.div
                  animate={{ y: [0, -5, 0] }}
                  transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                  className="hidden sm:flex items-center gap-2.5 px-3.5 py-2.5 bg-white/95 backdrop-blur border border-brand-100 rounded-2xl shadow-card absolute top-5 right-5"
                >
                  <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="text-xs leading-tight">
                    <div className="font-extrabold text-slate-900">Verifikasi QR</div>
                    <div className="text-[11px] text-slate-500">Valid • Anti-Palsu</div>
                  </div>
                </motion.div>
              </div>
            </motion.div>
          </div>

          {/* 2. Floating 4-Column KPI Strip */}
          <div className="mt-10 -mb-24 relative z-10">
            <StatsStrip
              items={[
                { icon: FileText, value: `${letters.length}`, label: "Layanan Surat Aktif" },
                { icon: GraduationCap, value: `${(masters.prodi || []).length}`, label: "Program Studi & Kaprodi" },
                { icon: Users, value: `${(masters.dosen || []).length}`, label: "Dosen Pembimbing Terdata" },
                { icon: MapPin, value: "83.762", label: "Wilayah Indonesia Terindeks" },
              ]}
            />
          </div>
        </div>
      </section>

      {/* 3. Layanan Persuratan Grid Section */}
      <section id="katalog-surat" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2.5">
          <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-slate-400">
            KATALOG LAYANAN PERSURATAN DIGITAL
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">
            Lebih Dari Sekadar Formulir,
            <span className="block text-brand-600">Semua Proses Terhubung Otomatis</span>
          </h2>
          <p className="text-sm text-slate-600">
            Pilih jenis surat yang dibutuhkan. Setiap surat memiliki aturan pengisian, pemetaan
            verifikator (Akademik / Prodi), serta format penomoran dan warna tema resmi.
          </p>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  catFilter === cat
                    ? "bg-brand-600 text-white shadow-sm"
                    : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau kode surat..."
              className="w-full pl-9 pr-3.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 focus:bg-white transition"
            />
          </div>
        </div>

        {/* Cards Grid or Empty Catalog State */}
        {filteredLetters.length === 0 ? (
          <Card className="text-center py-12 space-y-3 border-dashed">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">
              {letters.length === 0
                ? "Belum Ada Format Surat Aktif"
                : "Surat Tidak Ditemukan"}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              {letters.length === 0
                ? "Database master (Prodi, Kaprodi, Dosen, Wilayah, & Custom Database) telah siap. Superadmin dapat membuat format surat baru di menu Custom Form & Surat."
                : "Coba ubah kata kunci pencarian atau pilih kategori lain."}
            </p>
            {letters.length === 0 && (
              <div className="pt-2">
                {user?.role_code === "SUPERADMIN" ? (
                  <Button onClick={() => navigate("admin")}>
                    Buat Format Surat di Superadmin →
                  </Button>
                ) : (
                  <Button variant="secondary" onClick={() => navigate("login")}>
                    Masuk sebagai Superadmin →
                  </Button>
                )}
              </div>
            )}
          </Card>
        ) : (
          <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredLetters.map((lt, idx) => {
              const tile = ICON_TILES[idx % ICON_TILES.length];
              const Icon = tile.icon;
              return (
                <StaggerItem key={lt.id}>
                  <Card
                    hoverable
                    onClick={() => openLetterForm(lt)}
                    className="h-full flex flex-col justify-between group border border-slate-200/90 hover:border-brand-300"
                  >
                    <div>
                      <div className="flex items-start gap-4">
                        <div
                          className={`w-12 h-12 rounded-2xl ${tile.bg} text-white flex items-center justify-center shrink-0 shadow-sm`}
                        >
                          <Icon className="w-6 h-6" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="text-[11px] font-extrabold text-brand-700 uppercase tracking-wide">
                              {lt.kode}
                            </span>
                            <Badge tone={lt.requires_validation ? "amber" : "green"}>
                              {lt.requires_validation
                                ? lt.verifier_type === "PRODI"
                                  ? "Verifikasi Prodi"
                                  : "Verifikasi Akademik"
                                : "Auto-Terbit"}
                            </Badge>
                          </div>
                          <h3 className="text-base font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors leading-snug">
                            {lt.nama_surat}
                          </h3>
                        </div>
                      </div>

                      <p className="text-xs text-slate-500 leading-relaxed mt-3.5 line-clamp-2">
                        {lt.deskripsi}
                      </p>
                    </div>

                    <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-400">
                        {(lt.fields || []).length} isian form • {lt.kategori}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-600 group-hover:text-white flex items-center justify-center transition-colors">
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </Card>
                </StaggerItem>
              );
            })}
          </StaggerGrid>
        )}

        {/* 4. Bottom CTA Banner */}
        <FadeUp delay={0.1}>
          <div className="cta-banner-grad rounded-2xl border border-brand-200/70 p-6 sm:p-8 shadow-card">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5">
                <div className="bg-white rounded-2xl border border-brand-100 p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900">
                      Otentikasi &amp; Arsip Drive
                    </span>
                    <Badge tone="green">
                      <CheckCircle2 className="w-3 h-3" /> QR VERIFIED
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Setiap surat terbit mendapat penomoran induk global anti-ganda, QR validasi daring,
                    dan tersimpan otomatis ke subfolder Google Drive beserta berkas unggahan pemohon.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                  Sudah Mengajukan Surat?{" "}
                  <span className="text-brand-600">Lacak Secara Real-Time!</span>
                </h3>
                <p className="text-sm text-slate-600 max-w-xl">
                  Pantau posisi pengajuan Anda dari submit, tahap pemeriksaan oleh Verifikator
                  Akademik atau Kaprodi, revisi berkas, hingga surat resmi terbit beserta PDF.
                </p>
                <div className="pt-1 flex flex-wrap gap-3">
                  <Button variant="outline" onClick={() => navigate("tracking")}>
                    <FileSearch className="w-4 h-4 text-brand-600" />
                    Buka Halaman Tracking Surat
                    <ArrowRight className="w-4 h-4 text-brand-600" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </FadeUp>
      </section>
    </div>
  );
}
