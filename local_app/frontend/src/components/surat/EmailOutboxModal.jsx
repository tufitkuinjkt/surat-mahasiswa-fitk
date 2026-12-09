import React, { useEffect, useState } from "react";
import { Mail, RefreshCw } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Modal from "../ui/Modal";
import Badge from "../ui/Badge";
import Button from "../ui/Button";

export default function EmailOutboxModal() {
  const { outboxOpen, setOutboxOpen, refreshOutboxCount } = useApp();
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
      title="Kotak Masuk Email Lokal (Simulator SMTP)"
      subtitle="Menampilkan seluruh notifikasi registrasi, reset password, surat terbit, revisi, dan penolakan."
      maxWidth="max-w-3xl"
    >
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs text-slate-500">
          Menampilkan maksimal 60 email notifikasi terbaru
        </span>
        <Button variant="outline" size="xs" onClick={loadEmails} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Segarkan
        </Button>
      </div>

      {!emails.length ? (
        <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
          <Mail className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500 font-medium">Belum ada email terkirim pada sesi ini.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {emails.map((m) => (
            <div
              key={m.id}
              className="border border-slate-200 rounded-2xl p-4 bg-white hover:border-brand-200 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <Badge tone="teal">{m.trigger_type}</Badge>
                  <span className="text-xs font-bold text-slate-800">{m.recipient_email}</span>
                </div>
                <span className="text-[11px] text-slate-400">{m.sent_at}</span>
              </div>
              <div className="text-sm font-bold text-slate-900 mb-2">{m.subject}</div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100 leading-relaxed">
                {m.body_text}
              </pre>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
