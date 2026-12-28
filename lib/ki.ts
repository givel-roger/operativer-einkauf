import Anthropic from "@anthropic-ai/sdk";
import path from "node:path";
import type { Lead, KiBewertung } from "./daten";
import { dateiLesen, dateiPfad, type Datei } from "./unterlagen";

const MODELL = "claude-sonnet-4-20250514";

let client: Anthropic | null = null;
export function kiBereit() {
  return !!process.env.ANTHROPIC_API_KEY;
}
function ki() {
  if (!client) client = new Anthropic();
  return client;
}

const SCHEMA = {
  type: "object" as const,
  properties: {
    zusammenfassung: { type: "string" as const, description: "3-4 Sätze Gesamteinschätzung auf Deutsch" },
    staerken: { type: "array" as const, items: { type: "string" as const }, description: "2-5 Stärken des Bewerbers" },
    schwaechen: { type: "array" as const, items: { type: "string" as const }, description: "0-3 Schwächen oder offene Punkte" },
    empfehlung: { type: "string" as const, description: "Klare Empfehlung: sofort einladen / prüfen / eher absagen" },
    stellenabgleich: { type: "string" as const, description: "2-3 Sätze, wie gut die Person zur Stelle Teamleiter Operativer Einkauf bei Confiserie Bachmann passt" },
    note: { type: "integer" as const, description: "Gesamtnote 1 (ungeeignet) bis 10 (perfekt passend)" },
  },
  required: ["zusammenfassung", "staerken", "schwaechen", "empfehlung", "stellenabgleich", "note"] as const,
  additionalProperties: false as const,
};

function auftrag() {
  return `Du bewertest Bewerbungen für die Stelle «Teamleiter Operativer Einkauf» bei der Confiserie Bachmann AG in Luzern (Schweiz).

Die Stelle umfasst: Führung des operativen Einkaufs, Verhandlung mit Lieferanten, Bestandsmanagement, Qualitätssicherung der Rohstoffe, Zusammenarbeit mit Produktion und Logistik. Gesucht wird Erfahrung im Einkauf (idealerweise Lebensmittelbranche), Führungserfahrung, Verhandlungsgeschick, Deutsch fliessend.

Beurteile, wie gut die Person zu dieser Stelle passt. Beziehe alle vorhandenen Informationen ein: Formularangaben und — falls vorhanden — hochgeladene Unterlagen (Lebenslauf, Zeugnisse). Sei nüchtern und fair. Erfinde nichts: Was nicht belegt ist, gehört in die Schwächen oder offenen Punkte. Schreibe Deutsch mit Schweizer Schreibweise (ss statt ß).`;
}

function inhalt(l: Lead, docs: Datei[]) {
  const teile: Anthropic.ContentBlockParam[] = [];
  let budget = 15 * 1024 * 1024;
  for (const d of docs) {
    const ext = path.extname(d.name).toLowerCase();
    if (![".pdf", ".jpg", ".jpeg", ".png"].includes(ext) || d.groesse > budget) continue;
    const p = dateiPfad(l.id, d.name);
    if (!p) continue;
    const daten = dateiLesen(p).toString("base64");
    const anzeige = d.name.replace(/^\d{13}-/, "");
    teile.push({ type: "text", text: `Datei: ${anzeige}` });
    if (ext === ".pdf") teile.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: daten } });
    else teile.push({ type: "image", source: { type: "base64", media_type: ext === ".png" ? "image/png" : "image/jpeg", data: daten } });
    budget -= d.groesse;
  }
  const formular: Record<string, string> = {};
  if (l.data) {
    for (const [k, v] of Object.entries(l.data)) {
      if (v) formular[k] = v;
    }
  }
  formular["Name"] = l.name;
  formular["E-Mail"] = l.email;
  formular["Telefon"] = l.phone;
  formular["Score"] = `${l.score}% (${l.scoreLabel})`;

  teile.push({
    type: "text",
    text: `Bewerbung vom ${l.createdAt.slice(0, 10)}:\n${JSON.stringify(formular, null, 1)}\n\n${docs.length ? `${docs.length} Unterlage(n) beigelegt.` : "Keine Unterlagen hochgeladen."}\n\nBewerte diese Person für die Stelle Teamleiter Operativer Einkauf.`,
  });
  return teile;
}

export async function bewerten(l: Lead, docs: Datei[]): Promise<KiBewertung> {
  const teile = inhalt(l, docs);
  const antwort = await ki().messages.create({
    model: MODELL,
    max_tokens: 4000,
    system: auftrag(),
    messages: [{ role: "user", content: teile }],
  });
  const text = antwort.content.find(b => b.type === "text");
  if (!text || text.type !== "text") throw new Error("Keine Antwort erhalten");
  let raw: string = text.text;
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (jsonMatch) raw = jsonMatch[0];
  const e = JSON.parse(raw) as Omit<KiBewertung, "bewertetAm">;
  return {
    ...e,
    note: Math.max(1, Math.min(10, Math.round(e.note))),
    bewertetAm: new Date().toISOString(),
  };
}
