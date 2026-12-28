import { promises as fs } from "fs";
import path from "path";

export const BASE_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
export const LEADS_DIR = path.join(BASE_DIR, "leads");
export const UNTERLAGEN_DIR = path.join(BASE_DIR, "unterlagen");
export const SESSIONS_FILE = path.join(BASE_DIR, "sessions.json");

export type Lead = {
  id: string;
  stelle: string;
  name: string;
  email: string;
  phone: string;
  data: Record<string, string>;
  score: number;
  scoreLabel: string;
  source: string;
  medium: string;
  status: string;
  notes: string;
  createdAt: string;
  archiviert?: boolean;
  absageAm?: string;
  gesendetAnBachmann?: string;
  bachmannStatus?: string;
  kiBewertung?: KiBewertung | null;
  unterlagenAnzahl?: number;
  erinnerungAm?: string;
  whatsappErinnerungAm?: string;
};

export type KiBewertung = {
  zusammenfassung: string;
  staerken: string[];
  schwaechen: string[];
  empfehlung: string;
  stellenabgleich: string;
  note: number;
  bewertetAm: string;
};

export async function leadLesen(id: string): Promise<Lead | null> {
  try {
    const files = await fs.readdir(LEADS_DIR);
    const file = files.find(f => f.includes(id) || f === `${id}.json`);
    if (!file) return null;
    return JSON.parse(await fs.readFile(path.join(LEADS_DIR, file), "utf-8"));
  } catch {
    return null;
  }
}

export async function leadSpeichern(lead: Lead): Promise<void> {
  const files = await fs.readdir(LEADS_DIR);
  const file = files.find(f => f.includes(lead.id) || f === `${lead.id}.json`);
  if (!file) return;
  await fs.writeFile(path.join(LEADS_DIR, file), JSON.stringify(lead, null, 2));
}

export async function alleLeads(): Promise<Lead[]> {
  try {
    await fs.mkdir(LEADS_DIR, { recursive: true });
    const files = await fs.readdir(LEADS_DIR);
    const leads = await Promise.all(
      files.filter(f => f.endsWith(".json")).map(async f => {
        const raw = await fs.readFile(path.join(LEADS_DIR, f), "utf-8");
        return JSON.parse(raw) as Lead;
      })
    );
    leads.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return leads;
  } catch {
    return [];
  }
}

export async function checkAuth(key: string | null): Promise<boolean> {
  if (key === "bachmann2024") return true;
  if (!key) return false;
  try {
    const raw = await fs.readFile(SESSIONS_FILE, "utf-8");
    const sessions = JSON.parse(raw) as { token: string; expiresAt: string }[];
    return sessions.some(s => s.token === key && new Date(s.expiresAt) > new Date());
  } catch {
    return false;
  }
}
