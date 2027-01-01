"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

type Order = {
  id: string;
  created_at: string;
  confirmed_at?: string | null;
  exported_at?: string | null;
  full_name: string;
  phone: string;
  address_place: string;
  postal_code: string;
  product_name: string;
  source: string;
  total: number;
  status: string;
  gift_pack?: boolean | null;
};

type Red = {
  id: string; src: string;
  naziv: string; proizvod: string; ulica: string; posta: string;
  telefon: string; masa: number; opis: string; iznos: number;
  postaUpitna: boolean; poklon: boolean; iskljucen: boolean;
};

type Post = {
  masa: number; vrsta: string; paketa: number;
  povratnica: string; osiguranje: string; otvaranje: string;
  vikend: string; zamjenska: string; ambalaza: string;
  poklonTekst: string;
  maseArtikla: Record<string, number>;
};

const ZADANO: Post = {
  masa: 2, vrsta: "PAKET", paketa: 1,
  povratnica: "ne", osiguranje: "ne", otvaranje: "da",
  vikend: "ne", zamjenska: "ne", ambalaza: "ne",
  poklonTekst: "POKLON",
  maseArtikla: {},
};

const ZAGLAVLJE = [
  "Naziv primaoca*","Ulica/Adresa*","Poštanski broj*","Mjesto/Grad*","Kontakt osoba*",
  "Telefon*","Broj računa/eksterna šifra","Vrsta pošiljke*","Masa pošiljke*","Broj paketa*",
  "Vrijednost*","Opis pošiljke*","Hitna pošiljka do (h)","Otkupnina iznos","Povratnica (da/ne)",
  "Osiguranje (da/ne)","Dozvoljeno otvaranje (da/ne)","Dostava vikendom (da/ne)",
  "Zamjenska pošiljka (da/ne)","Povrat ambalaže (da/ne)",
];

const SIRINE = [26,30,13,18,20,16,24,14,13,12,12,30,16,15,15,15,22,18,20,18];

/* Neki preglednici nemaju bs-BA i ispišu "2027 M01 1" umjesto datuma */
const MJESECI = ["januar","februar","mart","april","maj","juni",
  "juli","august","septembar","oktobar","novembar","decembar"];

/* Šifre artikala — bez imena brenda. Sve je promjenjivo u panelu
   na stranici, ovo su samo početne vrijednosti. */
const SIFRE: Record<string, string> = {
  "mak-4u1": "MAK 4u1",      "makita-4u1": "MAK 4u1",
  "makita-3u1": "MAK 3u1",   "makita-2u1": "MAK 2u1",
  "milwaukee-4u1": "MIL 4u1","dewalt-3u1": "DEW 3u1",
  "makita-busilica": "MAK BUS", "dewalt-busilica": "DEW BUS",
  "makita-pila": "MAK PIL",  "makita-freza": "MAK FRZ",
  "makita-puhac": "MAK PUH", "makita-motorka": "MAK MOT",
  "aku-trimer": "AKU TRM",   "auto-kisobran": "KIS",
  "zakacke": "ZAK",          "zakacke-mreza": "ZAK",
  "mini-projektor": "PRJ",   "elektricna-muhalica": "MUH",
  "usmjerivac-klima": "USM", "klima-ventilator": "VNT",
  "plan-ishrane": "PLN",     "kitchen-cleaner": "KUH",
  "wild-tornado": "ODV",     "zastita-stakla": "ZST",
  "potkapa": "PTK",
};

const KRATICE: Record<string, string> = {
  makita: "MAK", milwaukee: "MIL", dewalt: "DEW", bosch: "BSH", einhell: "EIN",
};

/* Za artikle koje još nemamo u listi — izvede nešto čitljivo iz slug-a */
function autoSifra(src: string): string {
  const d = (src || "").toLowerCase().split(/[-_\s]+/).filter(Boolean);
  if (!d.length) return "ART";
  const out = d.map((r) =>
    KRATICE[r] ? KRATICE[r] : /^\d+u\d+$/.test(r) ? r : r.slice(0, 3).toUpperCase());
  return out.slice(0, 2).join(" ");
}

