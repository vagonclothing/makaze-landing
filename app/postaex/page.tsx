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
};

type Red = {
  id: string;
  naziv: string; ulica: string; posta: string; mjesto: string;
  telefon: string; masa: number; opis: string; iznos: number;
  sigurno: boolean; iskljucen: boolean;
};

type Post = {
  masa: number; vrsta: string; paketa: number;
  povratnica: string; osiguranje: string; otvaranje: string;
  vikend: string; zamjenska: string; ambalaza: string;
  maseArtikla: Record<string, number>;
};

const ZADANO: Post = {
  masa: 2, vrsta: "PAKET", paketa: 1,
  povratnica: "ne", osiguranje: "ne", otvaranje: "da",
  vikend: "ne", zamjenska: "ne", ambalaza: "ne",
  maseArtikla: {},
};

const ZAGLAVLJE = [
  "Naziv primaoca*","Ulica/Adresa*","Poštanski broj*","Mjesto/Grad*","Kontakt osoba*",
  "Telefon*","Broj računa/eksterna šifra","Vrsta pošiljke*","Masa pošiljke*","Broj paketa*",
  "Vrijednost*","Opis pošiljke*","Hitna pošiljka do (h)","Otkupnina iznos","Povratnica (da/ne)",
  "Osiguranje (da/ne)","Dozvoljeno otvaranje (da/ne)","Dostava vikendom (da/ne)",
  "Zamjenska pošiljka (da/ne)","Povrat ambalaže (da/ne)",
];

/* Rezervna lista — koristi se samo dok nema dovoljno narudžbi
   da se grad izvede iz same baze. Ispravi slobodno ako nešto ne valja. */
const SJEME: Record<string, string> = {
  "71000":"Sarajevo","75000":"Tuzla","78000":"Banja Luka","72000":"Zenica",
  "88000":"Mostar","77000":"Bihać","74000":"Doboj","76100":"Brčko",
  "76300":"Bijeljina","73000":"Goražde","75300":"Lukavac","75350":"Srebrenik",
  "75400":"Gračanica","75270":"Živinice","75320":"Gradačac","72250":"Travnik",
  "71300":"Visoko","88400":"Konjic",
};

async function fetchAll<T>(tabela: string, filtriraj?: (q: any) => any): Promise<T[]> {
  const n = 1000; let od = 0; const sve: T[] = [];
  for (;;) {
    let q = supabase.from(tabela).select("*");
    if (filtriraj) q = filtriraj(q);
    const { data, error } = await q.order("created_at", { ascending: false }).range(od, od + n - 1);
    if (error) throw error;
    if (!data || !data.length) break;
    sve.push(...(data as T[]));
    if (data.length < n) break;
    od += n;
  }
  return sve;
}

const kap = (s: string) => s.split(/\s+/).map((w) => w ? w[0].toUpperCase() + w.slice(1) : w).join(" ");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* Izvodi mapu poštanski broj → grad iz stvarnih narudžbi.
   Logika: ljudi iz istog mjesta imaju različite ulice ali isti naziv mjesta,
   pa riječ koja se ponavlja kroz više adresa s istom poštom jeste grad. */
type Grad = { grad: string; n: number };

function izvediGradove(orders: Order[]): Record<string, Grad> {
  const grupe: Record<string, string[][]> = {};
  orders.forEach((o) => {
    const pb = (o.postal_code || "").trim();
    if (!pb) return;
    const rijeci = (o.address_place || "").toLowerCase()
      .replace(/[.,;:/\\-]/g, " ").split(/\s+/)
      .filter((w) => w.length > 2 && !/\d/.test(w) &&
        !["bez","broja","ulica","naselje","bb","put","sokak"].includes(w));
    if (rijeci.length) (grupe[pb] = grupe[pb] || []).push(rijeci);
  });

  const mapa: Record<string, Grad> = {};
  Object.entries(grupe).forEach(([pb, lista]) => {
    if (lista.length < 2) return;
    const br: Record<string, number> = {};
    lista.forEach((r) => {
      const jed = new Set<string>(r);
      for (let i = 0; i < r.length - 1; i++) jed.add(r[i] + " " + r[i + 1]);
      jed.forEach((w) => { br[w] = (br[w] || 0) + 1; });
    });
    const kand = Object.entries(br)
      .filter(([, c]) => c / lista.length >= 0.6)
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
    if (kand.length) mapa[pb] = { grad: kap(kand[0][0]), n: lista.length };
  });
  return mapa;
}

