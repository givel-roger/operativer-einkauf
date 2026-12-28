import { NextResponse } from "next/server";
import { tokenPruefen, stueckSpeichern, dateien, dateiPfad, dateiLesen, dateiAblegen, ERLAUBT, MAX_MB } from "@/lib/unterlagen";
import { checkAuth, leadLesen, leadSpeichern } from "@/lib/daten";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { token, dateiname, uploadId, index, total, daten } = body;

    const leadId = tokenPruefen(token);
    if (!leadId) return NextResponse.json({ error: "Ungültiger Link" }, { status: 403 });

    const result = stueckSpeichern({
      leadId,
      dateiname,
      uploadId,
      index,
      total,
      daten: Buffer.from(daten, "base64"),
    });

    if (result.fertig) {
      const lead = await leadLesen(leadId);
      if (lead) {
        lead.unterlagenAnzahl = dateien(leadId).length;
        await leadSpeichern(lead);
      }
    }

    return NextResponse.json({ success: true, fertig: result.fertig });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const key = url.searchParams.get("key");

  let leadId: string | null = null;

  if (token) {
    leadId = tokenPruefen(token);
  } else if (key) {
    if (!(await checkAuth(key))) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
    leadId = url.searchParams.get("leadId");
  }

  if (!leadId) return NextResponse.json({ error: "Ungültig" }, { status: 403 });

  const dateiName = url.searchParams.get("datei");
  if (dateiName) {
    const p = dateiPfad(leadId, dateiName);
    if (!p) return NextResponse.json({ error: "Datei nicht gefunden" }, { status: 404 });
    const buf = dateiLesen(p);
    const ext = dateiName.toLowerCase();
    let ct = "application/octet-stream";
    if (ext.endsWith(".pdf")) ct = "application/pdf";
    else if (ext.endsWith(".jpg") || ext.endsWith(".jpeg")) ct = "image/jpeg";
    else if (ext.endsWith(".png")) ct = "image/png";
    return new Response(buf, { headers: { "Content-Type": ct, "Content-Disposition": `inline; filename="${dateiName.replace(/^\d{13}-/, "")}"` } });
  }

  return NextResponse.json(dateien(leadId));
}

export async function PUT(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  if (!(await checkAuth(key))) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });

  try {
    const formData = await req.formData();
    const leadId = formData.get("leadId") as string;
    const file = formData.get("datei") as File;
    if (!leadId || !file) return NextResponse.json({ error: "leadId und datei sind Pflicht" }, { status: 400 });

    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!ERLAUBT.has(ext)) return NextResponse.json({ error: `Dateityp nicht erlaubt. Erlaubt: ${[...ERLAUBT].join(", ")}` }, { status: 400 });
    if (file.size > MAX_MB * 1024 * 1024) return NextResponse.json({ error: `Datei über ${MAX_MB} MB` }, { status: 400 });

    const buf = Buffer.from(await file.arrayBuffer());
    const name = dateiAblegen(leadId, file.name, buf);
    if (!name) return NextResponse.json({ error: "Konnte nicht gespeichert werden" }, { status: 500 });

    const lead = await leadLesen(leadId);
    if (lead) {
      lead.unterlagenAnzahl = dateien(leadId).length;
      await leadSpeichern(lead);
    }

    return NextResponse.json({ success: true, name });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
