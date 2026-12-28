"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";

type Datei = { name: string; anzeige: string; groesse: number; zeit: number };

const ERLAUBT = [".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx"];
const MAX_MB = 10;
const CHUNK = 700 * 1024;

function formatGroesse(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UnterlagenUpload() {
  const params = useParams();
  const token = params.t as string;
  const [dateien, setDateien] = useState<Datei[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fortschritt, setFortschritt] = useState(0);
  const [fehler, setFehler] = useState("");
  const [erfolg, setErfolg] = useState("");
  const [gueltig, setGueltig] = useState<boolean | null>(null);

  const laden = useCallback(async () => {
    try {
      const res = await fetch(`/api/unterlagen?token=${encodeURIComponent(token)}`);
      if (!res.ok) { setGueltig(false); return; }
      setGueltig(true);
      setDateien(await res.json());
    } catch {
      setGueltig(false);
    }
  }, [token]);

  useEffect(() => { laden(); }, [laden]);

  async function hochladen(files: FileList) {
    setFehler("");
    setErfolg("");
    setUploading(true);
    let hochgeladen = 0;

    for (const file of Array.from(files)) {
      const ext = "." + file.name.split(".").pop()?.toLowerCase();
      if (!ERLAUBT.includes(ext)) { setFehler(`${file.name}: Dateityp nicht erlaubt`); continue; }
      if (file.size > MAX_MB * 1024 * 1024) { setFehler(`${file.name}: über ${MAX_MB} MB`); continue; }

      const buf = await file.arrayBuffer();
      const total = Math.ceil(buf.byteLength / CHUNK);
      const uploadId = crypto.randomUUID();

      for (let i = 0; i < total; i++) {
        const slice = buf.slice(i * CHUNK, (i + 1) * CHUNK);
        const daten = btoa(String.fromCharCode(...new Uint8Array(slice)));
        setFortschritt(Math.round(((i + 1) / total) * 100));
        const res = await fetch("/api/unterlagen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, dateiname: file.name, uploadId, index: i, total, daten }),
        });
        if (!res.ok) {
          const r = await res.json().catch(() => ({ error: "Fehler" }));
          setFehler(r.error || "Upload fehlgeschlagen");
          setUploading(false);
          return;
        }
      }
      hochgeladen++;
    }

    setUploading(false);
    setFortschritt(0);
    if (hochgeladen > 0) {
      setErfolg(`${hochgeladen} Datei(en) erfolgreich hochgeladen!`);
      laden();
    }
  }

  if (gueltig === null) return <div className="min-h-screen bg-gray-50 flex items-center justify-center"><p className="text-gray-400">Laden...</p></div>;
  if (gueltig === false) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-5">
      <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md text-center">
        <h1 className="text-xl font-bold text-gray-900 mb-2">Ungültiger Link</h1>
        <p className="text-gray-500">Dieser Upload-Link ist ungültig oder abgelaufen. Bitte verwende den Link aus deiner E-Mail.</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 p-5">
      <div className="max-w-lg mx-auto">
        <div className="bg-white rounded-2xl shadow-lg p-8 mb-6">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Unterlagen hochladen</h1>
          <p className="text-gray-500 text-sm mb-6">Lade deinen Lebenslauf und deine Arbeitszeugnisse hoch. PDF, Word oder Fotos (JPG/PNG), maximal {MAX_MB} MB pro Datei.</p>

          {fehler && <p className="text-red-600 text-sm mb-4 bg-red-50 p-3 rounded-lg">{fehler}</p>}
          {erfolg && <p className="text-green-600 text-sm mb-4 bg-green-50 p-3 rounded-lg">{erfolg}</p>}

          <label className={`block border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${uploading ? "border-blue-300 bg-blue-50" : "border-gray-300 hover:border-blue-400 hover:bg-blue-50"}`}>
            <input
              type="file"
              multiple
              accept={ERLAUBT.join(",")}
              className="hidden"
              disabled={uploading}
              onChange={e => e.target.files && hochladen(e.target.files)}
            />
            {uploading ? (
              <div>
                <p className="text-blue-600 font-medium mb-2">Wird hochgeladen... {fortschritt}%</p>
                <div className="w-full bg-blue-100 rounded-full h-2"><div className="bg-blue-600 h-2 rounded-full transition-all" style={{ width: `${fortschritt}%` }} /></div>
              </div>
            ) : (
              <div>
                <p className="text-gray-600 font-medium mb-1">Dateien hierhin ziehen oder klicken</p>
                <p className="text-gray-400 text-xs">PDF, Word, JPG oder PNG · max. {MAX_MB} MB</p>
              </div>
            )}
          </label>
        </div>

        {dateien.length > 0 && (
          <div className="bg-white rounded-2xl shadow-lg p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-3">Deine Unterlagen ({dateien.length})</h2>
            <div className="space-y-2">
              {dateien.map(d => (
                <div key={d.name} className="flex items-center justify-between bg-gray-50 rounded-lg p-3">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{d.anzeige}</p>
                    <p className="text-xs text-gray-400">{formatGroesse(d.groesse)}</p>
                  </div>
                  <span className="text-green-600 text-xs font-medium">✓ Hochgeladen</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
