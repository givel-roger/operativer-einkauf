export function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function mailBereit() {
  return !!process.env.BREVO_API_KEY && !!process.env.MAIL_FROM;
}

type Anhang = { name: string; content: string };

export async function mailSenden(o: {
  an: { email: string; name?: string }[];
  cc?: { email: string; name?: string }[];
  betreff: string;
  html: string;
  antwortAn?: { email: string; name?: string };
  anhaenge?: Anhang[];
}) {
  const key = process.env.BREVO_API_KEY;
  const von = process.env.MAIL_FROM;
  if (!key || !von || !o.an.length) {
    console.log("mail nicht gesendet (Brevo nicht eingerichtet):", o.betreff);
    return false;
  }
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "operativer-einkauf.ch", email: von },
      to: o.an,
      cc: o.cc?.length ? o.cc : undefined,
      replyTo: o.antwortAn,
      subject: o.betreff,
      htmlContent: o.html,
      attachment: o.anhaenge?.length ? o.anhaenge : undefined,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
  return true;
}

function rahmen(titel: string, inhalt: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#14171c">
  <div style="background:#14171c;color:#fbfaf7;padding:14px 22px;font-weight:bold">operativer-einkauf.ch · ${esc(titel)}</div>
  <div style="border:1px solid #e4e0d8;border-top:none;padding:22px;line-height:1.55;font-size:15px">${inhalt}</div>
</div>`;
}

function gruss() {
  return `<p style="margin:18px 0 0">Freundliche Grüsse<br>Irma Eckermann<br><span style="color:#5b6068;font-size:13px">operativer-einkauf.ch · Marktindex AG, Luzern</span></p>`;
}

export async function unterlagenBitte(lead: { name: string; email: string }, uploadUrl: string, erinnerung: boolean) {
  const vorname = lead.name.split(" ")[0] || lead.name;
  const text = erinnerung
    ? `Danke nochmals für deine Bewerbung. Eine kleine Erinnerung: Uns fehlen noch Unterlagen von dir. Lade bitte deinen <b>Lebenslauf</b> und deine <b>Arbeitszeugnisse</b> hoch:`
    : `Danke für deine Bewerbung als <b>Teamleiter Operativer Einkauf</b>. Damit wir dich schneller beurteilen können, lade bitte noch deinen <b>Lebenslauf</b> und deine <b>Zeugnisse</b> hoch:`;
  const html = rahmen(erinnerung ? "Erinnerung: Unterlagen" : "Deine Unterlagen", `
    <p style="margin:0 0 12px">Hallo ${esc(vorname)}</p>
    <p style="margin:0 0 16px">${text}</p>
    <p style="margin:0 0 16px"><a href="${esc(uploadUrl)}" style="background:#2563eb;color:#fff;font-weight:bold;text-decoration:none;padding:12px 22px;display:inline-block;border-radius:8px">Unterlagen hochladen</a></p>
    <p style="margin:0 0 12px;color:#5b6068;font-size:13px">PDF, Word oder Fotos (JPG/PNG), bis 10 MB pro Datei. Der Link ist nur für dich bestimmt.</p>
    ${gruss()}`);
  return mailSenden({
    an: [{ email: lead.email, name: lead.name }],
    betreff: erinnerung ? "Erinnerung: deine Unterlagen für operativer-einkauf.ch" : "Deine Bewerbung: bitte Unterlagen hochladen",
    html,
  });
}

export function bachmannMailVorschau(lead: { name: string; email: string; phone: string; data: Record<string, string> }, zusammenfassung: string, dateiNamen: string[]) {
  const fakten: [string, string][] = [
    ["Name", lead.name],
    ["E-Mail", lead.email],
    ["Telefon", lead.phone],
  ];
  if (lead.data) {
    for (const [k, v] of Object.entries(lead.data)) {
      if (v) fakten.push([k, v]);
    }
  }
  const betreff = `Operativer Einkauf — ${lead.name}`;
  const html = rahmen("Bewerberdossier", `
    <p style="margin:0 0 14px">Für die Stelle <b>Teamleiter Operativer Einkauf</b> schlagen wir folgende Person vor:</p>
    <table style="border-collapse:collapse;font-size:15px;margin:0 0 14px">${fakten.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#5b6068">${esc(k)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join("")}</table>
    ${zusammenfassung ? `<p style="margin:0 0 14px"><b>Einschätzung:</b> ${esc(zusammenfassung)}</p>` : ""}
    <p style="margin:0 0 4px">${dateiNamen.length ? `Im Anhang: ${dateiNamen.length} Unterlage(n).` : "Keine Unterlagen vorhanden."}</p>
    ${gruss()}`);
  return { betreff, html };
}

export async function bachmannSenden(o: {
  lead: { name: string; email: string; phone: string; data: Record<string, string> };
  an: string;
  cc: string[];
  zusammenfassung: string;
  anhaenge: Anhang[];
  dateiNamen: string[];
}) {
  const { betreff, html } = bachmannMailVorschau(o.lead, o.zusammenfassung, o.dateiNamen);
  return mailSenden({
    an: [{ email: o.an }],
    cc: o.cc.map(email => ({ email })),
    betreff,
    html,
    anhaenge: o.anhaenge,
  });
}