async function fetchAll<T>(tabela: string, ): Promise<T[]> {
  const n = 1000; let od = 0; const sve: T[] = [];
  for (;;) {
    const { data, error } = await supabase.from(tabela).select("*")
      .order("created_at", { ascending: false }).range(od, od + n - 1);
    if (error) throw error;
    if (!data || !data.length) break;
    sve.push(...(data as T[]));
    if (data.length < n) break;
    od += n;
  }
  return sve;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const dkey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const datumO = (o: Order) => new Date(o.confirmed_at || o.created_at);

/* Poštanski — ostaju samo cifre. "76300 Bijeljina" → "76300"
   Pazi na pozivni broj: "+387 75300" ne smije postati "38775". */
function ocistiPostu(s: string): { posta: string; skracena: boolean; sumnjiva: boolean } {
  let c = (s || "").replace(/\D/g, "");
  if (c.startsWith("00387")) c = c.slice(5);
  else if (c.startsWith("387") && c.length > 5) c = c.slice(3);
  const skracena = c.length > 5;
  const posta = skracena ? c.slice(0, 5) : c;
  // bh. poštanski brojevi idu od 70000 do 89999
  const sumnjiva = posta.length === 5 && !/^[78]/.test(posta);
  return { posta, skracena, sumnjiva };
}

/* Dijeli listu na n ravnomjernih grupa: 32 na 3 → 11, 11, 10 */
function podijeli<T>(niz: T[], n: number): T[][] {
  const out: T[][] = [];
  let poc = 0;
  for (let i = 0; i < n && poc < niz.length; i++) {
    const vel = Math.ceil((niz.length - poc) / (n - i));
    out.push(niz.slice(poc, poc + vel));
    poc += vel;
  }
  return out;
}

function formatTel(t: string) {
  const c = (t || "").replace(/\D/g, "");
  let s = c;
  if (s.startsWith("00387")) s = "0" + s.slice(5);
  else if (s.startsWith("387")) s = "0" + s.slice(3);
  if (s.length === 9) return `${s.slice(0,3)}/${s.slice(3,6)}-${s.slice(6)}`;
  if (s.length === 8) return `${s.slice(0,2)}/${s.slice(2,5)}-${s.slice(5)}`;
  return t || "";
}

/* ─── Pisanje .xlsx fajla bez ijedne biblioteke ───
   .xlsx je ZIP s par XML fajlova. Pišemo ga ručno da ne ovisimo
   ni o čemu iz npm-a i da build nikad ne pukne na nedostajućem paketu. */

const CRC_TAB = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = CRC_TAB[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function zip(fajlovi: { ime: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const dijelovi: any[] = [];   // any zbog razlika u TS verzijama oko Uint8Array
  const centralni: Uint8Array[] = [];
  let pomak = 0;

  for (const f of fajlovi) {
    const ime = enc.encode(f.ime);
    const c = crc32(f.data);
    const n = f.data.length;

    const lh = new Uint8Array(30 + ime.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, c, true);
    lv.setUint32(18, n, true);
    lv.setUint32(22, n, true);
    lv.setUint16(26, ime.length, true);
    lh.set(ime, 30);
    dijelovi.push(lh, f.data);

    const ch = new Uint8Array(46 + ime.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, c, true);
    cv.setUint32(20, n, true);
    cv.setUint32(24, n, true);
    cv.setUint16(28, ime.length, true);
    cv.setUint32(42, pomak, true);
    ch.set(ime, 46);
    centralni.push(ch);

    pomak += lh.length + n;
  }

  const cdVel = centralni.reduce((a, c) => a + c.length, 0);
  const eo = new Uint8Array(22);
  const ev = new DataView(eo.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, fajlovi.length, true);
  ev.setUint16(10, fajlovi.length, true);
  ev.setUint32(12, cdVel, true);
  ev.setUint32(16, pomak, true);

  centralni.forEach((c) => dijelovi.push(c));
  dijelovi.push(eo);
  return new Blob(dijelovi as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const xmlEsc = (s: string) =>
  String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function kol(n: number): string {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}

/* Gradi .xlsx iz tablice vrijednosti. Broj ide kao broj, tekst kao tekst. */
function napraviXlsx(redovi: (string | number | null)[][], sirine: number[]): Blob {
  const enc = new TextEncoder();
  const u8 = (s: string) => enc.encode(s);
  const XD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  const cols = sirine.map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");

  const red = (celije: (string | number | null)[], r: number) => {
    const c = celije.map((v, i) => {
      if (v === null || v === undefined || v === "") return "";
      const ref = `${kol(i + 1)}${r}`;
      if (typeof v === "number" && isFinite(v))
        return `<c r="${ref}"><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(String(v))}</t></is></c>`;
    }).join("");
    return `<row r="${r}">${c}</row>`;
  };

  const sheet = XD +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<cols>${cols}</cols><sheetData>` +
    redovi.map((r, i) => red(r, i + 1)).join("") +
    "</sheetData></worksheet>";

  return zip([
    { ime: "[Content_Types].xml", data: u8(XD +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      "</Types>") },
    { ime: "_rels/.rels", data: u8(XD +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>") },
    { ime: "xl/workbook.xml", data: u8(XD +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>') },
    { ime: "xl/_rels/workbook.xml.rels", data: u8(XD +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      "</Relationships>") },
    { ime: "xl/worksheets/sheet1.xml", data: u8(sheet) },
  ]);
}

export default function Posta() {
  const [svi, setSvi] = useState<Order[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [redovi, setRedovi] = useState<Red[]>([]);
  const [post, setPost] = useState<Post>(ZADANO);
  const [sifre, setSifre] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [greska, setGreska] = useState<string | null>(null);
  const [poruka, setPoruka] = useState<string | null>(null);
  const [radi, setRadi] = useState(false);
  const [otvPost, setOtvPost] = useState(false);
  const [otvSif, setOtvSif] = useState(false);
  const [izvezen, setIzvezen] = useState(false);
  const [nemaKolone, setNemaKolone] = useState(false);
  const [filterD, setFilterD] = useState<string>("sve");
  const [sPoslanim, setSPoslanim] = useState(false);
  const [brFajlova, setBrFajlova] = useState(1);
  const [samPostavio, setSamPostavio] = useState(false);
  const [potvrdiCiscenje, setPotvrdiCiscenje] = useState(false);
  const [fajlovi, setFajlovi] = useState<{ ime: string; blob: Blob; n: number }[]>([]);
  const [skinuti, setSkinuti] = useState<string[]>([]);
  const [kopirano, setKopirano] = useState(false);
  const [otvSpisak, setOtvSpisak] = useState(true);

  useEffect(() => {
    try {
      const a = localStorage.getItem("posta_postavke");
      if (a) setPost({ ...ZADANO, ...JSON.parse(a) });
      const b = localStorage.getItem("posta_sifre");
      if (b) setSifre(JSON.parse(b));
    } catch {}
  }, []);

  const snimiPost = (p: Post) => {
    setPost(p);
    try { localStorage.setItem("posta_postavke", JSON.stringify(p)); } catch {}
  };
  const snimiSifre = (s: Record<string, string>) => {
    setSifre(s);
    try { localStorage.setItem("posta_sifre", JSON.stringify(s)); } catch {}
  };

  /* Konačna šifra za artikal: tvoja izmjena → naša lista → izvedena iz slug-a */
  const sifraZa = useCallback(
    (src: string) => (sifre[src] ?? SIFRE[src] ?? autoSifra(src)).trim() || "ART",
    [sifre]);

  const ucitaj = useCallback(async () => {
    setLoading(true); setGreska(null); setIzvezen(false); setPoruka(null);
    try {
      const sve = await fetchAll<Order>("orders");
      setSvi(sve);
      setNemaKolone(sve.length > 0 && !("exported_at" in sve[0]));
    } catch (e: any) {
      setGreska(e?.message || "Greška pri učitavanju.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { ucitaj(); }, [ucitaj]);

  const potvrdjene = useMemo(
    () => svi.filter((o) => o.status === "potvrdjena"), [svi]);

  const datumi = useMemo(() => {
    const m: Record<string, number> = {};
    potvrdjene
      .filter((o) => sPoslanim || nemaKolone || !o.exported_at)
      .forEach((o) => { const k = dkey(datumO(o)); m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[0].localeCompare(a[0]));
  }, [potvrdjene, sPoslanim, nemaKolone]);

  const granicaK = useMemo(() => dkey(new Date(Date.now() - 14 * 864e5)), []);
  const noviji = useMemo(() => datumi.filter(([k]) => k >= granicaK), [datumi, granicaK]);
  const stariji = useMemo(() => datumi.filter(([k]) => k < granicaK), [datumi, granicaK]);
  const starijihBr = useMemo(() => stariji.reduce((a, d) => a + d[1], 0), [stariji]);

  useEffect(() => {
    if (samPostavio || !datumi.length) return;
    setFilterD(noviji.length ? noviji[0][0] : datumi[0][0]);
    setSamPostavio(true);
  }, [datumi, noviji, samPostavio]);

  useEffect(() => {
    let l = potvrdjene;
    if (!sPoslanim && !nemaKolone) l = l.filter((o) => !o.exported_at);
    if (filterD === "starije") l = l.filter((o) => dkey(datumO(o)) < granicaK);
    else if (filterD !== "sve") l = l.filter((o) => dkey(datumO(o)) === filterD);
    setOrders(l);
    setPotvrdiCiscenje(false);
    setFajlovi([]); setSkinuti([]); setIzvezen(false);
  }, [potvrdjene, filterD, sPoslanim, nemaKolone, granicaK]);

  /* Adresa ide kako je kupac upisao — pošta sama izvlači grad iz broja */
  useEffect(() => {
    setRedovi(orders.map((o) => {
      const { posta, skracena, sumnjiva } = ocistiPostu(o.postal_code);
      const poklon = !!o.gift_pack;
      const pt = (post.poklonTekst || "POKLON").trim();
      return {
        id: o.id, src: o.source,
        naziv: (o.full_name || "").trim(),
        proizvod: (o.product_name || "").trim(),
        ulica: (o.address_place || "").trim(),
        posta, postaUpitna: skracena || sumnjiva, poklon,
        telefon: formatTel(o.phone),
        masa: post.maseArtikla[o.source] ?? post.masa,
        opis: poklon ? `1X ${pt} 1X ${sifraZa(o.source)}` : `1X ${sifraZa(o.source)}`,
        iznos: Number((o.total || 0).toFixed(2)),
        iskljucen: false,
      };
    }));
  }, [orders, post.masa, post.maseArtikla, post.poklonTekst, sifraZa]);

  const izmijeni = (id: string, polje: keyof Red, v: any) =>
    setRedovi((p) => p.map((r) => r.id === id ? { ...r, [polje]: v } : r));

  const problemi = useCallback((r: Red) => {
    const p: string[] = [];
    if (!r.naziv) p.push("nema imena");
    if (!r.ulica) p.push("nema adrese");
    if (r.posta.length !== 5) p.push("poštanski broj");
    if ((r.telefon || "").replace(/\D/g, "").length < 8) p.push("telefon");
    if (!r.iznos || r.iznos <= 0) p.push("iznos");
    if (!r.masa || r.masa <= 0) p.push("masa");
    if (!r.opis.trim()) p.push("opis");
    return p;
  }, []);

  const aktivni = redovi.filter((r) => !r.iskljucen);
  const blokirani = aktivni.filter((r) => problemi(r).length > 0);
  const skraceni = aktivni.filter((r) => r.postaUpitna && !problemi(r).length);
  const ukupnoOtkup = aktivni.reduce((s, r) => s + r.iznos, 0);
  const artikala = new Set(aktivni.map((r) => r.src)).size;
  const sPoklonom = aktivni.filter((r) => r.poklon).length;

  /* Spisak za naručivanje robe — zbraja po artiklu, poklone posebno */
  const spisak = useMemo(() => {
    const m: Record<string, { sifra: string; naziv: string; n: number }> = {};
    aktivni.forEach((r) => {
      if (!m[r.src]) m[r.src] = { sifra: sifraZa(r.src), naziv: r.proizvod, n: 0 };
      m[r.src].n += 1;
    });
    return Object.values(m).sort((a, b) => b.n - a.n || a.sifra.localeCompare(b.sifra));
  }, [aktivni, sifraZa]);

  const datumSpiska = useMemo(() => {
    const d = filterD !== "sve" && filterD !== "starije"
      ? new Date(filterD + "T12:00:00") : new Date();
    return `${d.getDate()}. ${MJESECI[d.getMonth()]} ${d.getFullYear()}.`;
  }, [filterD]);

  function tekstSpiska() {
    const l = [`SPISAK — ${datumSpiska}`, ""];
    spisak.forEach((a) =>
      l.push(`${a.n}x ${a.sifra}${a.naziv && a.naziv !== a.sifra ? ` — ${a.naziv}` : ""}`));
    if (sPoklonom) { l.push(""); l.push(`${sPoklonom}x POKLON`); }
    l.push("");
    l.push(`Ukupno: ${aktivni.length} artikala${sPoklonom ? `, ${sPoklonom} poklona` : ""}`);
    return l.join("\n");
  }

  async function kopirajSpisak() {
    const t = tekstSpiska();
    try {
      await navigator.clipboard.writeText(t);
      setKopirano(true); setTimeout(() => setKopirano(false), 2200);
      return;
    } catch {}
    // stariji preglednici ili stranica bez https
    const ta = document.createElement("textarea");
    ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.focus(); ta.select();
    try {
      document.execCommand("copy");
      setKopirano(true); setTimeout(() => setKopirano(false), 2200);
    } catch {
      setGreska("Preglednik ne da kopiranje — skini spisak kao .txt.");
    }
    document.body.removeChild(ta);
  }

  function skiniSpisak() {
    const b = new Blob(["\uFEFF" + tekstSpiska()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = url;
    const o = filterD !== "sve" && filterD !== "starije" ? filterD : dkey(new Date());
    a.download = `spisak-${o}.txt`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }
  const srcUIzboru = useMemo(
    () => Array.from(new Set(orders.map((o) => o.source))).sort(), [orders]);

  /* Preglednik blokira više automatskih skidanja zaredom, pa fajlove
     samo pripremimo — svaki se skida klikom, a klik se nikad ne blokira. */
  function izvezi() {
    if (!aktivni.length) return;
    setRadi(true); setPoruka(null); setGreska(null);
    try {
      const grupe = podijeli(aktivni, Math.max(1, Math.min(brFajlova, aktivni.length)));
      const oznaka = filterD !== "sve" && filterD !== "starije" ? filterD : dkey(new Date());

      const spremni = grupe.map((g, i) => {
        const tablica: (string | number | null)[][] = [ZAGLAVLJE];
        g.forEach((r) => {
          tablica.push([
            r.naziv, r.ulica, Number(r.posta), null, r.naziv,
            r.telefon, r.id, post.vrsta, Number(r.masa), post.paketa,
            Number(r.iznos), r.opis, null, Number(r.iznos), post.povratnica,
            post.osiguranje, post.otvaranje, post.vikend, post.zamjenska, post.ambalaza,
          ]);
        });
        return {
          ime: grupe.length > 1
            ? `posta-${oznaka}-${i + 1}od${grupe.length}.xlsx`
            : `posta-${oznaka}.xlsx`,
          blob: napraviXlsx(tablica, SIRINE),
          n: g.length,
        };
      });

      setFajlovi(spremni);
      setSkinuti([]);
      setIzvezen(true);
      // jedan fajl ne treba klik — preglednik to dozvoljava
      if (spremni.length === 1) skini(spremni[0]);
    } catch (e: any) {
      setGreska(e?.message || "Greška pri izradi fajla.");
    }
    setRadi(false);
  }

  function skini(f: { ime: string; blob: Blob; n: number }) {
    const url = URL.createObjectURL(f.blob);
    const a = document.createElement("a");
    a.href = url; a.download = f.ime;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    setSkinuti((p) => p.includes(f.ime) ? p : [...p, f.ime]);
  }

  /* Svi fajlovi odjednom, zapakovani u jedan .zip */
  async function skiniSve() {
    if (!fajlovi.length) return;
    setRadi(true);
    try {
      const dijelovi = [];
      for (const f of fajlovi)
        dijelovi.push({ ime: f.ime, data: new Uint8Array(await f.blob.arrayBuffer()) });
      const b = zip(dijelovi);
      const url = URL.createObjectURL(b);
      const a = document.createElement("a");
      a.href = url;
      a.download = fajlovi[0].ime.replace(/-1od\d+\.xlsx$/, "").replace(/\.xlsx$/, "") + ".zip";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 8000);
      setSkinuti(fajlovi.map((f) => f.ime));
    } catch (e: any) {
      setGreska(e?.message || "Greška pri pakovanju.");
    }
    setRadi(false);
  }

  async function oznaciPoslano() {
    if (!aktivni.length) return;
    setRadi(true); setPoruka(null);
    try {
      const ids = aktivni.map((r) => r.id);
      const p: any = { status: "otkucano" };
      if (!nemaKolone) p.exported_at = new Date().toISOString();
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from("orders").update(p).in("id", ids.slice(i, i + 200));
        if (error) throw error;
      }
      setPoruka(`${ids.length} narudžbi prebačeno u "otkucano".`);
      await ucitaj();
    } catch (e: any) {
      setGreska(e?.message || "Greška pri označavanju.");
    }
    setRadi(false);
  }

  async function sakrijStarije() {
    setRadi(true); setGreska(null); setPoruka(null);
    try {
      const ids = orders.map((o) => o.id);
      const sad = new Date().toISOString();
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from("orders")
          .update({ exported_at: sad }).in("id", ids.slice(i, i + 200));
        if (error) throw error;
      }
      setPoruka(`${ids.length} starih narudžbi sklonjeno s liste. Status im je ostao isti.`);
      setPotvrdiCiscenje(false);
      await ucitaj();
    } catch (e: any) {
      setGreska(e?.message || "Greška pri označavanju.");
    }
    setRadi(false);
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800&family=Inter:wght@400;500;600;700;800&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        body{background:#07080c}
        .ap{font-family:'Inter',system-ui,sans-serif;background:#07080c;color:#e9ecf3;min-height:100vh;
          font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
        .num{font-family:'Outfit',sans-serif;letter-spacing:-.025em}
        .w{max-width:1180px;margin:0 auto;padding:20px 15px 60px}
        @media(min-width:1000px){.w{padding:34px 30px 70px}}

        .hd{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;
          margin-bottom:20px;flex-wrap:wrap}
        .t1{font-size:26px;font-weight:800;color:#fff;letter-spacing:-.03em}
        @media(min-width:1000px){.t1{font-size:31px}}
        .t2{font-size:13px;color:#79839a;font-weight:500;margin-top:4px}
        .lnk{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}
        .lnk a{color:#60a5fa;font-size:12px;font-weight:600;text-decoration:none}
        .bb{background:#141822;border:1px solid #272c3a;color:#79839a;font-family:inherit;
          font-size:12.5px;font-weight:600;padding:9px 13px;border-radius:9px;cursor:pointer}
        .bb:hover{color:#fff}

        .kg{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}
        @media(min-width:760px){.kg{grid-template-columns:repeat(4,1fr);gap:12px}}
        .k{background:#0e1016;border:1px solid #1d212c;border-radius:15px;padding:15px}
        @media(min-width:1000px){.k{padding:18px}}
        .k.g{background:linear-gradient(160deg,#0d1f1a,#0b1715);border-color:#1b4a3c}
        .k.o{background:linear-gradient(160deg,#211707,#17110a);border-color:#5c3f12}
        .kl{font-size:10.5px;font-weight:700;color:#525c73;text-transform:uppercase;letter-spacing:.09em}
        .k.g .kl{color:#34d399}.k.o .kl{color:#fbbf24}
        .kv{font-size:26px;font-weight:800;color:#fff;margin-top:7px;line-height:1}
        @media(min-width:1000px){.kv{font-size:30px}}
        .k.g .kv{color:#34d399}.k.o .kv{color:#fbbf24}
        .ks{font-size:11px;color:#525c73;font-weight:600;margin-top:7px}

        .nt{border-radius:14px;padding:15px 17px;margin-bottom:12px;font-size:13px;
          font-weight:600;line-height:1.65}
        .nt.w1{background:#1a1407;border:1px solid #5c3f12;color:#fcd34d}
        .nt.e1{background:#1f1013;border:1px solid #58232a;color:#fca5a5}
        .nt.s1{background:#0c1a15;border:1px solid #1b4a3c;color:#6ee7b7}
        .nt code{background:rgba(0,0,0,.35);padding:2px 7px;border-radius:5px;
          font-family:ui-monospace,monospace;font-size:12px;display:inline-block;margin-top:5px}

        .dt{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;padding-bottom:3px;margin-top:14px}
        .dt::-webkit-scrollbar{display:none}
        .db{flex-shrink:0;background:#141822;border:1px solid #272c3a;color:#79839a;font-family:inherit;
          font-size:12.5px;font-weight:600;padding:9px 13px;border-radius:9px;cursor:pointer;
          white-space:nowrap;display:flex;align-items:center;gap:7px}
        .db:hover{color:#fff;border-color:#3a4254}
        .db.on{background:#1d4ed8;border-color:#2563eb;color:#fff;font-weight:700}
        .db b{background:rgba(0,0,0,.28);padding:1px 7px;border-radius:50px;font-size:11px;font-weight:800}
        .db.on b{background:rgba(255,255,255,.22)}
        .db.st{border-color:#5c3f12;color:#fbbf24}
        .db.st.on{background:#92400e;border-color:#b45309;color:#fff}
        .old{background:#17110a;border:1px solid #5c3f12;border-radius:12px;padding:14px;margin-top:14px}
        .oldt{font-size:12.5px;color:#fcd34d;font-weight:500;line-height:1.65}
        .oldb{background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.35);color:#fbbf24;
          font-family:inherit;font-size:12.5px;font-weight:700;padding:10px 15px;border-radius:9px;
          cursor:pointer;margin-top:12px}
        .oldb:hover{background:rgba(251,191,36,.2)}
        .oldr{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
        .oldy{background:#b45309;border:none;color:#fff;font-family:inherit;font-size:12.5px;
          font-weight:700;padding:10px 15px;border-radius:9px;cursor:pointer}
        .oldn{background:transparent;border:1px solid #3a4254;color:#79839a;font-family:inherit;
          font-size:12.5px;font-weight:600;padding:10px 15px;border-radius:9px;cursor:pointer}
        .oldi{font-size:11.5px;color:#92400e;font-weight:600;flex:1 1 180px}
        .chk{display:flex;align-items:center;gap:8px;margin-top:13px;cursor:pointer;
          font-size:12.5px;font-weight:600;color:#79839a;user-select:none}
        .chk input{width:16px;height:16px;accent-color:#2563eb;cursor:pointer}
        .chk:hover{color:#e9ecf3}
        .sp{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:13px;
          padding-bottom:13px;border-bottom:1px solid #1d212c;width:100%}
        .spl{font-size:12.5px;font-weight:600;color:#79839a}
        .spb{display:flex;gap:3px;background:#141822;border:1px solid #272c3a;border-radius:9px;padding:3px}
        .spg{background:transparent;border:none;color:#79839a;font-family:inherit;font-size:12.5px;
          font-weight:700;padding:7px 13px;border-radius:6px;cursor:pointer;min-width:36px}
        .spg.on{background:#272c3a;color:#fff}
        .spg:disabled{opacity:.3;cursor:not-allowed}
        .spi{font-size:11.5px;color:#525c73;font-weight:600}
        .c{background:#0e1016;border:1px solid #1d212c;border-radius:17px;padding:17px;margin-bottom:12px}
        @media(min-width:1000px){.c{padding:21px}}
        .ch{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
        .ct{font-size:15px;font-weight:700;color:#fff}
        .cs{font-size:11.5px;color:#525c73;font-weight:500;margin-top:2px}

        .pg{display:grid;grid-template-columns:repeat(2,1fr);gap:11px;margin-top:16px}
        @media(min-width:760px){.pg{grid-template-columns:repeat(4,1fr)}}
        .f{display:flex;flex-direction:column;gap:5px}
        .fl{font-size:10px;font-weight:700;color:#525c73;text-transform:uppercase;letter-spacing:.07em}
        .fi{background:#141822;border:1px solid #272c3a;border-radius:9px;padding:9px 11px;
          font-family:inherit;font-size:13px;font-weight:600;color:#fff;outline:none;width:100%}
        .fi:focus{border-color:#60a5fa}
        .fi.bad{border-color:#f87171;background:#1a0f12}
        select.fi{cursor:pointer}

        .og{display:grid;grid-template-columns:1fr;gap:10px}
        @media(min-width:1100px){.og{grid-template-columns:1fr 1fr}}
        .o{background:#0e1016;border:1px solid #1d212c;border-radius:14px;padding:14px}
        .o.warn{border-color:#5c3f12;background:linear-gradient(160deg,#17110a,#0e1016)}
        .o.bad{border-color:#58232a;background:linear-gradient(160deg,#1a0f12,#0e1016)}
        .o.off{opacity:.4}
        .oh{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px}
        .oi{font-size:14px;font-weight:700;color:#fff}
        .om{font-size:11.5px;color:#525c73;font-weight:500;margin-top:3px}
        .pk{display:inline-block;margin-left:8px;background:rgba(167,139,250,.14);
          border:1px solid rgba(167,139,250,.32);color:#c4b5fd;font-size:10px;font-weight:800;
          padding:2px 8px;border-radius:50px;vertical-align:middle;letter-spacing:.02em}
        .op{font-size:16px;font-weight:800;color:#34d399;white-space:nowrap}
        .og2{display:grid;grid-template-columns:1fr 1fr;gap:9px}
        .og3{display:grid;grid-template-columns:90px 1fr;gap:9px;margin-top:9px}
        .og4{display:grid;grid-template-columns:1fr 90px;gap:9px;margin-top:9px}
        .sfg{display:grid;grid-template-columns:1fr;gap:10px;margin-top:16px}
        @media(min-width:700px){.sfg{grid-template-columns:1fr 1fr}}
        @media(min-width:1100px){.sfg{grid-template-columns:1fr 1fr 1fr}}
        .sfr{display:flex;align-items:center;gap:10px;background:#141822;border:1px solid #1d212c;
          border-radius:10px;padding:10px 12px}
        .sfn{flex:1;min-width:0;font-size:11.5px;color:#79839a;font-weight:600;
          white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .sfi{width:118px;flex-shrink:0;background:#0e1016;border:1px solid #272c3a;border-radius:8px;
          padding:8px 10px;font-family:ui-monospace,monospace;font-size:12.5px;font-weight:700;
          color:#fff;outline:none;text-align:center}
        .sfi:focus{border-color:#60a5fa}
        .sfp{font-size:11px;color:#34d399;font-weight:700;width:86px;flex-shrink:0;text-align:right;
          font-family:ui-monospace,monospace}
        .tag{display:inline-block;font-size:10px;font-weight:800;padding:3px 8px;border-radius:50px;
          text-transform:uppercase;letter-spacing:.05em;margin-bottom:9px}
        .tag.w{background:rgba(251,191,36,.13);color:#fbbf24}
        .tag.b{background:rgba(248,113,113,.13);color:#f87171}
        .sk{background:none;border:none;color:#525c73;font-family:inherit;font-size:11.5px;
          font-weight:600;cursor:pointer;margin-top:11px;padding:0;text-decoration:underline}
        .sk:hover{color:#f87171}

        .act{position:sticky;bottom:0;background:linear-gradient(180deg,rgba(7,8,12,0),#07080c 32%);
          padding:22px 0 0;margin-top:20px}
        .acti{background:#0e1016;border:1px solid #272c3a;border-radius:16px;padding:15px;
          display:flex;align-items:center;justify-content:space-between;gap:13px;flex-wrap:wrap}
        .bx{background:linear-gradient(135deg,#10b981,#059669);border:none;color:#04110c;
          font-family:inherit;font-size:14.5px;font-weight:800;padding:14px 24px;border-radius:11px;
          cursor:pointer;flex:1;min-width:200px}
        .bx:disabled{opacity:.4;cursor:not-allowed}
        .bm{background:rgba(96,165,250,.12);border:1px solid rgba(96,165,250,.35);color:#60a5fa;
          font-family:inherit;font-size:14px;font-weight:700;padding:14px 20px;border-radius:11px;
          cursor:pointer;flex:1;min-width:200px}
        .bm:disabled{opacity:.4;cursor:not-allowed}
        .sp-c{border-color:#2a3550;background:linear-gradient(160deg,#0d1220,#0e1016)}
        .sp-a{display:flex;gap:6px;align-items:center;flex-shrink:0}
        .spb2{background:#141822;border:1px solid #2f3647;color:#9aa4ba;font-family:inherit;
          font-size:12px;font-weight:700;padding:8px 12px;border-radius:8px;cursor:pointer;
          white-space:nowrap}
        .spb2:hover{color:#fff;border-color:#3f4759}
        .spb2.ok{background:rgba(52,211,153,.14);border-color:rgba(52,211,153,.4);color:#34d399}
        .spx{background:transparent;border:none;color:#525c73;font-size:12px;cursor:pointer;
          padding:8px 4px;font-family:inherit}
        .sl{margin-top:15px;border-top:1px solid #1d212c;padding-top:13px}
        .sli{display:flex;align-items:baseline;gap:11px;padding:9px 11px;border-radius:9px}
        .sli:nth-child(odd){background:#11141c}
        .slk{font-family:'Outfit',sans-serif;font-size:19px;font-weight:800;color:#fff;
          min-width:52px;text-align:right;flex-shrink:0;font-variant-numeric:tabular-nums}
        .sls{font-family:ui-monospace,monospace;font-size:13px;font-weight:700;color:#60a5fa;
          min-width:88px;flex-shrink:0}
        .sln{font-size:12.5px;color:#79839a;font-weight:500;min-width:0;overflow:hidden;
          text-overflow:ellipsis;white-space:nowrap}
        .sli.pk2{background:rgba(167,139,250,.09);margin-top:7px;
          border:1px solid rgba(167,139,250,.24)}
        .sli.pk2 .sls{color:#c4b5fd}
        .slz{margin-top:13px;padding-top:12px;border-top:1px solid #1d212c;font-size:12.5px;
          color:#79839a;font-weight:600}
        .slz b{color:#fff;font-size:14px}
        @media(max-width:520px){
          .sls{min-width:0}
          .sln{display:none}
        }
        .fw{width:100%;background:#0b0d12;border:1px solid #272c3a;border-radius:13px;
          padding:13px;margin-bottom:13px}
        .fwh{display:flex;align-items:center;justify-content:space-between;gap:10px;
          flex-wrap:wrap;margin-bottom:11px}
        .fwt{font-size:12.5px;font-weight:600;color:#79839a}
        .fwc{font-size:11px;font-weight:800;color:#fbbf24;background:rgba(251,191,36,.12);
          padding:3px 9px;border-radius:50px;white-space:nowrap}
        .fwc.ok{color:#34d399;background:rgba(52,211,153,.12)}
        .fwl{display:grid;grid-template-columns:1fr;gap:7px}
        @media(min-width:700px){.fwl{grid-template-columns:1fr 1fr}}
        .fb{display:flex;align-items:center;gap:10px;background:#141822;border:1px solid #2f3647;
          border-radius:10px;padding:11px 13px;cursor:pointer;font-family:inherit;text-align:left;
          transition:all .14s;width:100%}
        .fb:hover{background:#1a1f2c;border-color:#3f4759}
        .fb.ok{background:#0c1714;border-color:#1b4a3c}
        .fbi{font-size:14px;font-weight:800;color:#60a5fa;flex-shrink:0;width:16px}
        .fb.ok .fbi{color:#34d399}
        .fbn{flex:1;min-width:0;font-size:12px;font-weight:700;color:#e9ecf3;
          font-family:ui-monospace,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .fbc{font-size:11px;font-weight:600;color:#525c73;flex-shrink:0;white-space:nowrap}
        .fz{width:100%;margin-top:9px;background:transparent;border:1px dashed #3a4254;
          color:#79839a;font-family:inherit;font-size:12px;font-weight:600;padding:10px;
          border-radius:9px;cursor:pointer}
        .fz:hover{color:#e9ecf3;border-color:#525c73}
        .empty{background:#0e1016;border:1px dashed #272c3a;border-radius:15px;padding:46px 20px;
          text-align:center;color:#525c73;font-size:13.5px;font-weight:600;line-height:1.7}
        .load{text-align:center;padding:80px 20px;color:#525c73;font-weight:600}
      `}</style>

      <div className="ap"><div className="w">

        <div className="hd">
          <div>
            <div className="t1">Export za poštu</div>
            <div className="t2">Potvrđene narudžbe koje još nisu poslane</div>
            <div className="lnk">
              <a href="/orders7847312">→ Narudžbe</a>
              <a href="/dashboard">→ Dashboard</a>
              <a href="/analitika">→ Analitika</a>
            </div>
          </div>
          <button className="bb" onClick={ucitaj} disabled={radi}>↻ Osvježi</button>
        </div>

        {loading ? <div className="load">Učitavam narudžbe…</div> : (
          <>
            {greska && <div className="nt e1">⚠️ {greska}</div>}
            {poruka && <div className="nt s1">✅ {poruka}</div>}

            {nemaKolone && (
              <div className="nt w1">
                Nedostaje kolona <b>exported_at</b> — bez nje ne mogu pamtiti šta je već poslano,
                pa se oslanjam samo na status. Pokreni ovo u Supabase SQL editoru:
                <br /><code>ALTER TABLE orders ADD COLUMN IF NOT EXISTS exported_at timestamptz;</code>
              </div>
            )}

            <div className="kg">
              <div className="k">
                <div className="kl">Za slanje</div>
                <div className="kv num">{aktivni.length}</div>
                <div className="ks">
                  {sPoklonom ? `pošiljki · ${sPoklonom} s poklonom` : "pošiljki"}
                </div>
              </div>
              <div className="k g">
                <div className="kl">Otkupnina</div>
                <div className="kv num">{ukupnoOtkup.toFixed(2)}</div>
                <div className="ks">KM ukupno</div>
              </div>
              <div className={`k${blokirani.length ? " o" : ""}`}>
                <div className="kl">Za ispravku</div>
                <div className="kv num">{blokirani.length}</div>
                <div className="ks">{blokirani.length ? "pogledaj crvene" : "sve čisto"}</div>
              </div>
              <div className="k">
                <div className="kl">Artikala</div>
                <div className="kv num">{artikala}</div>
                <div className="ks">različitih u ovom exportu</div>
              </div>
            </div>

            <div className="c">
              <div className="ct">Datum potvrde</div>
              <div className="cs">Bira se po danu kada je narudžba potvrđena, ne kada je stigla</div>
              <div className="dt">
                {noviji.map(([k, n]) => {
                  const danas = k === dkey(new Date());
                  const jucer = k === dkey(new Date(Date.now() - 864e5));
                  const d = new Date(k + "T12:00:00");
                  const ime = danas ? "Danas" : jucer ? "Jučer"
                    : `${d.getDate()}.${d.getMonth() + 1}.`;
                  return (
                    <button key={k} className={`db${filterD === k ? " on" : ""}`}
                      onClick={() => setFilterD(k)}>
                      {ime} <b>{n}</b>
                    </button>
                  );
                })}
                <button className={`db${filterD === "sve" ? " on" : ""}`} onClick={() => setFilterD("sve")}>
                  Sve <b>{datumi.reduce((a, d) => a + d[1], 0)}</b>
                </button>
                {starijihBr > 0 && (
                  <button className={`db st${filterD === "starije" ? " on" : ""}`}
                    onClick={() => setFilterD("starije")}>
                    Starije <b>{starijihBr}</b>
                  </button>
                )}
              </div>

              {filterD === "starije" && orders.length > 0 && (
                <div className="old">
                  <div className="oldt">
                    Ovo su narudžbe starije od 14 dana. Vjerovatno su odavno poslane —
                    samo ih stranica ne zna jer kolona <b>exported_at</b> nije postojala kad su nastale.
                  </div>
                  {!potvrdiCiscenje ? (
                    <button className="oldb" onClick={() => setPotvrdiCiscenje(true)} disabled={radi}>
                      Skloni ovih {orders.length} s liste
                    </button>
                  ) : (
                    <div className="oldr">
                      <button className="oldy" onClick={sakrijStarije} disabled={radi}>
                        {radi ? "Radim…" : `Da, skloni ovih ${orders.length}`}
                      </button>
                      <button className="oldn" onClick={() => setPotvrdiCiscenje(false)} disabled={radi}>
                        Odustani
                      </button>
                      <span className="oldi">Status i zarada ostaju netaknuti — nestaju samo s ove liste.</span>
                    </div>
                  )}
                </div>
              )}

              {!nemaKolone && (
                <label className="chk">
                  <input type="checkbox" checked={sPoslanim}
                    onChange={(e) => setSPoslanim(e.target.checked)} />
                  Prikaži i one koje sam već poslao
                </label>
              )}
            </div>

            {spisak.length > 0 && (
              <div className="c sp-c">
                <div className="ch">
                  <div>
                    <div className="ct">📋 Spisak za naručivanje</div>
                    <div className="cs">{datumSpiska} · {aktivni.length} pošiljki</div>
                  </div>
                  <div className="sp-a">
                    <button className={`spb2${kopirano ? " ok" : ""}`} onClick={kopirajSpisak}>
                      {kopirano ? "✓ Kopirano" : "📋 Kopiraj"}
                    </button>
                    <button className="spb2" onClick={skiniSpisak}>↓ .txt</button>
                    <button className="spx" onClick={() => setOtvSpisak(!otvSpisak)}>
                      {otvSpisak ? "▲" : "▼"}
                    </button>
                  </div>
                </div>

                {otvSpisak && (
                  <div className="sl">
                    {spisak.map((a) => (
                      <div className="sli" key={a.sifra + a.naziv}>
                        <span className="slk">{a.n}×</span>
                        <span className="sls">{a.sifra}</span>
                        <span className="sln">{a.naziv || "—"}</span>
                      </div>
                    ))}
                    {sPoklonom > 0 && (
                      <div className="sli pk2">
                        <span className="slk">{sPoklonom}×</span>
                        <span className="sls">POKLON</span>
                        <span className="sln">poklon paketi</span>
                      </div>
                    )}
                    <div className="slz">
                      Ukupno <b>{aktivni.length}</b> artikala
                      {sPoklonom > 0 && <> · <b>{sPoklonom}</b> poklona</>}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="c">
              <div className="ch" onClick={() => setOtvSif(!otvSif)} style={{ cursor: "pointer" }}>
                <div>
                  <div className="ct">Šifre artikala</div>
                  <div className="cs">
                    {srcUIzboru.length
                      ? `${srcUIzboru.map((s) => sifraZa(s)).slice(0, 3).join(" · ")}${srcUIzboru.length > 3 ? " · …" : ""}`
                      : "nema artikala u ovom izboru"}
                  </div>
                </div>
                <div style={{ color: "#525c73", fontSize: "12px" }}>{otvSif ? "▲" : "▼"}</div>
              </div>
              {otvSif && (
                <>
                  <div className="cs" style={{ marginTop: "14px" }}>
                    Ovo ide u kolonu Opis pošiljke. Promijeni kako ti odgovara — pamti se u pregledniku.
                  </div>
                  <div className="sfg">
                    {srcUIzboru.map((src) => (
                      <div className="sfr" key={src}>
                        <span className="sfn" title={src}>{src}</span>
                        <input className="sfi" value={sifre[src] ?? SIFRE[src] ?? autoSifra(src)}
                          onChange={(e) => snimiSifre({ ...sifre, [src]: e.target.value })} />
                        <span className="sfp">1X {sifraZa(src)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="c">
              <div className="ch" onClick={() => setOtvPost(!otvPost)} style={{ cursor: "pointer" }}>
                <div>
                  <div className="ct">Postavke pošiljke</div>
                  <div className="cs">
                    {post.vrsta} · {post.masa} kg · otvaranje {post.otvaranje} ·
                    povratnica {post.povratnica} · osiguranje {post.osiguranje}
                  </div>
                </div>
                <div style={{ color: "#525c73", fontSize: "12px" }}>{otvPost ? "▲" : "▼"}</div>
              </div>
              {otvPost && (
                <>
                  <div className="pg">
                    <div className="f"><label className="fl">Masa (kg)</label>
                      <input className="fi" type="number" step="0.1" value={post.masa}
                        onChange={(e) => snimiPost({ ...post, masa: Number(e.target.value) })} /></div>
                    <div className="f"><label className="fl">Vrsta</label>
                      <select className="fi" value={post.vrsta}
                        onChange={(e) => snimiPost({ ...post, vrsta: e.target.value })}>
                        <option value="PAKET">PAKET</option>
                        <option value="DOKUMENT">DOKUMENT</option>
                        <option value="TENDER">TENDER</option>
                      </select></div>
                    <div className="f"><label className="fl">Broj paketa</label>
                      <input className="fi" type="number" value={post.paketa}
                        onChange={(e) => snimiPost({ ...post, paketa: Number(e.target.value) })} /></div>
                    <div className="f"><label className="fl">Riječ za poklon</label>
                      <input className="fi" value={post.poklonTekst}
                        onChange={(e) => snimiPost({ ...post, poklonTekst: e.target.value })} /></div>
                    {([["otvaranje","Otvaranje"],["povratnica","Povratnica"],["osiguranje","Osiguranje"],
                       ["vikend","Vikendom"],["zamjenska","Zamjenska"],["ambalaza","Povrat amb."]] as const)
                      .map(([k, ime]) => (
                      <div className="f" key={k}><label className="fl">{ime}</label>
                        <select className="fi" value={(post as any)[k]}
                          onChange={(e) => snimiPost({ ...post, [k]: e.target.value } as Post)}>
                          <option value="da">da</option><option value="ne">ne</option>
                        </select></div>
                    ))}
                  </div>
                  <div className="cs" style={{ marginTop: "15px" }}>
                    Masa po artiklu — ostavi prazno da koristi {post.masa} kg
                  </div>
                  <div className="pg">
                    {srcUIzboru.map((src) => (
                      <div className="f" key={src}><label className="fl">{sifraZa(src)}</label>
                        <input className="fi" type="number" step="0.1"
                          placeholder={String(post.masa)}
                          value={post.maseArtikla[src] ?? ""}
                          onChange={(e) => {
                            const m = { ...post.maseArtikla };
                            if (e.target.value === "") delete m[src];
                            else m[src] = Number(e.target.value);
                            snimiPost({ ...post, maseArtikla: m });
                          }} /></div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {redovi.length === 0 ? (
              <div className="empty">
                {filterD !== "sve"
                  ? "Na taj dan nema potvrđenih narudžbi za slanje."
                  : "Nema potvrđenih narudžbi za slanje."}<br />
                {filterD !== "sve"
                  ? "Probaj drugi datum ili klikni Sve."
                  : "Potvrdi narudžbe na stranici Narudžbe pa se vrati ovdje."}
              </div>
            ) : (
              <>
                {skraceni.length > 0 && (
                  <div className="nt w1">
                    Kod {skraceni.length} {skraceni.length === 1 ? "pošiljke" : "pošiljki"} poštanski
                    broj izgleda sumnjivo — ili je imao viška cifara, ili ne počinje sa 7 ili 8
                    kako idu bh. brojevi. Provjeri ih prije skidanja.
                  </div>
                )}

                <div className="og">
                  {redovi.map((r) => {
                    const p = problemi(r);
                    const kl = r.iskljucen ? "o off" : p.length ? "o bad"
                      : r.postaUpitna ? "o warn" : "o";
                    return (
                      <div className={kl} key={r.id}>
                        {!r.iskljucen && p.length > 0 && <span className="tag b">{p.join(" · ")}</span>}
                        {!r.iskljucen && !p.length && r.postaUpitna &&
                          <span className="tag w">provjeri poštanski broj</span>}
                        <div className="oh">
                          <div style={{ minWidth: 0 }}>
                            <div className="oi">
                              {r.naziv || "— bez imena —"}
                              {r.poklon && <span className="pk">🎁 poklon</span>}
                            </div>
                            <div className="om">{r.src}</div>
                          </div>
                          <div className="op">{r.iznos.toFixed(2)} KM</div>
                        </div>
                        <div className="og2">
                          <div className="f"><label className="fl">Ime primaoca</label>
                            <input className={`fi${!r.naziv ? " bad" : ""}`} value={r.naziv}
                              onChange={(e) => izmijeni(r.id, "naziv", e.target.value)} /></div>
                          <div className="f"><label className="fl">Telefon</label>
                            <input className={`fi${(r.telefon||"").replace(/\D/g,"").length < 8 ? " bad" : ""}`}
                              value={r.telefon}
                              onChange={(e) => izmijeni(r.id, "telefon", e.target.value)} /></div>
                        </div>
                        <div className="og3">
                          <div className="f"><label className="fl">Pošta</label>
                            <input className={`fi${r.posta.length !== 5 ? " bad" : ""}`} value={r.posta}
                              inputMode="numeric"
                              onChange={(e) => izmijeni(r.id, "posta", e.target.value.replace(/\D/g, "").slice(0, 5))} /></div>
                          <div className="f"><label className="fl">Adresa (kako je kupac upisao)</label>
                            <input className={`fi${!r.ulica ? " bad" : ""}`} value={r.ulica}
                              onChange={(e) => izmijeni(r.id, "ulica", e.target.value)} /></div>
                        </div>
                        <div className="og4">
                          <div className="f"><label className="fl">Opis pošiljke</label>
                            <input className={`fi${!r.opis.trim() ? " bad" : ""}`} value={r.opis}
                              onChange={(e) => izmijeni(r.id, "opis", e.target.value)} /></div>
                          <div className="f"><label className="fl">Masa</label>
                            <input className="fi" type="number" step="0.1" value={r.masa}
                              onChange={(e) => izmijeni(r.id, "masa", Number(e.target.value))} /></div>
                        </div>
                        <button className="sk" onClick={() => izmijeni(r.id, "iskljucen", !r.iskljucen)}>
                          {r.iskljucen ? "↩ vrati u export" : "✕ izbaci iz ovog exporta"}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="act"><div className="acti">
                  {!izvezen ? (
                    <>
                      <div className="sp">
                        <span className="spl">Podijeli na:</span>
                        <div className="spb">
                          {[1,2,3,4,5].map((n) => (
                            <button key={n} className={`spg${brFajlova === n ? " on" : ""}`}
                              disabled={n > aktivni.length}
                              onClick={() => setBrFajlova(n)}>{n}</button>
                          ))}
                        </div>
                        <span className="spi">
                          {brFajlova === 1 ? "jedan fajl sa svim pošiljkama"
                            : `${podijeli(aktivni, Math.min(brFajlova, aktivni.length))
                                .map((g) => g.length).join(" + ")} pošiljki`}
                        </span>
                      </div>
                      <button className="bx" onClick={izvezi}
                        disabled={radi || !aktivni.length || blokirani.length > 0}>
                        {radi ? "Pravim fajlove…"
                          : blokirani.length > 0 ? `Ispravi ${blokirani.length} crvenih`
                          : brFajlova > 1 && aktivni.length > 1
                            ? `Pripremi ${Math.min(brFajlova, aktivni.length)} fajla — ${aktivni.length} pošiljki`
                            : `↓ Skini .xlsx — ${aktivni.length} pošiljki`}
                      </button>
                      <div className="cs" style={{ flex: "1 1 180px" }}>
                        Otkupnina ukupno <b style={{ color: "#34d399" }}>{ukupnoOtkup.toFixed(2)} KM</b>
                      </div>
                    </>
                  ) : (
                    <>
                      {fajlovi.length > 1 && (
                        <div className="fw">
                          <div className="fwh">
                            <span className="fwt">
                              Fajlovi spremni — klikni svaki da ga skineš
                            </span>
                            <span className={`fwc${skinuti.length === fajlovi.length ? " ok" : ""}`}>
                              skinuto {skinuti.length} od {fajlovi.length}
                            </span>
                          </div>
                          <div className="fwl">
                            {fajlovi.map((f) => {
                              const gotov = skinuti.includes(f.ime);
                              return (
                                <button key={f.ime} className={`fb${gotov ? " ok" : ""}`}
                                  onClick={() => skini(f)}>
                                  <span className="fbi">{gotov ? "✓" : "↓"}</span>
                                  <span className="fbn">{f.ime}</span>
                                  <span className="fbc">{f.n} pošiljki</span>
                                </button>
                              );
                            })}
                          </div>
                          <button className="fz" onClick={skiniSve} disabled={radi}>
                            {radi ? "Pakujem…" : "⤓ ili sve odjednom u jednom .zip"}
                          </button>
                        </div>
                      )}
                      <button className="bm" onClick={oznaciPoslano}
                        disabled={radi || skinuti.length === 0}>
                        {radi ? "Snimam…" : `✓ Označi ${aktivni.length} kao poslano`}
                      </button>
                      <button className="bb" onClick={izvezi} disabled={radi}>↺ Napravi ponovo</button>
                      <div className="cs" style={{ flex: "1 1 180px" }}>
                        {fajlovi.length > 1 && skinuti.length < fajlovi.length
                          ? `Fali ti još ${fajlovi.length - skinuti.length} fajl${fajlovi.length - skinuti.length === 1 ? "" : "a"}.`
                          : "Označi tek kad import u poštu prođe kako treba."}
                      </div>
                    </>
                  )}
                </div></div>
              </>
            )}
          </>
        )}
      </div></div>
    </>
  );
}