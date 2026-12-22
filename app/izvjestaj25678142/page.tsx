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

const MJESECI = [
  "Januar", "Februar", "Mart", "April", "Maj", "Juni",
  "Juli", "August", "Septembar", "Oktobar", "Novembar", "Decembar",
];

const DANI = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];

/** Supabase vraća max 1000 redova po pozivu — učitavamo u serijama dok ne pokupimo sve. */
async function fetchAll<T>(tabela: string): Promise<T[]> {
  const velicina = 1000;
  let od = 0;
  const sve: T[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(tabela)
      .select("*")
      .order("created_at", { ascending: false })
      .range(od, od + velicina - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    sve.push(...(data as T[]));
    if (data.length < velicina) break;
    od += velicina;
  }
  return sve;
}

function normTel(t: string): string {
  let s = (t || "").replace(/\D/g, "");
  if (s.startsWith("387")) s = "0" + s.slice(3);
  if (s.startsWith("00387")) s = "0" + s.slice(5);
  return s || (t || "").trim();
}

function km(n: number): string {
  return n.toLocaleString("bs-BA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function Analitika() {
  const [orders, setOrders]   = useState<Order[]>([]);
  const [margins, setMargins] = useState<Margin[]>([]);
  const [loading, setLoading] = useState(true);
  const [greska, setGreska]   = useState<string | null>(null);
  const [tab, setTab]         = useState<"pregled" | "artikli" | "kupci">("pregled");
  const [otvoreniMjesec, setOtvoreniMjesec] = useState<string | null>(null);
  const [pretraga, setPretraga] = useState("");
  const [sortKupci, setSortKupci] = useState<"potroseno" | "narudzbi" | "zadnja">("potroseno");

  const ucitaj = useCallback(async () => {
    setLoading(true);
    setGreska(null);
    try {
      const o = await fetchAll<Order>("orders");
      setOrders(o);
      try {
        const m = await fetchAll<Margin>("margins");
        setMargins(m);
      } catch {
        setMargins([]); // margins nije obavezan
      }
    } catch (e: any) {
      setGreska(e?.message || "Greška pri učitavanju podataka.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { ucitaj(); }, [ucitaj]);

  const zaradaZa = useCallback(
    (src: string) => margins.find((m) => m.source === src)?.zarada ?? 0,
    [margins]
  );

  /** Prodajom se smatra potvrđena ili otkucana narudžba. */
  const prodane = useMemo(
    () => orders.filter((o) => o.status === "potvrdjena" || o.status === "otkucano"),
    [orders]
  );

  const datumOrdera = (o: Order) => new Date(o.confirmed_at || o.created_at);
  const prometOrdera = (o: Order) => (o.total || 0) - 10; // bez fiksne dostave

  /* ── UKUPNO ── */
  const ukupno = useMemo(() => {
    const promet = prodane.reduce((s, o) => s + prometOrdera(o), 0);
    const zarada = prodane.reduce((s, o) => s + zaradaZa(o.source), 0);
    const telefoni = new Set(prodane.map((o) => normTel(o.phone)));
    const odgodjene = orders.filter((o) => o.status === "odgodjena").length;
    return {
      promet, zarada,
      narudzbi: prodane.length,
      kupaca: telefoni.size,
      odgodjene,
      sveNarudzbe: orders.length,
    };
  }, [prodane, orders, zaradaZa]);

  /* ── PO MJESECIMA ── */
  const mjeseci = useMemo(() => {
    const map: Record<string, {
      kljuc: string; godina: number; mjesec: number;
      narudzbi: number; promet: number; zarada: number;
      dani: Record<string, { dan: number; narudzbi: number; promet: number; zarada: number }>;
      artikli: Record<string, { kom: number; promet: number; zarada: number }>;
    }> = {};

    prodane.forEach((o) => {
      const d = datumOrdera(o);
      const kljuc = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (!map[kljuc]) {
        map[kljuc] = {
          kljuc, godina: d.getFullYear(), mjesec: d.getMonth(),
          narudzbi: 0, promet: 0, zarada: 0, dani: {}, artikli: {},
        };
      }
      const m = map[kljuc];
      const p = prometOrdera(o);
      const z = zaradaZa(o.source);
      m.narudzbi += 1; m.promet += p; m.zarada += z;

      const dKey = String(d.getDate());
      if (!m.dani[dKey]) m.dani[dKey] = { dan: d.getDate(), narudzbi: 0, promet: 0, zarada: 0 };
      m.dani[dKey].narudzbi += 1; m.dani[dKey].promet += p; m.dani[dKey].zarada += z;

      const a = o.product_name || o.source || "Nepoznato";
      if (!m.artikli[a]) m.artikli[a] = { kom: 0, promet: 0, zarada: 0 };
      m.artikli[a].kom += 1; m.artikli[a].promet += p; m.artikli[a].zarada += z;
    });

    return Object.values(map).sort((a, b) => b.kljuc.localeCompare(a.kljuc));
  }, [prodane, zaradaZa]);

  const maxMjesecPromet = useMemo(
    () => Math.max(1, ...mjeseci.map((m) => m.promet)),
    [mjeseci]
  );

  /* ── PO ARTIKLIMA (sve vrijeme) ── */
  const artikli = useMemo(() => {
    const map: Record<string, {
      naziv: string; source: string; kom: number;
      promet: number; zarada: number; prvi: Date; zadnji: Date;
    }> = {};
    prodane.forEach((o) => {
      const naziv = o.product_name || o.source || "Nepoznato";
      const d = datumOrdera(o);
      if (!map[naziv]) {
        map[naziv] = { naziv, source: o.source, kom: 0, promet: 0, zarada: 0, prvi: d, zadnji: d };
      }
      const a = map[naziv];
      a.kom += 1;
      a.promet += prometOrdera(o);
      a.zarada += zaradaZa(o.source);
      if (d < a.prvi) a.prvi = d;
      if (d > a.zadnji) a.zadnji = d;
    });
    return Object.values(map).sort((a, b) => b.zarada - a.zarada);
  }, [prodane, zaradaZa]);

  const maxArtikalZarada = useMemo(
    () => Math.max(1, ...artikli.map((a) => a.zarada)),
    [artikli]
  );

  /* ── KUPCI ── */
  const kupci = useMemo(() => {
    const map: Record<string, {
      tel: string; ime: string; mjesto: string;
      narudzbi: number; potroseno: number; zadnja: Date; prva: Date;
      artikli: string[];
    }> = {};
    prodane.forEach((o) => {
      const t = normTel(o.phone);
      if (!t) return;
      const d = datumOrdera(o);
      if (!map[t]) {
        map[t] = {
          tel: t, ime: o.full_name || "—", mjesto: o.address_place || "—",
          narudzbi: 0, potroseno: 0, zadnja: d, prva: d, artikli: [],
        };
      }
      const k = map[t];
      k.narudzbi += 1;
      k.potroseno += o.total || 0;
      if (d > k.zadnja) { k.zadnja = d; k.ime = o.full_name || k.ime; k.mjesto = o.address_place || k.mjesto; }
      if (d < k.prva) k.prva = d;
      const a = o.product_name || o.source;
      if (a && !k.artikli.includes(a)) k.artikli.push(a);
    });
    return Object.values(map);
  }, [prodane]);

  const kupciFiltrirani = useMemo(() => {
    const q = pretraga.trim().toLowerCase();
    let l = kupci;
    if (q) {
      l = l.filter(
        (k) =>
          k.ime.toLowerCase().includes(q) ||
          k.tel.includes(q.replace(/\D/g, "")) ||
          k.mjesto.toLowerCase().includes(q)
      );
    }
    const s = [...l];
    if (sortKupci === "potroseno") s.sort((a, b) => b.potroseno - a.potroseno);
    if (sortKupci === "narudzbi") s.sort((a, b) => b.narudzbi - a.narudzbi || b.potroseno - a.potroseno);
    if (sortKupci === "zadnja") s.sort((a, b) => b.zadnja.getTime() - a.zadnja.getTime());
    return s;
  }, [kupci, pretraga, sortKupci]);

  const ponovljeni = useMemo(() => kupci.filter((k) => k.narudzbi > 1), [kupci]);

  function izvoziKupce() {
    const zaglavlje = ["Ime", "Telefon", "Adresa i mjesto", "Narudžbi", "Potrošeno (KM)", "Prva", "Zadnja"];
    const redovi = kupciFiltrirani.map((k) => [
      k.ime,
      k.tel,
      k.mjesto,
      String(k.narudzbi),
      km(k.potroseno).replace(".", ""),
      k.prva.toLocaleDateString("bs-BA"),
      k.zadnja.toLocaleDateString("bs-BA"),
    ]);
    const csv = [zaglavlje, ...redovi]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kupci-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800;900&family=Nunito:wght@400;600;700;800;900&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #0b1017; }

        .wrap {
          font-family: 'Nunito', sans-serif; background: #0b1017;
          color: #e6edf5; min-height: 100vh; padding-bottom: 40px;
        }
        .disp { font-family: 'Outfit', sans-serif; letter-spacing: -.02em; }
        .inner { max-width: 760px; margin: 0 auto; }

        .hdr {
          position: sticky; top: 0; z-index: 20;
          background: rgba(11,16,23,0.93); backdrop-filter: blur(10px);
          border-bottom: 1px solid #1c2733; padding: 13px 16px;
        }
        .hdr-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .h-t { font-size: 18px; font-weight: 800; color: #fff; }
        .h-s { font-size: 11.5px; color: #5d7083; font-weight: 700; margin-top: 2px; }
        .h-btns { display: flex; gap: 7px; flex-shrink: 0; }
        .hb {
          background: #16202c; border: 1px solid #243344; color: #8fa6bd;
          font-family: 'Nunito', sans-serif; font-size: 12px; font-weight: 800;
          padding: 8px 12px; border-radius: 8px; cursor: pointer; text-decoration: none;
          display: inline-block;
        }
        .hb:hover { background: #1c2836; color: #fff; }

        .tabs { display: flex; gap: 7px; padding: 14px 16px 0; }
        .tab {
          flex: 1; padding: 11px 8px; border-radius: 10px; border: 1px solid #1c2733;
          background: #121a24; color: #6b8096;
          font-family: 'Nunito', sans-serif; font-size: 13.5px; font-weight: 800;
          cursor: pointer; transition: all .15s;
        }
        .tab.on { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }

        .pad { padding: 14px 16px 0; }

        /* KPI */
        .kpis { display: grid; grid-template-columns: repeat(2, 1fr); gap: 9px; }
        @media (min-width: 620px) { .kpis { grid-template-columns: repeat(4, 1fr); } }
        .kpi {
          background: #121a24; border: 1px solid #1c2733; border-radius: 13px; padding: 14px;
        }
        .kpi.hi { background: #0f2419; border-color: #1c5137; }
        .kpi-l {
          font-size: 10px; font-weight: 800; color: #5d7083;
          text-transform: uppercase; letter-spacing: .08em;
        }
        .kpi.hi .kpi-l { color: #4ade80; }
        .kpi-v { font-size: 24px; font-weight: 900; color: #fff; margin-top: 5px; line-height: 1; }
        .kpi.hi .kpi-v { color: #4ade80; }
        .kpi-s { font-size: 10.5px; font-weight: 700; color: #4c5f73; margin-top: 5px; }

        .sect-t {
          font-size: 13px; font-weight: 800; color: #5d7083;
          text-transform: uppercase; letter-spacing: .1em; margin: 22px 0 11px;
        }

        /* MJESEC */
        .mj {
          background: #121a24; border: 1px solid #1c2733; border-radius: 13px;
          margin-bottom: 8px; overflow: hidden;
        }
        .mj-h {
          padding: 14px; cursor: pointer; user-select: none;
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
        }
        .mj-l { min-width: 0; flex: 1; }
        .mj-n { font-size: 15px; font-weight: 800; color: #fff; }
        .mj-s { font-size: 11px; font-weight: 700; color: #5d7083; margin-top: 3px; }
        .mj-bar { height: 4px; background: #1a2430; border-radius: 50px; margin-top: 8px; overflow: hidden; }
        .mj-fill { height: 4px; background: linear-gradient(90deg, #1d4ed8, #3b82f6); border-radius: 50px; }
        .mj-r { text-align: right; flex-shrink: 0; }
        .mj-p { font-size: 16px; font-weight: 900; color: #fff; line-height: 1; }
        .mj-z { font-size: 12px; font-weight: 800; color: #4ade80; margin-top: 4px; }
        .mj-ic { font-size: 13px; color: #4c5f73; margin-top: 5px; }

        .mj-body { border-top: 1px solid #1c2733; padding: 13px; background: #0e151e; }
        .mini-t {
          font-size: 10.5px; font-weight: 800; color: #5d7083;
          text-transform: uppercase; letter-spacing: .07em; margin-bottom: 8px;
        }
        .mini-t + .mini-t { margin-top: 16px; }

        .row {
          display: flex; align-items: center; justify-content: space-between; gap: 9px;
          padding: 9px 11px; background: #121a24; border: 1px solid #1a2430;
          border-radius: 9px; margin-bottom: 6px;
        }
        .row-l { min-width: 0; }
        .row-t { font-size: 12.5px; font-weight: 700; color: #cfdcea; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .row-s { font-size: 10px; font-weight: 600; color: #4c5f73; margin-top: 2px; }
        .row-r { text-align: right; flex-shrink: 0; }
        .row-v { font-size: 12.5px; font-weight: 800; color: #fff; }
        .row-z { font-size: 10.5px; font-weight: 800; color: #4ade80; margin-top: 2px; }
        .badge {
          background: #1a2430; color: #8fa6bd; font-size: 10px; font-weight: 800;
          padding: 3px 8px; border-radius: 50px; white-space: nowrap;
        }
        .badge.g { background: #0f2419; color: #4ade80; }
        .badge.b { background: #11203a; color: #60a5fa; }

        /* ARTIKAL */
        .art {
          background: #121a24; border: 1px solid #1c2733; border-radius: 13px;
          padding: 14px; margin-bottom: 8px;
        }
        .art-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
        .art-n { font-size: 14px; font-weight: 800; color: #fff; line-height: 1.3; }
        .art-s { font-size: 10.5px; font-weight: 600; color: #4c5f73; margin-top: 3px; }
        .art-z { font-size: 17px; font-weight: 900; color: #4ade80; line-height: 1; }
        .art-k { font-size: 10.5px; font-weight: 700; color: #5d7083; margin-top: 4px; }
        .art-bar { height: 5px; background: #1a2430; border-radius: 50px; margin-top: 11px; overflow: hidden; }
        .art-fill { height: 5px; background: linear-gradient(90deg, #16a34a, #4ade80); border-radius: 50px; }
        .art-meta {
          display: flex; gap: 14px; margin-top: 10px; padding-top: 10px;
          border-top: 1px solid #1a2430; flex-wrap: wrap;
        }
        .art-m { }
        .art-ml { font-size: 9.5px; font-weight: 800; color: #4c5f73; text-transform: uppercase; letter-spacing: .06em; }
        .art-mv { font-size: 12.5px; font-weight: 800; color: #cfdcea; margin-top: 2px; }

        /* KUPCI */
        .tools { display: flex; gap: 7px; margin-bottom: 11px; flex-wrap: wrap; }
        .srch {
          flex: 1; min-width: 150px; background: #121a24; border: 1px solid #243344;
          border-radius: 9px; padding: 11px 13px;
          font-family: 'Nunito', sans-serif; font-size: 13.5px; font-weight: 600;
          color: #fff; outline: none;
        }
        .srch::placeholder { color: #4c5f73; }
        .srch:focus { border-color: #1d4ed8; }
        .sel {
          background: #121a24; border: 1px solid #243344; border-radius: 9px;
          padding: 11px 12px; font-family: 'Nunito', sans-serif;
          font-size: 12.5px; font-weight: 700; color: #8fa6bd; outline: none; cursor: pointer;
        }
        .exp {
          background: #0f2419; border: 1px solid #1c5137; color: #4ade80;
          font-family: 'Nunito', sans-serif; font-size: 12.5px; font-weight: 800;
          padding: 11px 14px; border-radius: 9px; cursor: pointer; white-space: nowrap;
        }
        .exp:hover { background: #143020; }

        .kup {
          background: #121a24; border: 1px solid #1c2733; border-radius: 12px;
          padding: 13px; margin-bottom: 7px;
        }
        .kup.vip { border-color: #1c5137; background: #0f1b17; }
        .kup-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
        .kup-n { font-size: 14px; font-weight: 800; color: #fff; }
        .kup-t { font-size: 12px; font-weight: 700; color: #60a5fa; margin-top: 2px; }
        .kup-a { font-size: 11px; color: #4c5f73; margin-top: 3px; line-height: 1.4; }
        .kup-r { text-align: right; flex-shrink: 0; }
        .kup-p { font-size: 16px; font-weight: 900; color: #fff; line-height: 1; }
        .kup-pl { font-size: 9.5px; font-weight: 700; color: #4c5f73; margin-top: 3px; }
        .kup-foot {
          display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
          margin-top: 10px; padding-top: 9px; border-top: 1px solid #1a2430;
        }

        .prazno {
          background: #121a24; border: 1px dashed #243344; border-radius: 13px;
          padding: 34px 18px; text-align: center; color: #4c5f73;
          font-size: 13.5px; font-weight: 700;
        }
        .err {
          background: #2a1316; border: 1px solid #5c2026; border-radius: 12px;
          padding: 15px; color: #fca5a5; font-size: 13px; font-weight: 700; line-height: 1.6;
        }
        .load { text-align: center; padding: 60px 16px; color: #5d7083; font-weight: 700; }
      `}</style>

      <div className="wrap">
        <div className="inner">

          {/* HEADER */}
          <div className="hdr">
            <div className="hdr-row">
              <div>
                <div className="h-t disp">📈 Analitika</div>
                <div className="h-s">
                  {loading ? "Učitavanje…" : `${orders.length} narudžbi u bazi`}
                </div>
              </div>
              <div className="h-btns">
                <button className="hb" onClick={ucitaj}>🔄</button>
                <a className="hb" href="/dashboard">Dashboard</a>
                <a className="hb" href="/orders7847312">Narudžbe</a>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="load">Učitavam sve narudžbe…</div>
          ) : greska ? (
            <div className="pad"><div className="err">⚠️ {greska}</div></div>
          ) : (
            <>
              {/* TABS */}
              <div className="tabs">
                <button className={`tab${tab === "pregled" ? " on" : ""}`} onClick={() => setTab("pregled")}>Pregled</button>
                <button className={`tab${tab === "artikli" ? " on" : ""}`} onClick={() => setTab("artikli")}>Artikli</button>
                <button className={`tab${tab === "kupci" ? " on" : ""}`} onClick={() => setTab("kupci")}>Kupci</button>
              </div>

              {/* ── PREGLED ── */}
              {tab === "pregled" && (
                <div className="pad">
                  <div className="kpis">
                    <div className="kpi">
                      <div className="kpi-l">Ukupan promet</div>
                      <div className="kpi-v disp">{km(ukupno.promet)}</div>
                      <div className="kpi-s">KM · bez dostave</div>
                    </div>
                    <div className="kpi hi">
                      <div className="kpi-l">Ukupna zarada</div>
                      <div className="kpi-v disp">{km(ukupno.zarada)}</div>
                      <div className="kpi-s">KM · od početka</div>
                    </div>
                    <div className="kpi">
                      <div className="kpi-l">Prodanih</div>
                      <div className="kpi-v disp">{ukupno.narudzbi}</div>
                      <div className="kpi-s">od {ukupno.sveNarudzbe} ukupno</div>
                    </div>
                    <div className="kpi">
                      <div className="kpi-l">Kupaca</div>
                      <div className="kpi-v disp">{ukupno.kupaca}</div>
                      <div className="kpi-s">{ponovljeni.length} ponovilo</div>
                    </div>
                  </div>

                  <div className="sect-t">Po mjesecima</div>

                  {mjeseci.length === 0 ? (
                    <div className="prazno">Još nema potvrđenih narudžbi.</div>
                  ) : (
                    mjeseci.map((m) => {
                      const otvoren = otvoreniMjesec === m.kljuc;
                      const dani = Object.values(m.dani).sort((a, b) => b.dan - a.dan);
                      const art = Object.entries(m.artikli).sort((a, b) => b[1].zarada - a[1].zarada);
                      return (
                        <div className="mj" key={m.kljuc}>
                          <div className="mj-h" onClick={() => setOtvoreniMjesec(otvoren ? null : m.kljuc)}>
                            <div className="mj-l">
                              <div className="mj-n disp">{MJESECI[m.mjesec]} {m.godina}</div>
                              <div className="mj-s">{m.narudzbi} narudžbi · {dani.length} aktivnih dana</div>
                              <div className="mj-bar">
                                <div className="mj-fill" style={{ width: `${(m.promet / maxMjesecPromet) * 100}%` }} />
                              </div>
                            </div>
                            <div className="mj-r">
                              <div className="mj-p disp">{km(m.promet)}</div>
                              <div className="mj-z">+{km(m.zarada)} KM</div>
                              <div className="mj-ic">{otvoren ? "▲" : "▼"}</div>
                            </div>
                          </div>

                          {otvoren && (
                            <div className="mj-body">
                              <div className="mini-t">📅 Po danima</div>
                              {dani.map((d) => {
                                const dat = new Date(m.godina, m.mjesec, d.dan);
                                return (
                                  <div className="row" key={d.dan}>
                                    <div className="row-l">
                                      <div className="row-t">
                                        {d.dan}. {MJESECI[m.mjesec].slice(0, 3)} · {DANI[dat.getDay()]}
                                      </div>
                                      <div className="row-s">{d.narudzbi} narudžbi</div>
                                    </div>
                                    <div className="row-r">
                                      <div className="row-v">{km(d.promet)} KM</div>
                                      <div className="row-z">+{km(d.zarada)}</div>
                                    </div>
                                  </div>
                                );
                              })}

                              <div className="mini-t">📦 Artikli u mjesecu</div>
                              {art.map(([naziv, a]) => (
                                <div className="row" key={naziv}>
                                  <div className="row-l">
                                    <div className="row-t">{naziv}</div>
                                    <div className="row-s">{a.kom} kom</div>
                                  </div>
                                  <div className="row-r">
                                    <div className="row-v">{km(a.promet)} KM</div>
                                    <div className="row-z">+{km(a.zarada)}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* ── ARTIKLI ── */}
              {tab === "artikli" && (
                <div className="pad">
                  <div className="sect-t">Sve vrijeme · {artikli.length} artikala</div>
                  {artikli.length === 0 ? (
                    <div className="prazno">Još nema prodanih artikala.</div>
                  ) : (
                    artikli.map((a) => (
                      <div className="art" key={a.naziv}>
                        <div className="art-top">
                          <div style={{ minWidth: 0 }}>
                            <div className="art-n">{a.naziv}</div>
                            <div className="art-s">{a.source}</div>
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div className="art-z disp">+{km(a.zarada)}</div>
                            <div className="art-k">KM zarade</div>
                          </div>
                        </div>
                        <div className="art-bar">
                          <div className="art-fill" style={{ width: `${(a.zarada / maxArtikalZarada) * 100}%` }} />
                        </div>
                        <div className="art-meta">
                          <div className="art-m">
                            <div className="art-ml">Komada</div>
                            <div className="art-mv">{a.kom}</div>
                          </div>
                          <div className="art-m">
                            <div className="art-ml">Promet</div>
                            <div className="art-mv">{km(a.promet)} KM</div>
                          </div>
                          <div className="art-m">
                            <div className="art-ml">Po komadu</div>
                            <div className="art-mv">{km(a.zarada / a.kom)} KM</div>
                          </div>
                          <div className="art-m">
                            <div className="art-ml">Zadnji put</div>
                            <div className="art-mv">{a.zadnji.toLocaleDateString("bs-BA")}</div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* ── KUPCI ── */}
              {tab === "kupci" && (
                <div className="pad">
                  <div className="kpis" style={{ marginBottom: "16px" }}>
                    <div className="kpi">
                      <div className="kpi-l">Kupaca</div>
                      <div className="kpi-v disp">{kupci.length}</div>
                      <div className="kpi-s">jedinstvenih brojeva</div>
                    </div>
                    <div className="kpi hi">
                      <div className="kpi-l">Ponovili</div>
                      <div className="kpi-v disp">{ponovljeni.length}</div>
                      <div className="kpi-s">
                        {kupci.length ? Math.round((ponovljeni.length / kupci.length) * 100) : 0}% svih kupaca
                      </div>
                    </div>
                  </div>

                  <div className="tools">
                    <input
                      className="srch"
                      placeholder="Traži po imenu, broju ili mjestu…"
                      value={pretraga}
                      onChange={(e) => setPretraga(e.target.value)}
                    />
                    <select className="sel" value={sortKupci} onChange={(e) => setSortKupci(e.target.value as any)}>
                      <option value="potroseno">Po potrošnji</option>
                      <option value="narudzbi">Po broju narudžbi</option>
                      <option value="zadnja">Po zadnjoj narudžbi</option>
                    </select>
                    <button className="exp" onClick={izvoziKupce}>⬇ CSV</button>
                  </div>

                  <div className="sect-t" style={{ marginTop: 0 }}>
                    Prikazano {kupciFiltrirani.length}
                  </div>

                  {kupciFiltrirani.length === 0 ? (
                    <div className="prazno">Nema kupaca koji odgovaraju pretrazi.</div>
                  ) : (
                    kupciFiltrirani.map((k) => (
                      <div className={`kup${k.narudzbi > 1 ? " vip" : ""}`} key={k.tel}>
                        <div className="kup-top">
                          <div style={{ minWidth: 0 }}>
                            <div className="kup-n">{k.ime}</div>
                            <div className="kup-t">📞 {k.tel}</div>
                            <div className="kup-a">📍 {k.mjesto}</div>
                          </div>
                          <div className="kup-r">
                            <div className="kup-p disp">{km(k.potroseno)}</div>
                            <div className="kup-pl">KM UKUPNO</div>
                          </div>
                        </div>
                        <div className="kup-foot">
                          <span className={`badge${k.narudzbi > 1 ? " g" : ""}`}>
                            {k.narudzbi}× {k.narudzbi > 1 ? "naručio" : "narudžba"}
                          </span>
                          <span className="badge b">
                            Zadnja: {k.zadnja.toLocaleDateString("bs-BA")}
                          </span>
                          {k.artikli.length > 1 && (
                            <span className="badge">{k.artikli.length} različitih artikala</span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}

        </div>
      </div>
    </>
  );
}