import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { UNTERLAGEN_DIR } from "./daten";

export const ERLAUBT = new Set([".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx"]);
export const MAX_MB = 10;
export const MAX_DATEIEN = 30;

let secret: string | null = null;
function geheimnis() {
  if (secret) return secret;
  const secretFile = path.join(UNTERLAGEN_DIR, ".secret");
  try {
    secret = readFileSync(secretFile, "utf-8").trim();
  } catch {
    secret = randomBytes(32).toString("hex");
    mkdirSync(UNTERLAGEN_DIR, { recursive: true });
    writeFileSync(secretFile, secret, { mode: 0o600 });
  }
  return secret;
}

function signatur(leadId: string) {
  return createHmac("sha256", geheimnis()).update(`unterlagen|${leadId}`).digest("base64url").slice(0, 32);
}

export function uploadToken(leadId: string) {
  return `${leadId}.${signatur(leadId)}`;
}

export function uploadLink(leadId: string) {
  return `https://www.operativer-einkauf.ch/unterlagen/${uploadToken(leadId)}`;
}

export function tokenPruefen(token: string): string | null {
  const [id, sig] = String(token || "").split(".");
  if (!id || !sig) return null;
  const soll = Buffer.from(signatur(id));
  const ist = Buffer.from(sig);
  return soll.length === ist.length && timingSafeEqual(soll, ist) ? id : null;
}

function ordner(leadId: string) {
  return path.join(UNTERLAGEN_DIR, leadId.replace(/[^a-zA-Z0-9_-]/g, "_"));
}

export function sichererName(name: string) {
  const ext = path.extname(name).toLowerCase();
  const basis = path.basename(name, path.extname(name)).normalize("NFC").replace(/[^\p{L}\p{N} ._-]/gu, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "datei";
  return basis + ext;
}

export type Datei = { name: string; anzeige: string; groesse: number; zeit: number };

export function dateien(leadId: string): Datei[] {
  const dir = ordner(leadId);
  let namen: string[] = [];
  try {
    namen = readdirSync(dir).filter(f => !f.startsWith("."));
  } catch {
    return [];
  }
  return namen
    .map(n => {
      const st = statSync(path.join(dir, n));
      const m = n.match(/^(\d{13})-(.*)$/);
      return { name: n, anzeige: m ? m[2] : n, groesse: st.size, zeit: m ? Number(m[1]) : st.mtimeMs };
    })
    .sort((a, b) => a.zeit - b.zeit);
}

export function dateiPfad(leadId: string, name: string) {
  const dir = ordner(leadId);
  const ziel = path.join(dir, path.basename(name));
  if (!ziel.startsWith(dir + path.sep) || !existsSync(ziel)) return null;
  return ziel;
}

export function dateiLesen(p: string) {
  return readFileSync(p);
}

export function dateiAblegen(leadId: string, dateiname: string, daten: Buffer) {
  const name = sichererName(dateiname);
  if (!ERLAUBT.has(path.extname(name).toLowerCase()) || !daten.length || daten.length > MAX_MB * 1024 * 1024) return null;
  if (dateien(leadId).length >= MAX_DATEIEN) return null;
  const dir = ordner(leadId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${Date.now()}-${name}`), daten, { mode: 0o640 });
  return name;
}

export function stueckSpeichern(o: { leadId: string; dateiname: string; uploadId: string; index: number; total: number; daten: Buffer }) {
  const name = sichererName(o.dateiname);
  if (!ERLAUBT.has(path.extname(name).toLowerCase())) throw new Error("Dateityp nicht erlaubt (PDF, Word, JPG oder PNG)");
  const uid = o.uploadId.replace(/[^a-z0-9-]/gi, "").slice(0, 60);
  if (!uid || o.total < 1 || o.total > 30 || o.index < 0 || o.index >= o.total) throw new Error("Ungültiger Upload");
  if (!o.daten.length || o.daten.length > 800 * 1024) throw new Error("Teil zu gross");
  if (dateien(o.leadId).length >= MAX_DATEIEN) throw new Error("Es sind schon genug Dateien da.");
  const tmp = path.join(UNTERLAGEN_DIR, ".tmp", `${o.leadId}-${uid}`);
  mkdirSync(tmp, { recursive: true });
  writeFileSync(path.join(tmp, String(o.index)), o.daten);
  if (o.index !== o.total - 1) return { fertig: false };
  const teile: Buffer[] = [];
  for (let i = 0; i < o.total; i++) {
    const p = path.join(tmp, String(i));
    if (!existsSync(p)) throw new Error(`Teil ${i + 1} fehlt, bitte nochmals versuchen`);
    teile.push(readFileSync(p));
  }
  const alles = Buffer.concat(teile);
  rmSync(tmp, { recursive: true, force: true });
  if (alles.length > MAX_MB * 1024 * 1024) throw new Error(`Datei über ${MAX_MB} MB`);
  const dir = ordner(o.leadId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${Date.now()}-${name}`), alles, { mode: 0o640 });
  return { fertig: true, name };
}
