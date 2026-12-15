import React, { useEffect, useState } from "react";
import { ExternalLink, Mail, RefreshCw } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Modal from "../ui/Modal";
import Badge from "../ui/Badge";
import Button from "../ui/Button";

export default function EmailOutboxModal() {
  const { outboxOpen, setOutboxOpen, refreshOutboxCount, siteSettings } = useApp();
  const [emails, setEmails] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadEmails = async () => {
    setLoading(true);
    try {
      const data = await apiRequest("/api/email-outbox");
      setEmails(data.emails || []);
      await refreshOutboxCount();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (outboxOpen) loadEmails();
  }, [outboxOpen]);

  return (
    <Modal
      open={outboxOpen}
      onClose={() => setOutboxOpen(false)}
      title="Kotak Masuk Email Lokal (Preview Desain Email)"
      subtitle="Menampilkan notifikasi berdesain resmi FITK UIN Jakarta untuk registrasi, reset password, & surat terbit."
      maxWidth="max-w-3xl"
    >
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs text-slate-500">
          Menampilkan maksimal 60 email notifikasi terbaru
        </span>
        <Button variant="outline" size="xs" onClick={loadEmails} loading={loading}>
          <RefreshCw className="w-3.5 h-3.5" />
          Segarkan
        </Button>
      </div>

      {!emails.length ? (
        <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
          <Mail className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500 font-medium">
            Belum ada email terkirim pada sesi ini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {emails.map((m) => {
            const urls = String(m.body_text || "").match(/https?:\/\/[^\s]+/g) || [];
            const viewUrl = urls.find((u) => u.includes("page=surat"));
            const pdfUrl = urls.find((u) => u.includes("/drive/") || u.includes("drive.google.com"));

            return (
              <div
                key={m.id}
                className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-sm"
              >
                <div className="bg-gradient-to-r from-navy-900 to-brand-600 px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider opacity-85 font-bold">
                      FITK UIN Syarif Hidayatullah Jakarta
                    </div>
                    <div className="text-xs font-extrabold">{m.subject}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="teal">{m.trigger_type}</Badge>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Kepada: <b className="text-slate-800">{m.recipient_email}</b>
                    </span>
                    <span>{m.sent_at}</span>
                  </div>

                  <div className="whitespace-pre-wrap text-xs text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200 border-l-4 border-l-brand-600 leading-relaxed">
                    {m.body_text}
                  </div>

                  {(viewUrl || pdfUrl) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {viewUrl && (
                        <a href={viewUrl} target="_blank" rel="noreferrer">
                          <Button size="xs">
                            <ExternalLink className="w-3.5 h-3.5" /> Buka View Surat
                          </Button>
                        </a>
                      )}
                      {pdfUrl && (
                        <a href={pdfUrl} target="_blank" rel="noreferrer">
                          <Button size="xs" variant="outline">
                            <ExternalLink className="w-3.5 h-3.5" /> Unduh PDF
                          </Button>
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="bg-navy-950 text-slate-400 px-4 py-2 text-[10px] text-center">
                  {siteSettings?.footer_copyright ||
                    "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist"}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
