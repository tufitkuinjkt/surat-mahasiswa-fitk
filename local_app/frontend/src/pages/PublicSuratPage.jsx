import React, { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import OfficialLetterView from "../components/surat/OfficialLetterView";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";

export default function PublicSuratPage() {
  const { route, navigate } = useApp();
  const [surat, setSurat] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError("");
    apiRequest(
      `/api/public/surat?no=${encodeURIComponent(route.no || "")}&sig=${encodeURIComponent(
        route.sig || ""
      )}`
    )
      .then((res) => setSurat(res.surat))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [route.no, route.sig]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {loading ? (
        <Card className="text-center py-12 text-sm text-slate-500">
          Memverifikasi keaslian dokumen digital FITK...
        </Card>
      ) : error ? (
        <Card className="text-center py-10 space-y-4">
          <div className="text-base font-extrabold text-rose-700">{error}</div>
          <Button variant="outline" onClick={() => navigate("tracking")}>
            Ke Halaman Tracking
          </Button>
        </Card>
      ) : (
        <OfficialLetterView surat={surat} onBack={() => navigate("tracking")} />
      )}
    </div>
  );
}
