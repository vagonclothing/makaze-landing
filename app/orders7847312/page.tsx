"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  novo:        { bg: "bg-gray-100",   text: "text-gray-600",  label: "🕐 Novo" },
  potvrdjena:  { bg: "bg-green-100",  text: "text-green-700", label: "✅ Potvrđena" },
  odgodjena:   { bg: "bg-red-100",    text: "text-red-700",   label: "⏸ Odgođena" },
  otkucano:    { bg: "bg-blue-100",   text: "text-blue-700",  label: "📦 Otkucano" },
};

const CARD_BORDER: Record<string, string> = {
  novo:        "border-gray-200",
  potvrdjena:  "border-green-400",
  odgodjena:   "border-red-400",
  otkucano:    "border-blue-400",
};

const PO_STRANI = 60;

/* Supabase vraća najviše 1000 redova po upitu — bez ovoga
   starije narudžbe tiho nestanu s liste. */
async function fetchAll(): Promise<any[]> {
  const n = 1000;
  let od = 0;
  const sve: any[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("orders").select("*")
      .order("created_at", { ascending: false })
      .range(od, od + n - 1);
    if (error) throw error;
    if (!data || !data.length) break;
    sve.push(...data);
    if (data.length < n) break;
    od += n;
  }
  return sve;
}

/* Poštanski — ostaju samo cifre, bez pozivnog broja države */
function cistaPosta(s: string): string {
  let c = (s || "").replace(/\D/g, "");
  if (c.startsWith("00387")) c = c.slice(5);
  else if (c.startsWith("387") && c.length > 5) c = c.slice(3);
  return c.slice(0, 5);
}

function problemi(o: any): string[] {
  const p: string[] = [];
  if (!(o.full_name || "").trim()) p.push("ime");
  if ((o.phone || "").replace(/\D/g, "").length < 8) p.push("telefon");
  if (!(o.address_place || "").trim()) p.push("adresa");
  if (cistaPosta(o.postal_code).length !== 5) p.push("poštanski");
  return p;
}

