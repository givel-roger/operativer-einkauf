import { NextResponse } from "next/server";
import { checkAuth, leadLesen, leadSpeichern } from "@/lib/daten";
import { kiBereit, bewerten } from "@/lib/ki";
import { dateien } from "@/lib/unterlagen";

export async function POST(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  if (!(await checkAuth(key))) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  if (!kiBereit()) return NextResponse.json({ error: "ANTHROPIC_API_KEY nicht konfiguriert" }, { status: 500 });

  const { leadId } = await req.json();
  if (!leadId) return NextResponse.json({ error: "leadId fehlt" }, { status: 400 });

  const lead = await leadLesen(leadId);
  if (!lead) return NextResponse.json({ error: "Lead nicht gefunden" }, { status: 404 });

  try {
    const docs = dateien(leadId);
    const bewertung = await bewerten(lead, docs);
    lead.kiBewertung = bewertung;
    await leadSpeichern(lead);
    return NextResponse.json({ success: true, bewertung });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
