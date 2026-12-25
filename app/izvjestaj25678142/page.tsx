"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

type Order = {
  id: string;
  created_at: string;
  confirmed_at?: string | null;
  full_name: string;
  phone: string;
  address_place: string;
  postal_code: string;
  product_name: string;
  source: string;
  total: number;
  product_price?: number;
  shipping?: number;
  gift_pack?: boolean;
  status: string;
};

type Margin = { source: string; naziv: string; zarada: number };
type Pogled = "pregled" | "dnevno" | "artikli" | "kupci";

const MJ = ["Januar","Februar","Mart","April","Maj","Juni","Juli","August","Septembar","Oktobar","Novembar","Decembar"];
const MJK = ["Jan","Feb","Mar","Apr","Maj","Jun","Jul","Aug","Sep","Okt","Nov","Dec"];
const DAN = ["Ned","Pon","Uto","Sri","Čet","Pet","Sub"];
const DANP = ["Pon","Uto","Sri","Čet","Pet","Sub","Ned"];

async function fetchAll<T>(tabela: string): Promise<T[]> {
  const n = 1000;
  let od = 0;
  const sve: T[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(tabela).select("*")
      .order("created_at", { ascending: false })
      .range(od, od + n - 1);
    if (error) throw error;
    if (!data || !data.length) break;
    sve.push(...(data as T[]));
    if (data.length < n) break;
    od += n;
  }
  return sve;
}

const normTel = (t: string) => {
  let s = (t || "").replace(/\D/g, "");
  if (s.startsWith("00387")) s = "0" + s.slice(5);
  else if (s.startsWith("387")) s = "0" + s.slice(3);
  return s || (t || "").trim();
};