export default function OrdersPage() {
  const [orders, setOrders]     = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [filter, setFilter]     = useState("sve");
  const [trazi, setTrazi]       = useState("");
  const [koliko, setKoliko]     = useState(PO_STRANI);
  const [greska, setGreska]     = useState<string | null>(null);

  // uređivanje
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft]   = useState<any>({});
  const [cuva, setCuva]     = useState(false);

  useEffect(() => { fetchOrders(); }, []);

  async function fetchOrders() {
    setLoading(true); setGreska(null);
    try {
      setOrders(await fetchAll());
    } catch (e: any) {
      setGreska(e?.message || "Greška pri učitavanju.");
    }
    setLoading(false);
  }

  async function updateStatus(id: string, status: string) {
    setUpdating(id);
    const updateData: Record<string, any> = { status };
    if (status === "potvrdjena") updateData.confirmed_at = new Date().toISOString();

    const { error } = await supabase.from("orders").update(updateData).eq("id", id);
    if (!error) {
      setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...updateData } : o)));
    } else setGreska(error.message);
    setUpdating(null);
  }

  function pocniEdit(o: any) {
    setEditId(o.id);
    setGreska(null);
    setDraft({
      full_name: o.full_name || "",
      phone: o.phone || "",
      address_place: o.address_place || "",
      postal_code: o.postal_code || "",
      total: o.total ?? 0,
      gift_pack: !!o.gift_pack,
    });
  }

  /* Snima izmjene. Ako je potvrdi=true, odmah prebacuje u "potvrđena"
     — jedan klik umjesto dva dok si na telefonu. */
  async function sacuvaj(id: string, potvrdi: boolean) {
    setCuva(true); setGreska(null);
    const podaci: Record<string, any> = {
      full_name: String(draft.full_name || "").trim(),
      phone: String(draft.phone || "").trim(),
      address_place: String(draft.address_place || "").trim(),
      postal_code: cistaPosta(draft.postal_code),
      total: Number(draft.total) || 0,
      gift_pack: !!draft.gift_pack,
    };
    if (potvrdi) {
      podaci.status = "potvrdjena";
      podaci.confirmed_at = new Date().toISOString();
    }
    const { error } = await supabase.from("orders").update(podaci).eq("id", id);
    if (!error) {
      setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...podaci } : o)));
      setEditId(null);
    } else setGreska(error.message);
    setCuva(false);
  }

  const FILTERS = ["sve", "novo", "potvrdjena", "otkucano", "odgodjena"];

  const filtered = useMemo(() => {
    let l = filter === "sve" ? orders : orders.filter((o) => (o.status || "novo") === filter);
    const q = trazi.trim().toLowerCase();
    if (q) {
      const qc = q.replace(/\D/g, "");
      l = l.filter((o) =>
        (o.full_name || "").toLowerCase().includes(q) ||
        (o.address_place || "").toLowerCase().includes(q) ||
        (qc && (o.phone || "").replace(/\D/g, "").includes(qc)) ||
        (o.product_name || "").toLowerCase().includes(q));
    }
    return l;
  }, [orders, filter, trazi]);

  useEffect(() => { setKoliko(PO_STRANI); }, [filter, trazi]);

  const counts: Record<string, number> = { sve: orders.length };
  FILTERS.slice(1).forEach((f) => {
    counts[f] = orders.filter((o) => (o.status || "novo") === f).length;
  });

  const zaProvjeru = useMemo(
    () => orders.filter((o) => (o.status || "novo") !== "otkucano" && problemi(o).length > 0).length,
    [orders]);

  const polje = "w-full rounded-lg border-2 border-gray-200 px-3 py-2 text-sm font-semibold text-black outline-none focus:border-blue-500";
  const oznaka = "text-[10px] font-bold uppercase tracking-wide text-gray-400";

  return (
    <div className="min-h-screen bg-gray-100 p-4 text-black">
      <div className="mx-auto max-w-3xl">

        {/* Header */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <h1 className="text-2xl font-black text-black">Narudžbe</h1>
          <div className="flex gap-2">
            <a href="/posta" className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-black hover:bg-gray-50">
              📮 Pošta
            </a>
            <a href="/dashboard" className="rounded-lg bg-black px-4 py-2 text-sm font-bold text-white hover:bg-gray-800">
              📊 Dashboard
            </a>
          </div>
        </div>

        {greska && (
          <div className="mb-3 rounded-lg border-2 border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            ⚠️ {greska}
          </div>
        )}

        {zaProvjeru > 0 && (
          <div className="mb-3 rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
            ⚠️ {zaProvjeru} {zaProvjeru === 1 ? "narudžba ima" : "narudžbi ima"} nepotpune podatke.
            Ispravi ih dok si na telefonu — poslije je kasno.
          </div>
        )}

        {/* Pretraga */}
        <input
          value={trazi}
          onChange={(e) => setTrazi(e.target.value)}
          placeholder="🔍 Traži po imenu, broju telefona, mjestu ili artiklu…"
          className="mb-3 w-full rounded-lg border-2 border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-black outline-none focus:border-black"
        />

        {/* Filter tabs */}
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => {
            const s = STATUS_STYLES[f];
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  filter === f ? "bg-black text-white" : "bg-white text-gray-600 hover:bg-gray-50"
                }`}
              >
                {f === "sve" ? "🗂 Sve" : s?.label} ({counts[f] ?? 0})
              </button>
            );
          })}
        </div>

        {loading && <p className="text-gray-500">Učitavanje...</p>}

        <div className="space-y-3">
          {filtered.slice(0, koliko).map((o) => {
            const status = o.status || "novo";
            const s = STATUS_STYLES[status] ?? STATUS_STYLES.novo;
            const border = CARD_BORDER[status] ?? CARD_BORDER.novo;
            const p = problemi(o);
            const uredjuje = editId === o.id;

            return (
              <div
                key={o.id}
                className={`rounded-xl bg-white p-4 text-black shadow border-2 ${
                  uredjuje ? "border-blue-500 ring-2 ring-blue-100" : border
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm text-gray-500">
                      {new Date(o.created_at).toLocaleString("bs-BA")}
                    </div>
                    {!uredjuje && (
                      <div className="mt-1 text-lg font-bold text-black">
                        {o.full_name || <span className="text-red-500">— bez imena —</span>}
                      </div>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${s.bg} ${s.text}`}>
                    {s.label}
                  </span>
                </div>

                {!uredjuje && p.length > 0 && status !== "otkucano" && (
                  <div className="mt-2 rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800">
                    ⚠️ Provjeri: {p.join(", ")}
                  </div>
                )}

                {uredjuje ? (
                  /* ───── UREĐIVANJE ───── */
                  <div className="mt-3 space-y-3">
                    <div>
                      <label className={oznaka}>Ime i prezime</label>
                      <input className={polje} value={draft.full_name}
                        onChange={(e) => setDraft({ ...draft, full_name: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={oznaka}>Telefon</label>
                        <input className={polje} value={draft.phone} inputMode="tel"
                          onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
                      </div>
                      <div>
                        <label className={oznaka}>Poštanski broj</label>
                        <input
                          className={`${polje} ${cistaPosta(draft.postal_code).length !== 5 ? "border-red-400" : ""}`}
                          value={draft.postal_code} inputMode="numeric"
                          onChange={(e) => setDraft({ ...draft, postal_code: cistaPosta(e.target.value) })} />
                      </div>
                    </div>
                    <div>
                      <label className={oznaka}>Adresa i mjesto</label>
                      <input className={polje} value={draft.address_place}
                        onChange={(e) => setDraft({ ...draft, address_place: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3 items-end">
                      <div>
                        <label className={oznaka}>Ukupno (KM)</label>
                        <input className={polje} type="number" step="0.01" value={draft.total}
                          onChange={(e) => setDraft({ ...draft, total: e.target.value })} />
                      </div>
                      <label className="flex items-center gap-2 rounded-lg border-2 border-gray-200 px-3 py-2 cursor-pointer select-none">
                        <input type="checkbox" className="h-4 w-4 accent-green-600"
                          checked={draft.gift_pack}
                          onChange={(e) => setDraft({ ...draft, gift_pack: e.target.checked })} />
                        <span className="text-sm font-bold text-black">🎁 Poklon paket</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        onClick={() => sacuvaj(o.id, false)} disabled={cuva}
                        className="rounded-lg bg-black py-2.5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-40"
                      >
                        {cuva ? "Snimam…" : "💾 Sačuvaj"}
                      </button>
                      <button
                        onClick={() => sacuvaj(o.id, true)} disabled={cuva}
                        className="rounded-lg bg-green-500 py-2.5 text-sm font-bold text-white hover:bg-green-600 disabled:opacity-40"
                      >
                        {cuva ? "…" : "✅ Sačuvaj i potvrdi"}
                      </button>
                    </div>
                    <button
                      onClick={() => setEditId(null)} disabled={cuva}
                      className="w-full rounded-lg bg-gray-100 py-2 text-sm font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40"
                    >
                      Odustani
                    </button>
                  </div>
                ) : (
                  /* ───── PRIKAZ ───── */
                  <>
                    <div className="mt-2 text-black">
                      📞 <a href={`tel:${(o.phone || "").replace(/\s/g, "")}`}
                            className="font-semibold text-blue-600 underline">{o.phone}</a>
                    </div>
                    <div className="text-black">📍 {o.address_place}</div>
                    <div className="text-black">📮 {o.postal_code}</div>

                    {o.product_name && (
                      <div className="mt-2 font-semibold text-black">🛒 {o.product_name}</div>
                    )}
                    {o.source && <div className="text-sm text-gray-500">🔗 {o.source}</div>}

                    {(o.utm_campaign || o.ad_id) && (
                      <div className="mt-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2">
                        <div className="text-xs font-bold text-blue-700 uppercase tracking-wide mb-1">
                          📣 Facebook oglas
                        </div>
                        {o.utm_campaign && (
                          <div className="text-xs text-blue-900">
                            <span className="font-semibold">Kampanja:</span> {o.utm_campaign}
                          </div>
                        )}
                        {o.utm_content && (
                          <div className="text-xs text-blue-900">
                            <span className="font-semibold">Oglas:</span> {o.utm_content}
                          </div>
                        )}
                        {o.ad_id && <div className="text-xs text-blue-500 mt-0.5">ID: {o.ad_id}</div>}
                      </div>
                    )}

                    <div className="mt-2 font-bold text-black">💰 {o.total} KM</div>
                    {o.gift_pack && (
                      <div className="mt-1 font-bold text-green-700">🎁 Poklon paket</div>
                    )}

                    <button
                      onClick={() => pocniEdit(o)}
                      className="mt-3 w-full rounded-lg border-2 border-gray-300 bg-white py-2.5 text-sm font-bold text-gray-700 transition hover:border-black hover:text-black"
                    >
                      ✏️ Uredi podatke
                    </button>

                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button
                        onClick={() => updateStatus(o.id, "potvrdjena")}
                        disabled={status === "potvrdjena" || updating === o.id}
                        className="rounded-lg bg-green-500 py-2.5 text-sm font-bold text-white transition hover:bg-green-600 disabled:opacity-40"
                      >
                        ✅ Potvrdi
                      </button>
                      <button
                        onClick={() => updateStatus(o.id, "otkucano")}
                        disabled={status === "otkucano" || updating === o.id}
                        className="rounded-lg bg-blue-500 py-2.5 text-sm font-bold text-white transition hover:bg-blue-600 disabled:opacity-40"
                      >
                        📦 Otkucaj
                      </button>
                      <button
                        onClick={() => updateStatus(o.id, "odgodjena")}
                        disabled={status === "odgodjena" || updating === o.id}
                        className="rounded-lg bg-red-500 py-2.5 text-sm font-bold text-white transition hover:bg-red-600 disabled:opacity-40"
                      >
                        ⏸ Odgodi
                      </button>
                      <button
                        onClick={() => updateStatus(o.id, "novo")}
                        disabled={status === "novo" || updating === o.id}
                        className="rounded-lg bg-gray-200 py-2.5 text-sm font-bold text-gray-700 transition hover:bg-gray-300 disabled:opacity-40"
                      >
                        🔄 Resetuj
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {!loading && filtered.length === 0 && (
            <div className="rounded-xl bg-white p-8 text-center text-gray-400 font-semibold">
              {trazi ? "Ništa ne odgovara pretrazi." : "Nema narudžbi u ovoj kategoriji."}
            </div>
          )}

          {filtered.length > koliko && (
            <button
              onClick={() => setKoliko((k) => k + PO_STRANI)}
              className="w-full rounded-xl bg-white py-3 text-sm font-bold text-gray-700 shadow hover:bg-gray-50"
            >
              Prikaži još ({filtered.length - koliko} preostalo)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}