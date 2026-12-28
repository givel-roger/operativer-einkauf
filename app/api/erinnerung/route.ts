import { NextResponse } from "next/server";
import { checkAuth, leadLesen, leadSpeichern } from "@/lib/daten";
import { unterlagenBitte } from "@/lib/mail";
import { uploadLink } from "@/lib/unterlagen";

export async function POST(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  if (!(await checkAuth(key))) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });

  const { leadId, art } = await req.json();
  if (!leadId) return NextResponse.json({ error: "leadId fehlt" }, { status: 400 });

  const lead = await leadLesen(leadId);
  if (!lead) return NextResponse.json({ error: "Lead nicht gefunden" }, { status: 404 });
  if (!lead.email) return NextResponse.json({ error: "Keine E-Mail-Adresse" }, { status: 400 });

  if (art === "whatsapp") {
    const link = uploadLink(leadId);
    const vorname = lead.name.split(" ")[0] || lead.name;
    const text = `Hallo ${vorname}, hier ist Irma von operativer-einkauf.ch. Danke für deine Bewerbung! Kannst du uns noch deinen Lebenslauf und deine Zeugnisse schicken? Das geht ganz einfach hier: ${link}`;
    const nummer = lead.phone.replace(/[^\d+]/g, "").replace(/^0/, "41").replace(/^\+/, "");

    lead.whatsappErinnerungAm = new Date().toISOString();
    await leadSpeichern(lead);

    return NextResponse.json({ success: true, waLink: `https://wa.me/${nummer}?text=${encodeURIComponent(text)}` });
  }

  const link = uploadLink(leadId);
  const erinnerung = !!lead.erinnerungAm;

  try {
    const ok = await unterlagenBitte(lead, link, erinnerung);
    if (!ok) return NextResponse.json({ error: "Mailversand nicht eingerichtet" }, { status: 500 });

    lead.erinnerungAm = new Date().toISOString();
    await leadSpeichern(lead);

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