const km = (n: number) =>
  n.toLocaleString("bs-BA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const km0 = (n: number) =>
  n.toLocaleString("bs-BA", { maximumFractionDigits: 0 });
const dkey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function Analitika() {
  const [orders, setOrders]   = useState<Order[]>([]);
  const [margins, setMargins] = useState<Margin[]>([]);
  const [loading, setLoading] = useState(true);
  const [greska, setGreska]   = useState<string | null>(null);
  const [pogled, setPogled]   = useState<Pogled>("pregled");
  const [raspon, setRaspon]   = useState<7 | 30 | 90>(30);
  const [otvMjesec, setOtvMjesec] = useState<string | null>(null);
  const [pretraga, setPretraga]   = useState("");
  const [sortK, setSortK]     = useState<"potroseno" | "narudzbi" | "zadnja">("potroseno");
  const [osvjezeno, setOsvjezeno] = useState<Date | null>(null);

  const ucitaj = useCallback(async () => {
    setLoading(true); setGreska(null);
    try {
      setOrders(await fetchAll<Order>("orders"));
      try { setMargins(await fetchAll<Margin>("margins")); } catch { setMargins([]); }
      setOsvjezeno(new Date());
    } catch (e: any) {
      setGreska(e?.message || "Greška pri učitavanju.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { ucitaj(); }, [ucitaj]);
  useEffect(() => {
    const t = setInterval(ucitaj, 120000);
    return () => clearInterval(t);
  }, [ucitaj]);

  const zaradaZa = useCallback(
    (src: string) => margins.find((m) => m.source === src)?.zarada ?? 0, [margins]);

  const prodane = useMemo(
    () => orders.filter((o) => o.status === "potvrdjena" || o.status === "otkucano"), [orders]);

  const dat   = (o: Order) => new Date(o.confirmed_at || o.created_at);
  const promet = (o: Order) => (o.total || 0) - 10;

  /* ── DNEVNA MAPA ── */
  const poDanima = useMemo(() => {
    const m: Record<string, { d: Date; n: number; p: number; z: number; art: Record<string, number> }> = {};
    prodane.forEach((o) => {
      const d = dat(o); const k = dkey(d);
      if (!m[k]) m[k] = { d: new Date(d.getFullYear(), d.getMonth(), d.getDate()), n: 0, p: 0, z: 0, art: {} };
      m[k].n += 1; m[k].p += promet(o); m[k].z += zaradaZa(o.source);
      const a = o.product_name || o.source || "—";
      m[k].art[a] = (m[k].art[a] || 0) + 1;
    });
    return m;
  }, [prodane, zaradaZa]);

  const danasK = dkey(new Date());
  const jucerK = dkey(new Date(Date.now() - 864e5));
  const danas  = poDanima[danasK] || { n: 0, p: 0, z: 0, art: {} };
  const jucer  = poDanima[jucerK] || { n: 0, p: 0, z: 0, art: {} };

  /* ── SERIJA ZADNJIH N DANA ── */
  const serija = useMemo(() => {
    const out: { k: string; d: Date; n: number; p: number; z: number }[] = [];
    for (let i = raspon - 1; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      const k = dkey(d); const v = poDanima[k];
      out.push({ k, d, n: v?.n || 0, p: v?.p || 0, z: v?.z || 0 });
    }
    return out;
  }, [poDanima, raspon]);

  const maxSerija = Math.max(1, ...serija.map((s) => s.p));
  const sumSerija = serija.reduce((a, s) => ({ n: a.n + s.n, p: a.p + s.p, z: a.z + s.z }), { n: 0, p: 0, z: 0 });

  /* ── PO SATU (zadnjih 30 dana, po created_at = kad je narudžba stigla) ── */
  const poSatu = useMemo(() => {
    const sati = Array(24).fill(0);
    const granica = Date.now() - 30 * 864e5;
    prodane.forEach((o) => {
      const c = new Date(o.created_at);
      if (c.getTime() >= granica) sati[c.getHours()] += 1;
    });
    return sati;
  }, [prodane]);
  const maxSat = Math.max(1, ...poSatu);
  const najjaciSat = poSatu.indexOf(maxSat);

  /* ── PO DANU U SEDMICI (prosjek) ── */
  const poDanuSedmice = useMemo(() => {
    const zbir = Array(7).fill(0), broj = Array(7).fill(0);
    Object.values(poDanima).forEach((v) => {
      const i = (v.d.getDay() + 6) % 7; // Pon = 0
      zbir[i] += v.p; broj[i] += 1;
    });
    return zbir.map((s, i) => (broj[i] ? s / broj[i] : 0));
  }, [poDanima]);
  const maxDS = Math.max(1, ...poDanuSedmice);

  /* ── UKUPNO ── */
  const uk = useMemo(() => {
    const p = prodane.reduce((s, o) => s + promet(o), 0);
    const z = prodane.reduce((s, o) => s + zaradaZa(o.source), 0);
    return {
      p, z, n: prodane.length,
      kupaca: new Set(prodane.map((o) => normTel(o.phone))).size,
      odgodjene: orders.filter((o) => o.status === "odgodjena").length,
      sve: orders.length,
      prosjek: prodane.length ? p / prodane.length : 0,
    };
  }, [prodane, orders, zaradaZa]);

  /* ── MJESECI ── */
  const mjeseci = useMemo(() => {
    const m: Record<string, {
      k: string; g: number; mj: number; n: number; p: number; z: number;
      dani: Record<string, { dan: number; n: number; p: number; z: number }>;
      art: Record<string, { kom: number; p: number; z: number }>;
    }> = {};
    prodane.forEach((o) => {
      const d = dat(o);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (!m[k]) m[k] = { k, g: d.getFullYear(), mj: d.getMonth(), n: 0, p: 0, z: 0, dani: {}, art: {} };
      const x = m[k], p = promet(o), z = zaradaZa(o.source);
      x.n++; x.p += p; x.z += z;
      const dk = String(d.getDate());
      if (!x.dani[dk]) x.dani[dk] = { dan: d.getDate(), n: 0, p: 0, z: 0 };
      x.dani[dk].n++; x.dani[dk].p += p; x.dani[dk].z += z;
      const a = o.product_name || o.source || "—";
      if (!x.art[a]) x.art[a] = { kom: 0, p: 0, z: 0 };
      x.art[a].kom++; x.art[a].p += p; x.art[a].z += z;
    });
    return Object.values(m).sort((a, b) => b.k.localeCompare(a.k));
  }, [prodane, zaradaZa]);
  const maxMj = Math.max(1, ...mjeseci.map((m) => m.p));

  /* ── ARTIKLI ── */
  const artikli = useMemo(() => {
    const m: Record<string, { naziv: string; src: string; kom: number; p: number; z: number; prvi: Date; zadnji: Date }> = {};
    prodane.forEach((o) => {
      const naziv = o.product_name || o.source || "—";
      const d = dat(o);
      if (!m[naziv]) m[naziv] = { naziv, src: o.source, kom: 0, p: 0, z: 0, prvi: d, zadnji: d };
      const a = m[naziv];
      a.kom++; a.p += promet(o); a.z += zaradaZa(o.source);
      if (d < a.prvi) a.prvi = d;
      if (d > a.zadnji) a.zadnji = d;
    });
    return Object.values(m).sort((a, b) => b.z - a.z);
  }, [prodane, zaradaZa]);
  const maxArt = Math.max(1, ...artikli.map((a) => a.z));

  /* ── KUPCI ── */
  const kupci = useMemo(() => {
    const m: Record<string, {
      tel: string; ime: string; mjesto: string; n: number; p: number;
      zadnja: Date; prva: Date; art: string[];
    }> = {};
    prodane.forEach((o) => {
      const t = normTel(o.phone); if (!t) return;
      const d = dat(o);
      if (!m[t]) m[t] = { tel: t, ime: o.full_name || "—", mjesto: o.address_place || "—", n: 0, p: 0, zadnja: d, prva: d, art: [] };
      const k = m[t];
      k.n++; k.p += o.total || 0;
      if (d > k.zadnja) { k.zadnja = d; k.ime = o.full_name || k.ime; k.mjesto = o.address_place || k.mjesto; }
      if (d < k.prva) k.prva = d;
      const a = o.product_name || o.source;
      if (a && !k.art.includes(a)) k.art.push(a);
    });
    return Object.values(m);
  }, [prodane]);

  const kupciF = useMemo(() => {
    const q = pretraga.trim().toLowerCase();
    let l = kupci;
    if (q) l = l.filter((k) =>
      k.ime.toLowerCase().includes(q) ||
      k.tel.includes(q.replace(/\D/g, "")) ||
      k.mjesto.toLowerCase().includes(q));
    const s = [...l];
    if (sortK === "potroseno") s.sort((a, b) => b.p - a.p);
    if (sortK === "narudzbi")  s.sort((a, b) => b.n - a.n || b.p - a.p);
    if (sortK === "zadnja")    s.sort((a, b) => b.zadnja.getTime() - a.zadnja.getTime());
    return s;
  }, [kupci, pretraga, sortK]);

  const ponovljeni = useMemo(() => kupci.filter((k) => k.n > 1), [kupci]);

  function csvKupci() {
    const zag = ["Ime","Telefon","Adresa i mjesto","Narudzbi","Potroseno KM","Prva","Zadnja"];
    const red = kupciF.map((k) => [k.ime, k.tel, k.mjesto, String(k.n), km(k.p),
      k.prva.toLocaleDateString("bs-BA"), k.zadnja.toLocaleDateString("bs-BA")]);
    const csv = [zag, ...red].map((r) => r.map((c) => `"${String(c).replace(/"/g,'""')}"`).join(";")).join("\r\n");
    const b = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `kupci-${dkey(new Date())}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  }

  const delta = (sad: number, prije: number) => {
    if (!prije) return sad > 0 ? 100 : 0;
    return ((sad - prije) / prije) * 100;
  };

  const NAV: { k: Pogled; ikona: string; ime: string }[] = [
    { k: "pregled", ikona: "◈", ime: "Pregled" },
    { k: "dnevno",  ikona: "◷", ime: "Dnevno" },
    { k: "artikli", ikona: "▣", ime: "Artikli" },
    { k: "kupci",   ikona: "◉", ime: "Kupci" },
  ];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700;800;900&family=Inter:wght@400;500;600;700;800&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        :root{
          --bg:#07080c; --s1:#0e1016; --s2:#141822; --bd:#1d212c; --bd2:#272c3a;
          --tx:#e9ecf3; --mu:#79839a; --mu2:#525c73;
          --gr:#34d399; --gr2:#10b981; --vi:#a78bfa; --bl:#60a5fa; --am:#fbbf24; --rd:#f87171;
        }
        body{background:var(--bg)}
        .app{font-family:'Inter',system-ui,sans-serif;background:var(--bg);color:var(--tx);min-height:100vh;
          font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
        .num{font-family:'Outfit',sans-serif;letter-spacing:-.025em;font-variant-numeric:tabular-nums}

        /* ── SHELL ── */
        .shell{display:grid;grid-template-columns:1fr;min-height:100vh}
        @media(min-width:1000px){.shell{grid-template-columns:238px 1fr}}

        /* ── SIDEBAR ── */
        .side{background:var(--s1);border-bottom:1px solid var(--bd);position:sticky;top:0;z-index:30}
        @media(min-width:1000px){
          .side{border-bottom:none;border-right:1px solid var(--bd);height:100vh;
            display:flex;flex-direction:column;padding:22px 14px}
        }
        .brand{display:flex;align-items:center;gap:10px;padding:13px 16px}
        @media(min-width:1000px){.brand{padding:0 8px 22px}}
        .bmark{width:34px;height:34px;border-radius:10px;flex-shrink:0;
          background:linear-gradient(140deg,var(--gr),var(--bl));
          display:flex;align-items:center;justify-content:center;font-size:17px;color:#07080c}
        .bt{font-size:15px;font-weight:800;color:#fff;letter-spacing:-.02em}
        .bs{font-size:10.5px;color:var(--mu2);font-weight:600;margin-top:1px}
        .nav{display:flex;gap:6px;padding:0 12px 11px;overflow-x:auto;scrollbar-width:none}
        .nav::-webkit-scrollbar{display:none}
        @media(min-width:1000px){.nav{flex-direction:column;padding:0;overflow:visible;flex:1}}
        .nb{flex-shrink:0;display:flex;align-items:center;gap:9px;background:transparent;border:1px solid transparent;
          color:var(--mu);font-family:inherit;font-size:13.5px;font-weight:600;padding:10px 14px;
          border-radius:10px;cursor:pointer;transition:all .15s;white-space:nowrap}
        .nb:hover{background:var(--s2);color:var(--tx)}
        .nb.on{background:var(--s2);border-color:var(--bd2);color:#fff;font-weight:700}
        .nb-i{font-size:13px;opacity:.85}
        .side-f{display:none}
        @media(min-width:1000px){
          .side-f{display:block;padding:14px 8px 0;border-top:1px solid var(--bd);margin-top:14px}
        }
        .sfl{font-size:10px;color:var(--mu2);font-weight:700;text-transform:uppercase;letter-spacing:.09em}
        .sfv{font-size:12px;color:var(--mu);font-weight:600;margin-top:4px}
        .sfa{display:block;color:var(--bl);font-size:12px;font-weight:600;text-decoration:none;margin-top:9px}
        .sfa:hover{color:#93c5fd}

        /* ── MAIN ── */
        .main{min-width:0}
        .mi{max-width:1280px;margin:0 auto;padding:18px 16px 44px}
        @media(min-width:1000px){.mi{padding:30px 30px 60px}}

        .ph{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:20px;flex-wrap:wrap}
        .pt{font-size:25px;font-weight:800;color:#fff;letter-spacing:-.03em}
        @media(min-width:1000px){.pt{font-size:30px}}
        .ps{font-size:13px;color:var(--mu);font-weight:500;margin-top:4px}
        .rb{background:var(--s2);border:1px solid var(--bd2);color:var(--mu);font-family:inherit;
          font-size:12.5px;font-weight:600;padding:9px 13px;border-radius:9px;cursor:pointer}
        .rb:hover{color:#fff;border-color:#3a4254}

        /* ── KPI ── */
        .kg{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}
        @media(min-width:760px){.kg{grid-template-columns:repeat(4,1fr);gap:12px}}
        .kg2{grid-template-columns:repeat(2,1fr)!important}
        @media(min-width:760px){.kg2{grid-template-columns:repeat(2,1fr)!important}}
        .k{background:var(--s1);border:1px solid var(--bd);border-radius:15px;padding:15px}
        @media(min-width:1000px){.k{padding:18px}}
        .k.ac{background:linear-gradient(160deg,#0d1f1a,#0b1715);border-color:#1b4a3c}
        .kl{font-size:10.5px;font-weight:700;color:var(--mu2);text-transform:uppercase;letter-spacing:.09em}
        .k.ac .kl{color:var(--gr)}
        .kv{font-size:26px;font-weight:800;color:#fff;margin-top:7px;line-height:1}
        @media(min-width:1000px){.kv{font-size:31px}}
        .k.ac .kv{color:var(--gr)}
        .ks{font-size:11px;color:var(--mu2);font-weight:600;margin-top:7px}
        .kd{display:inline-flex;align-items:center;gap:3px;font-size:11px;font-weight:800;
          padding:2px 7px;border-radius:50px;margin-top:7px}
        .kd.up{background:rgba(52,211,153,.12);color:var(--gr)}
        .kd.dn{background:rgba(248,113,113,.12);color:var(--rd)}
        .kd.fl{background:rgba(121,131,154,.12);color:var(--mu)}

        /* ── CARD ── */
        .c{background:var(--s1);border:1px solid var(--bd);border-radius:17px;padding:17px;margin-bottom:12px}
        @media(min-width:1000px){.c{padding:21px}}
        .ch{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap}
        .ct{font-size:15px;font-weight:700;color:#fff;letter-spacing:-.015em}
        .cs{font-size:11.5px;color:var(--mu2);font-weight:500;margin-top:2px}
        .seg{display:flex;gap:3px;background:var(--s2);border:1px solid var(--bd);border-radius:9px;padding:3px}
        .sg{background:transparent;border:none;color:var(--mu);font-family:inherit;font-size:11.5px;
          font-weight:700;padding:6px 11px;border-radius:6px;cursor:pointer;white-space:nowrap}
        .sg.on{background:var(--bd2);color:#fff}

        .split{display:grid;grid-template-columns:1fr;gap:12px}
        @media(min-width:1000px){.split{grid-template-columns:1fr 1fr}}
        .split3{display:grid;grid-template-columns:1fr;gap:12px}
        @media(min-width:860px){.split3{grid-template-columns:1fr 1fr}}
        @media(min-width:1280px){.split3{grid-template-columns:2fr 1fr}}

        /* ── BAR CHART ── */
        .bars{display:flex;align-items:flex-end;gap:2px;height:130px}
        @media(min-width:1000px){.bars{height:190px;gap:3px}}
        .bw{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;
          position:relative;cursor:default;min-width:0}
        .bar{width:100%;border-radius:3px 3px 0 0;background:linear-gradient(180deg,var(--bl),#2563eb);
          transition:opacity .15s;min-height:2px}
        .bw:hover .bar{opacity:.72}
        .bar.z{background:var(--s2)}
        .bar.hi{background:linear-gradient(180deg,var(--gr),var(--gr2))}
        .bl{font-size:8.5px;color:var(--mu2);text-align:center;margin-top:5px;font-weight:600;
          white-space:nowrap;overflow:visible}
        @media(min-width:1000px){.bl{font-size:9.5px}}
        .tip{position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);
          background:#1c2130;border:1px solid var(--bd2);border-radius:8px;padding:7px 10px;
          font-size:11px;font-weight:600;color:#fff;white-space:nowrap;opacity:0;pointer-events:none;
          transition:opacity .13s;z-index:5;box-shadow:0 8px 20px rgba(0,0,0,.5)}
        .bw:hover .tip{opacity:1}
        .tip b{color:var(--gr)}

        /* ── HBAR ── */
        .hb{display:flex;align-items:center;gap:11px;margin-bottom:9px}
        .hbl{font-size:12px;font-weight:700;color:var(--mu);width:34px;flex-shrink:0}
        .hbt{flex:1;height:9px;background:var(--s2);border-radius:50px;overflow:hidden}
        .hbf{height:9px;border-radius:50px;background:linear-gradient(90deg,var(--vi),#818cf8)}
        .hbv{font-size:11.5px;font-weight:700;color:var(--tx);width:72px;text-align:right;flex-shrink:0}

        /* ── ROW ── */
        .r{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:11px 13px;
          background:var(--s2);border:1px solid var(--bd);border-radius:11px;margin-bottom:7px}
        .rl{min-width:0;flex:1}
        .rt{font-size:13px;font-weight:600;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .rs{font-size:11px;color:var(--mu2);font-weight:500;margin-top:2px}
        .rr{text-align:right;flex-shrink:0}
        .rv{font-size:13px;font-weight:700;color:#fff}
        .rz{font-size:11.5px;font-weight:700;color:var(--gr);margin-top:2px}
        .pil{background:var(--s2);border:1px solid var(--bd2);color:var(--mu);font-size:10.5px;
          font-weight:700;padding:3px 9px;border-radius:50px;white-space:nowrap;display:inline-block}
        .pil.g{background:rgba(52,211,153,.1);border-color:rgba(52,211,153,.25);color:var(--gr)}
        .pil.b{background:rgba(96,165,250,.1);border-color:rgba(96,165,250,.25);color:var(--bl)}
        .pil.v{background:rgba(167,139,250,.1);border-color:rgba(167,139,250,.25);color:var(--vi)}

        /* ── MJESEC ── */
        .mo{background:var(--s1);border:1px solid var(--bd);border-radius:15px;margin-bottom:9px;overflow:hidden}
        .moh{padding:15px 16px;cursor:pointer;user-select:none;display:flex;align-items:center;
          justify-content:space-between;gap:13px;transition:background .15s}
        .moh:hover{background:var(--s2)}
        .mol{min-width:0;flex:1}
        .mon{font-size:15px;font-weight:700;color:#fff}
        .mos{font-size:11.5px;color:var(--mu2);font-weight:500;margin-top:3px}
        .mob{height:5px;background:var(--s2);border-radius:50px;margin-top:10px;overflow:hidden;max-width:340px}
        .mof{height:5px;border-radius:50px;background:linear-gradient(90deg,var(--bl),var(--vi))}
        .mor{text-align:right;flex-shrink:0}
        .mop{font-size:17px;font-weight:800;color:#fff;line-height:1}
        .moz{font-size:12px;font-weight:700;color:var(--gr);margin-top:4px}
        .moi{font-size:11px;color:var(--mu2);margin-top:5px}
        .mod{border-top:1px solid var(--bd);padding:15px;background:#0a0c11}
        .mt{font-size:10.5px;font-weight:700;color:var(--mu2);text-transform:uppercase;
          letter-spacing:.09em;margin-bottom:9px}
        .mt+.mt{margin-top:17px}

        /* ── ARTIKAL ── */
        .ag{display:grid;grid-template-columns:1fr;gap:10px}
        @media(min-width:860px){.ag{grid-template-columns:1fr 1fr}}
        @media(min-width:1280px){.ag{grid-template-columns:repeat(3,1fr)}}
        .a{background:var(--s1);border:1px solid var(--bd);border-radius:15px;padding:16px}
        .at{display:flex;align-items:flex-start;justify-content:space-between;gap:11px}
        .an{font-size:14px;font-weight:700;color:#fff;line-height:1.32}
        .as{font-size:11px;color:var(--mu2);font-weight:500;margin-top:3px}
        .az{font-size:19px;font-weight:800;color:var(--gr);line-height:1}
        .ak{font-size:10.5px;color:var(--mu2);font-weight:600;margin-top:4px}
        .ab{height:6px;background:var(--s2);border-radius:50px;margin-top:13px;overflow:hidden}
        .af{height:6px;border-radius:50px;background:linear-gradient(90deg,var(--gr2),var(--gr))}
        .am{display:grid;grid-template-columns:repeat(2,1fr);gap:11px;margin-top:13px;
          padding-top:13px;border-top:1px solid var(--bd)}
        .aml{font-size:9.5px;font-weight:700;color:var(--mu2);text-transform:uppercase;letter-spacing:.07em}
        .amv{font-size:13px;font-weight:700;color:var(--tx);margin-top:3px}

        /* ── KUPCI ── */
        .tools{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
        .inp{flex:1;min-width:190px;background:var(--s1);border:1px solid var(--bd2);border-radius:10px;
          padding:11px 14px;font-family:inherit;font-size:13.5px;font-weight:500;color:#fff;outline:none}
        .inp::placeholder{color:var(--mu2)}
        .inp:focus{border-color:var(--bl)}
        .sel{background:var(--s1);border:1px solid var(--bd2);border-radius:10px;padding:11px 12px;
          font-family:inherit;font-size:12.5px;font-weight:600;color:var(--mu);outline:none;cursor:pointer}
        .btn-e{background:rgba(52,211,153,.1);border:1px solid rgba(52,211,153,.3);color:var(--gr);
          font-family:inherit;font-size:12.5px;font-weight:700;padding:11px 15px;border-radius:10px;
          cursor:pointer;white-space:nowrap}
        .btn-e:hover{background:rgba(52,211,153,.17)}
        .kug{display:grid;grid-template-columns:1fr;gap:9px}
        @media(min-width:860px){.kug{grid-template-columns:1fr 1fr}}
        @media(min-width:1400px){.kug{grid-template-columns:repeat(3,1fr)}}
        .ku{background:var(--s1);border:1px solid var(--bd);border-radius:14px;padding:15px}
        .ku.vip{border-color:rgba(52,211,153,.3);background:linear-gradient(160deg,#0c1714,var(--s1))}
        .kut{display:flex;align-items:flex-start;justify-content:space-between;gap:11px}
        .kun{font-size:14.5px;font-weight:700;color:#fff}
        .kuc{font-size:12.5px;font-weight:600;color:var(--bl);margin-top:3px}
        .kua{font-size:11.5px;color:var(--mu2);margin-top:4px;line-height:1.45}
        .kup{font-size:17px;font-weight:800;color:#fff;line-height:1}
        .kupl{font-size:9.5px;color:var(--mu2);font-weight:700;margin-top:4px;text-transform:uppercase}
        .kuf{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;padding-top:11px;border-top:1px solid var(--bd)}

        .empty{background:var(--s1);border:1px dashed var(--bd2);border-radius:15px;padding:40px 20px;
          text-align:center;color:var(--mu2);font-size:13.5px;font-weight:600}
        .err{background:#1f1013;border:1px solid #58232a;border-radius:14px;padding:17px;
          color:#fca5a5;font-size:13px;font-weight:600;line-height:1.6}
        .load{text-align:center;padding:80px 20px;color:var(--mu2);font-weight:600;font-size:14px}
      `}</style>

      <div className="app">
        <div className="shell">

          {/* ── SIDEBAR ── */}
          <aside className="side">
            <div className="brand">
              <div className="bmark">◆</div>
              <div>
                <div className="bt">Analitika</div>
                <div className="bs">TV-SHOP</div>
              </div>
            </div>
            <nav className="nav">
              {NAV.map((n) => (
                <button key={n.k} className={`nb${pogled === n.k ? " on" : ""}`} onClick={() => setPogled(n.k)}>
                  <span className="nb-i">{n.ikona}</span>{n.ime}
                </button>
              ))}
            </nav>
            <div className="side-f">
              <div className="sfl">Zadnje osvježeno</div>
              <div className="sfv">
                {osvjezeno ? osvjezeno.toLocaleTimeString("bs-BA", { hour: "2-digit", minute: "2-digit" }) : "—"}
              </div>
              <a className="sfa" href="/dashboard">→ Dashboard</a>
              <a className="sfa" href="/orders7847312">→ Narudžbe</a>
            </div>
          </aside>

          {/* ── MAIN ── */}
          <main className="main">
            <div className="mi">

              {loading ? (
                <div className="load">Učitavam sve narudžbe…</div>
              ) : greska ? (
                <div className="err">⚠️ {greska}</div>
              ) : (
                <>
                  {/* ═══ PREGLED ═══ */}
                  {pogled === "pregled" && (
                    <>
                      <div className="ph">
                        <div>
                          <div className="pt">Pregled</div>
                          <div className="ps">{uk.n} prodanih od ukupno {uk.sve} narudžbi u bazi</div>
                        </div>
                        <button className="rb" onClick={ucitaj}>↻ Osvježi</button>
                      </div>

                      <div className="kg">
                        <div className="k">
                          <div className="kl">Ukupan promet</div>
                          <div className="kv num">{km0(uk.p)}</div>
                          <div className="ks">KM · bez dostave</div>
                        </div>
                        <div className="k ac">
                          <div className="kl">Ukupna zarada</div>
                          <div className="kv num">{km0(uk.z)}</div>
                          <div className="ks">KM od početka</div>
                        </div>
                        <div className="k">
                          <div className="kl">Prosječna narudžba</div>
                          <div className="kv num">{km(uk.prosjek)}</div>
                          <div className="ks">KM po narudžbi</div>
                        </div>
                        <div className="k">
                          <div className="kl">Kupaca</div>
                          <div className="kv num">{uk.kupaca}</div>
                          <div className="ks">{ponovljeni.length} ponovilo kupovinu</div>
                        </div>
                      </div>

                      <div className="c">
                        <div className="ch">
                          <div>
                            <div className="ct">Promet po danima</div>
                            <div className="cs">
                              {km(sumSerija.p)} KM · {sumSerija.n} narudžbi · zarada {km(sumSerija.z)} KM
                            </div>
                          </div>
                          <div className="seg">
                            {([7, 30, 90] as const).map((r) => (
                              <button key={r} className={`sg${raspon === r ? " on" : ""}`} onClick={() => setRaspon(r)}>
                                {r}d
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="bars">
                          {serija.map((s, i) => {
                            const h = s.p > 0 ? Math.max(3, (s.p / maxSerija) * 100) : 2;
                            const zadnji = i === serija.length - 1;
                            const korak = raspon <= 7 ? 1 : raspon <= 30 ? 5 : 15;
                            return (
                              <div className="bw" key={s.k}>
                                <div className="tip">
                                  {s.d.getDate()}.{s.d.getMonth() + 1}. · {s.n} nar.<br />
                                  {km(s.p)} KM · <b>+{km(s.z)}</b>
                                </div>
                                <div className={`bar${s.p === 0 ? " z" : zadnji ? " hi" : ""}`} style={{ height: `${h}%` }} />
                                <div className="bl">{i % korak === 0 || zadnji ? `${s.d.getDate()}.` : ""}</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="ch" style={{ marginTop: "22px", marginBottom: "12px" }}>
                        <div className="ct">Po mjesecima</div>
                      </div>

                      {mjeseci.length === 0 ? (
                        <div className="empty">Još nema potvrđenih narudžbi.</div>
                      ) : (
                        mjeseci.map((m) => {
                          const otv = otvMjesec === m.k;
                          const dani = Object.values(m.dani).sort((a, b) => b.dan - a.dan);
                          const art = Object.entries(m.art).sort((a, b) => b[1].z - a[1].z);
                          return (
                            <div className="mo" key={m.k}>
                              <div className="moh" onClick={() => setOtvMjesec(otv ? null : m.k)}>
                                <div className="mol">
                                  <div className="mon">{MJ[m.mj]} {m.g}</div>
                                  <div className="mos">{m.n} narudžbi · {dani.length} aktivnih dana</div>
                                  <div className="mob"><div className="mof" style={{ width: `${(m.p / maxMj) * 100}%` }} /></div>
                                </div>
                                <div className="mor">
                                  <div className="mop num">{km0(m.p)}</div>
                                  <div className="moz">+{km0(m.z)} KM</div>
                                  <div className="moi">{otv ? "▲" : "▼"}</div>
                                </div>
                              </div>
                              {otv && (
                                <div className="mod">
                                  <div className="mt">Po danima</div>
                                  {dani.map((d) => {
                                    const dd = new Date(m.g, m.mj, d.dan);
                                    return (
                                      <div className="r" key={d.dan}>
                                        <div className="rl">
                                          <div className="rt">{d.dan}. {MJK[m.mj]} · {DAN[dd.getDay()]}</div>
                                          <div className="rs">{d.n} narudžbi</div>
                                        </div>
                                        <div className="rr">
                                          <div className="rv">{km(d.p)} KM</div>
                                          <div className="rz">+{km(d.z)}</div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                  <div className="mt">Artikli u mjesecu</div>
                                  {art.map(([naziv, a]) => (
                                    <div className="r" key={naziv}>
                                      <div className="rl">
                                        <div className="rt">{naziv}</div>
                                        <div className="rs">{a.kom} kom</div>
                                      </div>
                                      <div className="rr">
                                        <div className="rv">{km(a.p)} KM</div>
                                        <div className="rz">+{km(a.z)}</div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </>
                  )}

                  {/* ═══ DNEVNO ═══ */}
                  {pogled === "dnevno" && (
                    <>
                      <div className="ph">
                        <div>
                          <div className="pt">Dnevno</div>
                          <div className="ps">
                            {new Date().toLocaleDateString("bs-BA", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                          </div>
                        </div>
                        <button className="rb" onClick={ucitaj}>↻ Osvježi</button>
                      </div>

                      <div className="kg">
                        <div className="k ac">
                          <div className="kl">Danas · promet</div>
                          <div className="kv num">{km(danas.p)}</div>
                          {(() => { const d = delta(danas.p, jucer.p); return (
                            <div className={`kd ${d > 0 ? "up" : d < 0 ? "dn" : "fl"}`}>
                              {d > 0 ? "▲" : d < 0 ? "▼" : "—"} {Math.abs(Math.round(d))}% vs jučer
                            </div>
                          ); })()}
                        </div>
                        <div className="k">
                          <div className="kl">Danas · zarada</div>
                          <div className="kv num" style={{ color: "var(--gr)" }}>{km(danas.z)}</div>
                          <div className="ks">KM neto</div>
                        </div>
                        <div className="k">
                          <div className="kl">Danas · narudžbi</div>
                          <div className="kv num">{danas.n}</div>
                          {(() => { const d = delta(danas.n, jucer.n); return (
                            <div className={`kd ${d > 0 ? "up" : d < 0 ? "dn" : "fl"}`}>
                              {d > 0 ? "▲" : d < 0 ? "▼" : "—"} jučer {jucer.n}
                            </div>
                          ); })()}
                        </div>
                        <div className="k">
                          <div className="kl">Prosjek {raspon}d</div>
                          <div className="kv num">{km0(sumSerija.p / raspon)}</div>
                          <div className="ks">KM dnevno</div>
                        </div>
                      </div>

                      <div className="c">
                        <div className="ch">
                          <div>
                            <div className="ct">Zadnjih {raspon} dana</div>
                            <div className="cs">Zeleno = danas · najbolji dan {km(maxSerija)} KM</div>
                          </div>
                          <div className="seg">
                            {([7, 30, 90] as const).map((r) => (
                              <button key={r} className={`sg${raspon === r ? " on" : ""}`} onClick={() => setRaspon(r)}>
                                {r}d
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="bars">
                          {serija.map((s, i) => {
                            const h = s.p > 0 ? Math.max(3, (s.p / maxSerija) * 100) : 2;
                            const zadnji = i === serija.length - 1;
                            const korak = raspon <= 7 ? 1 : raspon <= 30 ? 5 : 15;
                            return (
                              <div className="bw" key={s.k}>
                                <div className="tip">
                                  {s.d.getDate()}.{s.d.getMonth() + 1}. {DAN[s.d.getDay()]} · {s.n} nar.<br />
                                  {km(s.p)} KM · <b>+{km(s.z)}</b>
                                </div>
                                <div className={`bar${s.p === 0 ? " z" : zadnji ? " hi" : ""}`} style={{ height: `${h}%` }} />
                                <div className="bl">{i % korak === 0 || zadnji ? `${s.d.getDate()}.` : ""}</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="split">
                        <div className="c">
                          <div className="ch">
                            <div>
                              <div className="ct">Kad stižu narudžbe</div>
                              <div className="cs">Po satu · zadnjih 30 dana · vrh u {najjaciSat}h</div>
                            </div>
                          </div>
                          <div className="bars" style={{ height: "120px" }}>
                            {poSatu.map((v, h) => (
                              <div className="bw" key={h}>
                                <div className="tip">{h}:00 — {h}:59<br /><b>{v}</b> narudžbi</div>
                                <div className={`bar${v === 0 ? " z" : h === najjaciSat ? " hi" : ""}`}
                                     style={{ height: v > 0 ? `${Math.max(4, (v / maxSat) * 100)}%` : "2%" }} />
                                <div className="bl">{h % 4 === 0 ? h : ""}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="c">
                          <div className="ch">
                            <div>
                              <div className="ct">Po danu u sedmici</div>
                              <div className="cs">Prosječan promet po danu</div>
                            </div>
                          </div>
                          {poDanuSedmice.map((v, i) => (
                            <div className="hb" key={i}>
                              <div className="hbl">{DANP[i]}</div>
                              <div className="hbt">
                                <div className="hbf" style={{ width: `${(v / maxDS) * 100}%` }} />
                              </div>
                              <div className="hbv">{km0(v)} KM</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="c">
                        <div className="ch">
                          <div>
                            <div className="ct">Dan po dan</div>
                            <div className="cs">Zadnjih {raspon} dana, od najnovijeg</div>
                          </div>
                        </div>
                        {[...serija].reverse().filter((s) => s.n > 0).length === 0 ? (
                          <div className="empty">Nema narudžbi u ovom periodu.</div>
                        ) : (
                          [...serija].reverse().map((s) => {
                            const v = poDanima[s.k];
                            const top = v ? Object.entries(v.art).sort((a, b) => b[1] - a[1])[0] : null;
                            const danasLi = s.k === danasK;
                            return (
                              <div className="r" key={s.k} style={danasLi ? { borderColor: "rgba(52,211,153,.35)" } : undefined}>
                                <div className="rl">
                                  <div className="rt">
                                    {danasLi ? "Danas · " : ""}{s.d.getDate()}. {MJK[s.d.getMonth()]} · {DAN[s.d.getDay()]}
                                  </div>
                                  <div className="rs">
                                    {s.n ? `${s.n} narudžbi${top ? ` · najviše: ${top[0]}` : ""}` : "nema narudžbi"}
                                  </div>
                                </div>
                                <div className="rr">
                                  <div className="rv">{km(s.p)} KM</div>
                                  {s.z > 0 && <div className="rz">+{km(s.z)}</div>}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}

                  {/* ═══ ARTIKLI ═══ */}
                  {pogled === "artikli" && (
                    <>
                      <div className="ph">
                        <div>
                          <div className="pt">Artikli</div>
                          <div className="ps">{artikli.length} artikala · sortirano po zaradi</div>
                        </div>
                        <button className="rb" onClick={ucitaj}>↻ Osvježi</button>
                      </div>

                      {artikli.length === 0 ? (
                        <div className="empty">Još nema prodanih artikala.</div>
                      ) : (
                        <div className="ag">
                          {artikli.map((a) => (
                            <div className="a" key={a.naziv}>
                              <div className="at">
                                <div style={{ minWidth: 0 }}>
                                  <div className="an">{a.naziv}</div>
                                  <div className="as">{a.src}</div>
                                </div>
                                <div style={{ textAlign: "right", flexShrink: 0 }}>
                                  <div className="az num">+{km0(a.z)}</div>
                                  <div className="ak">KM zarade</div>
                                </div>
                              </div>
                              <div className="ab"><div className="af" style={{ width: `${(a.z / maxArt) * 100}%` }} /></div>
                              <div className="am">
                                <div>
                                  <div className="aml">Komada</div>
                                  <div className="amv">{a.kom}</div>
                                </div>
                                <div>
                                  <div className="aml">Promet</div>
                                  <div className="amv">{km0(a.p)} KM</div>
                                </div>
                                <div>
                                  <div className="aml">Po komadu</div>
                                  <div className="amv">{km(a.z / a.kom)} KM</div>
                                </div>
                                <div>
                                  <div className="aml">Zadnji put</div>
                                  <div className="amv">{a.zadnji.toLocaleDateString("bs-BA")}</div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {/* ═══ KUPCI ═══ */}
                  {pogled === "kupci" && (
                    <>
                      <div className="ph">
                        <div>
                          <div className="pt">Kupci</div>
                          <div className="ps">{kupci.length} jedinstvenih · {ponovljeni.length} ponovilo kupovinu</div>
                        </div>
                        <button className="rb" onClick={ucitaj}>↻ Osvježi</button>
                      </div>

                      <div className="kg kg2">
                        <div className="k">
                          <div className="kl">Ukupno kupaca</div>
                          <div className="kv num">{kupci.length}</div>
                          <div className="ks">po jedinstvenom broju</div>
                        </div>
                        <div className="k ac">
                          <div className="kl">Ponovili kupovinu</div>
                          <div className="kv num">{ponovljeni.length}</div>
                          <div className="ks">
                            {kupci.length ? Math.round((ponovljeni.length / kupci.length) * 100) : 0}% svih kupaca
                          </div>
                        </div>
                      </div>

                      <div className="tools">
                        <input className="inp" placeholder="Traži po imenu, broju ili mjestu…"
                               value={pretraga} onChange={(e) => setPretraga(e.target.value)} />
                        <select className="sel" value={sortK} onChange={(e) => setSortK(e.target.value as any)}>
                          <option value="potroseno">Po potrošnji</option>
                          <option value="narudzbi">Po broju narudžbi</option>
                          <option value="zadnja">Po zadnjoj narudžbi</option>
                        </select>
                        <button className="btn-e" onClick={csvKupci}>↓ CSV</button>
                      </div>

                      {kupciF.length === 0 ? (
                        <div className="empty">Nema kupaca koji odgovaraju pretrazi.</div>
                      ) : (
                        <div className="kug">
                          {kupciF.map((k) => (
                            <div className={`ku${k.n > 1 ? " vip" : ""}`} key={k.tel}>
                              <div className="kut">
                                <div style={{ minWidth: 0 }}>
                                  <div className="kun">{k.ime}</div>
                                  <div className="kuc">{k.tel}</div>
                                  <div className="kua">{k.mjesto}</div>
                                </div>
                                <div style={{ textAlign: "right", flexShrink: 0 }}>
                                  <div className="kup num">{km0(k.p)}</div>
                                  <div className="kupl">KM</div>
                                </div>
                              </div>
                              <div className="kuf">
                                <span className={`pil${k.n > 1 ? " g" : ""}`}>
                                  {k.n}× {k.n > 1 ? "naručio" : "narudžba"}
                                </span>
                                <span className="pil b">{k.zadnja.toLocaleDateString("bs-BA")}</span>
                                {k.art.length > 1 && <span className="pil v">{k.art.length} artikala</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

            </div>
          </main>
        </div>
      </div>
    </>
  );
}