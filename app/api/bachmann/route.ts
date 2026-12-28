import { NextResponse } from "next/server";
import { checkAuth, leadLesen, leadSpeichern } from "@/lib/daten";
import { bachmannMailVorschau, bachmannSenden } from "@/lib/mail";
import { dateien, dateiPfad, dateiLesen } from "@/lib/unterlagen";
import path from "node:path";

const BACHMANN_EMAIL = process.env.BACHMANN_EMAIL || "jobs@bachmann-luzern.ch";
const CC_EMAILS = ["givel@marktindex.ch", "irma@leadhunter.ch"];

export async function POST(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  if (!(await checkAuth(key))) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });

  const { leadId, aktion } = await req.json();
  if (!leadId) return NextResponse.json({ error: "leadId fehlt" }, { status: 400 });

  const lead = await leadLesen(leadId);
  if (!lead) return NextResponse.json({ error: "Lead nicht gefunden" }, { status: 404 });

  const docs = dateien(leadId);
  const zusammenfassung = lead.kiBewertung?.zusammenfassung || "";
  const dateiNamen = docs.map(d => d.anzeige);

  if (aktion === "vorschau") {
    const { betreff, html } = bachmannMailVorschau(lead, zusammenfassung, dateiNamen);
    return NextResponse.json({
      betreff,
      html,
      an: BACHMANN_EMAIL,
      cc: CC_EMAILS,
      unterlagen: dateiNamen,
    });
  }

  if (aktion === "senden") {
    const anhaenge: { name: string; content: string }[] = [];
    let summe = 0;
    for (const d of docs) {
      const p = dateiPfad(leadId, d.name);
      if (!p) continue;
      const buf = dateiLesen(p);
      if (summe + buf.length > 9 * 1024 * 1024) break;
      summe += buf.length;
      anhaenge.push({
        name: path.basename(d.name).replace(/^\d{13}-/, ""),
        content: buf.toString("base64"),
      });
    }

    try {
      await bachmannSenden({
        lead,
        an: BACHMANN_EMAIL,
        cc: CC_EMAILS,
        zusammenfassung,
        anhaenge,
        dateiNamen,
      });

      lead.gesendetAnBachmann = new Date().toISOString();
      lead.bachmannStatus = "gesendet";
      await leadSpeichern(lead);

      return NextResponse.json({ success: true });
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });
}