/* Skida naziv grada iz adrese. Ne koristi \\b jer u JS-u ne radi
   s našim slovima (Šamac, Živinice, Čapljina, Žepče…). */
function skiniGrad(tekst: string, grad: string): string | null {
  if (!grad) return null;
  const t = tekst.toLowerCase(), g = grad.toLowerCase();
  const i = t.indexOf(g);
  if (i < 0) return null;
  const slovo = (c?: string) => !!c && /\p{L}/u.test(c);
  if (slovo(t[i - 1]) || slovo(t[i + g.length])) return null;
  return (tekst.slice(0, i) + " " + tekst.slice(i + g.length))
    .replace(/\s+/g, " ").replace(/^[\s,.\-]+|[\s,.\-]+$/g, "").trim();
}

function razdvoji(o: Order, mapa: Record<string, Grad>) {
  const sirovo = (o.address_place || "").trim();
  const pb = (o.postal_code || "").trim();
  const izvedeno = mapa[pb];
  const izPoste = izvedeno?.grad || SJEME[pb] || "";
  let ulica = sirovo, mjesto = "", sigurno = false;

  const bez = skiniGrad(sirovo, izPoste);
  if (bez !== null) { ulica = bez; mjesto = izPoste; sigurno = true; }
  if (!mjesto && sirovo.includes(",")) {
    const d = sirovo.split(",").map((s) => s.trim()).filter(Boolean);
    if (d.length >= 2) {
      const i = d.findIndex((s) => /\d/.test(s));
      if (i === 0) { ulica = d[0]; mjesto = d.slice(1).join(" "); sigurno = true; }
      else if (i > 0) { mjesto = d.slice(0, i).join(" "); ulica = d.slice(i).join(" "); sigurno = true; }
    }
  }
  if (!mjesto && izPoste) {
    mjesto = izPoste; ulica = sirovo;
    // grad izveden iz vlastite baze s 3+ narudžbe je pouzdan
    sigurno = !!izvedeno && izvedeno.n >= 3;
  }
  if (!ulica.trim()) ulica = sirovo;
  return { ulica: ulica.trim(), mjesto: mjesto.trim(), sigurno };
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

export default function Posta() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [svi, setSvi] = useState<Order[]>([]);
  const [redovi, setRedovi] = useState<Red[]>([]);
  const [post, setPost] = useState<Post>(ZADANO);
  const [loading, setLoading] = useState(true);
  const [greska, setGreska] = useState<string | null>(null);
  const [poruka, setPoruka] = useState<string | null>(null);
  const [radi, setRadi] = useState(false);
  const [otvPost, setOtvPost] = useState(false);
  const [izvezen, setIzvezen] = useState(false);
  const [nemaKolone, setNemaKolone] = useState(false);

  useEffect(() => {
    try {
      const s = localStorage.getItem("posta_postavke");
      if (s) setPost({ ...ZADANO, ...JSON.parse(s) });
    } catch {}
  }, []);
  const snimiPost = (p: Post) => {
    setPost(p);
    try { localStorage.setItem("posta_postavke", JSON.stringify(p)); } catch {}
  };

  const ucitaj = useCallback(async () => {
    setLoading(true); setGreska(null); setIzvezen(false); setPoruka(null);
    try {
      const sve = await fetchAll<Order>("orders");
      setSvi(sve);
      let ima = true;
      if (sve.length && !("exported_at" in sve[0])) ima = false;
      setNemaKolone(!ima);
      const zaSlanje = sve.filter((o) => o.status === "potvrdjena" && (!ima || !o.exported_at));
      setOrders(zaSlanje);
    } catch (e: any) {
      setGreska(e?.message || "Greška pri učitavanju.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { ucitaj(); }, [ucitaj]);

  const mapaGradova = useMemo(() => izvediGradove(svi), [svi]);

  useEffect(() => {
    setRedovi(orders.map((o) => {
      const { ulica, mjesto, sigurno } = razdvoji(o, mapaGradova);
      return {
        id: o.id,
        naziv: (o.full_name || "").trim(),
        ulica, posta: (o.postal_code || "").trim(), mjesto,
        telefon: formatTel(o.phone),
        masa: post.maseArtikla[o.source] ?? post.masa,
        opis: (o.product_name || o.source || "Roba").trim(),
        iznos: Number((o.total || 0).toFixed(2)),
        sigurno, iskljucen: false,
      };
    }));
  }, [orders, mapaGradova, post.masa, post.maseArtikla]);

  const izmijeni = (id: string, polje: keyof Red, v: any) =>
    setRedovi((p) => p.map((r) => r.id === id ? { ...r, [polje]: v } : r));

  const problemi = useCallback((r: Red) => {
    const p: string[] = [];
    if (!r.naziv) p.push("nema imena");
    if (!r.ulica) p.push("nema ulice");
    if (!r.mjesto) p.push("nema mjesta");
    if (!/^\d{5}$/.test(r.posta)) p.push("poštanski broj");
    if ((r.telefon || "").replace(/\D/g, "").length < 8) p.push("telefon");
    if (!r.iznos || r.iznos <= 0) p.push("iznos");
    if (!r.masa || r.masa <= 0) p.push("masa");
    return p;
  }, []);

  const aktivni = redovi.filter((r) => !r.iskljucen);
  const slabi = aktivni.filter((r) => problemi(r).length > 0 || !r.sigurno);
  const blokirani = aktivni.filter((r) => problemi(r).length > 0);
  const ukupnoOtkup = aktivni.reduce((s, r) => s + r.iznos, 0);

  async function izvezi() {
    if (!aktivni.length) return;
    setRadi(true); setPoruka(null);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Sheet1");
      ws.addRow(ZAGLAVLJE);
      ws.getRow(1).font = { bold: true };
      aktivni.forEach((r) => {
        ws.addRow([
          r.naziv, r.ulica, Number(r.posta) || r.posta, r.mjesto, r.naziv,
          r.telefon, r.id, post.vrsta, Number(r.masa), post.paketa,
          Number(r.iznos), r.opis, null, Number(r.iznos), post.povratnica,
          post.osiguranje, post.otvaranje, post.vikend, post.zamjenska, post.ambalaza,
        ]);
      });
      [26,30,13,18,20,16,24,14,13,12,12,30,16,15,15,15,22,18,20,18]
        .forEach((w, i) => { ws.getColumn(i + 1).width = w; });

      const buf = await wb.xlsx.writeBuffer();
      const b = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      const d = new Date();
      a.download = `posta-${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}.xlsx`;
      a.click(); URL.revokeObjectURL(a.href);
      setIzvezen(true);
      setPoruka(`Fajl skinut — ${aktivni.length} pošiljki, otkupnina ${ukupnoOtkup.toFixed(2)} KM.`);
    } catch (e: any) {
      setGreska(e?.message?.includes("exceljs")
        ? "Nedostaje paket exceljs. Pokreni: npm install exceljs"
        : (e?.message || "Greška pri izradi fajla."));
    }
    setRadi(false);
  }

  async function oznaciPoslano() {
    if (!aktivni.length) return;
    setRadi(true); setPoruka(null);
    try {
      const ids = aktivni.map((r) => r.id);
      const podaci: any = { status: "otkucano" };
      if (!nemaKolone) podaci.exported_at = new Date().toISOString();
      const { error } = await supabase.from("orders").update(podaci).in("id", ids);
      if (error) throw error;
      setPoruka(`${ids.length} narudžbi prebačeno u "otkucano".`);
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
        .op{font-size:16px;font-weight:800;color:#34d399;white-space:nowrap}
        .og2{display:grid;grid-template-columns:1fr 1fr;gap:9px}
        .og3{display:grid;grid-template-columns:90px 1fr;gap:9px;margin-top:9px}
        .og4{display:grid;grid-template-columns:1fr 90px;gap:9px;margin-top:9px}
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
                <div className="ks">pošiljki</div>
              </div>
              <div className="k g">
                <div className="kl">Otkupnina</div>
                <div className="kv num">{ukupnoOtkup.toFixed(2)}</div>
                <div className="ks">KM ukupno</div>
              </div>
              <div className={`k${slabi.length ? " o" : ""}`}>
                <div className="kl">Za provjeru</div>
                <div className="kv num">{slabi.length}</div>
                <div className="ks">{slabi.length ? "pogledaj narančaste" : "sve čisto"}</div>
              </div>
              <div className="k">
                <div className="kl">Gradova poznato</div>
                <div className="kv num">{Object.keys(mapaGradova).length}</div>
                <div className="ks">iz tvojih narudžbi</div>
              </div>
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
                    {Array.from(new Set(orders.map((o) => o.source))).map((src) => (
                      <div className="f" key={src}><label className="fl">{src}</label>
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

            {aktivni.length === 0 && redovi.length === 0 ? (
              <div className="empty">
                Nema potvrđenih narudžbi za slanje.<br />
                Potvrdi narudžbe na stranici Narudžbe pa se vrati ovdje.
              </div>
            ) : (
              <>
                {slabi.length > 0 && (
                  <div className="nt w1">
                    {slabi.length} {slabi.length === 1 ? "pošiljka traži" : "pošiljki traže"} tvoju provjeru —
                    adresu nisam mogao pouzdano razdvojiti na ulicu i mjesto. Ispravi ih dolje prije skidanja.
                  </div>
                )}

                <div className="og">
                  {redovi.map((r) => {
                    const p = problemi(r);
                    const kl = r.iskljucen ? "o off" : p.length ? "o bad" : !r.sigurno ? "o warn" : "o";
                    return (
                      <div className={kl} key={r.id}>
                        {!r.iskljucen && p.length > 0 && <span className="tag b">{p.join(" · ")}</span>}
                        {!r.iskljucen && !p.length && !r.sigurno && <span className="tag w">provjeri mjesto</span>}
                        <div className="oh">
                          <div style={{ minWidth: 0 }}>
                            <div className="oi">{r.naziv || "— bez imena —"}</div>
                            <div className="om">{r.opis}</div>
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
                            <input className={`fi${!/^\d{5}$/.test(r.posta) ? " bad" : ""}`} value={r.posta}
                              onChange={(e) => izmijeni(r.id, "posta", e.target.value)} /></div>
                          <div className="f"><label className="fl">Mjesto / Grad</label>
                            <input className={`fi${!r.mjesto ? " bad" : ""}`} value={r.mjesto}
                              onChange={(e) => izmijeni(r.id, "mjesto", e.target.value)} /></div>
                        </div>
                        <div className="og4">
                          <div className="f"><label className="fl">Ulica i broj</label>
                            <input className={`fi${!r.ulica ? " bad" : ""}`} value={r.ulica}
                              onChange={(e) => izmijeni(r.id, "ulica", e.target.value)} /></div>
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
                      <button className="bx" onClick={izvezi}
                        disabled={radi || !aktivni.length || blokirani.length > 0}>
                        {radi ? "Pravim fajl…"
                          : blokirani.length > 0 ? `Ispravi ${blokirani.length} crvenih`
                          : `↓ Skini .xlsx — ${aktivni.length} pošiljki`}
                      </button>
                      <div className="cs" style={{ flex: "1 1 180px" }}>
                        Otkupnina ukupno <b style={{ color: "#34d399" }}>{ukupnoOtkup.toFixed(2)} KM</b>
                      </div>
                    </>
                  ) : (
                    <>
                      <button className="bm" onClick={oznaciPoslano} disabled={radi}>
                        {radi ? "Snimam…" : `✓ Označi ${aktivni.length} kao poslano`}
                      </button>
                      <button className="bb" onClick={izvezi} disabled={radi}>↓ Skini ponovo</button>
                      <div className="cs" style={{ flex: "1 1 180px" }}>
                        Klikni tek kad import u poštu prođe kako treba.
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