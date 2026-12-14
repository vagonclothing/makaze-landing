"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useSearchParams } from "next/navigation";

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
  }
}

function PageContent() {
  const searchParams = useSearchParams();
  const utmSource   = searchParams.get("utm_source") || null;
  const utmCampaign = searchParams.get("utm_campaign") || null;
  const utmContent  = searchParams.get("utm_content") || null;
  const adId        = searchParams.get("ad_id") || null;

  const [giftPack, setGiftPack] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [success, setSuccess]   = useState(false);
  const [openFaq, setOpenFaq]   = useState<number | null>(null);
  const orderRef = useRef<HTMLElement | null>(null);

  const scrollToOrder = () =>
    orderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const baseTotal = 29.9; // 19.90 + 10 dostava
  const total = useMemo(() => (giftPack ? baseTotal + 5 : baseTotal), [giftPack]);

  const koraci = [
    { br: "1", ic: "📐", n: "Rasprostri preko stakla", t: "Cerada prekrije cijelo vjetrobransko staklo. Jedna veličina odgovara većini automobila." },
    { br: "2", ic: "🪝", n: "Zakači ili uvuci krajeve", t: "Krajeve zakačiš na retrovizore ili ih uvučeš unutra i zatvoriš vrata — drže čvrsto." },
    { br: "3", ic: "🌅", n: "Ujutro samo skini", t: "Led i snijeg ostaju na ceradi. Skineš je, otreseš i voziš. Bez struganja." },
  ];

  const benefits = [
    { ic: "🧊", t: "Nema struganja leda — staklo ispod cerade ostaje čisto i suho" },
    { ic: "⏱️", t: "Ušteda 10–15 minuta svako jutro, baš kad ti se najviše žuri" },
    { ic: "🛡️", t: "Nema grebanja stakla strugalicom ni oštećenja gumica brisača" },
    { ic: "⛽", t: "Ne pališ auto da se odmrzava — ne trošiš gorivo dok stojiš" },
    { ic: "❄️", t: "Snijeg se skine zajedno s ceradom, ne pada ti na haubu" },
    { ic: "☀️", t: "Ljeti radi obrnuto — enterijer ostaje hladniji, volan nije užaren" },
    { ic: "🚗", t: "Univerzalna veličina — odgovara većini auta, SUV-ova i karavana" },
    { ic: "📦", t: "4 komada u setu — za svaki auto u kući" },
  ];

  const faqs = [
    { q: "Koliko komada dobijam?", a: "Dobijate 4 komada u setu za 19,90 KM. To je svega 4,98 KM po komadu — jedan za vas, ostali za drugi auto u kući, roditelje ili kao poklon." },
    { q: "Da li odgovara mom autu?", a: "Univerzalna je veličina i odgovara većini automobila, SUV vozila i karavana. Prekriva cijelo vjetrobransko staklo." },
    { q: "Kako se pričvršćuje?", a: "Na dva načina — krajeve zakačite na bočne retrovizore ili ih jednostavno uvučete u auto i zatvorite vrata. Oba načina drže ceradu na mjestu." },
    { q: "Hoće li je vjetar oduvati?", a: "Ne ako su krajevi uvučeni u vrata ili zakačeni na retrovizore. Tako je cerada fiksirana s obje strane i ostaje na mjestu." },
    { q: "Može li se koristiti i ljeti?", a: "Da. Zimi štiti od leda i snijega, a ljeti odbija sunce pa enterijer ostaje osjetno hladniji i volan nije užaren." },
    { q: "Kako se čisti?", a: "Otresete snijeg i led, a po potrebi obrišete vlažnom krpom i ostavite da se osuši. Spakuje se u malu rolnu i stane u gepek." },
    { q: "Kako se plaća?", a: "Plaćanje je pouzećem — platite kuriru tek kada preuzmete paket na svojoj adresi. Nema rizika." },
  ];

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    const form = e.currentTarget;
    const fd   = new FormData(form);

    const order = {
      product_name:  "Zaštita za vjetrobransko staklo — set 4 komada",
      full_name:     String(fd.get("ime") || ""),
      phone:         String(fd.get("telefon") || ""),
      address_place: String(fd.get("adresa") || ""),
      postal_code:   String(fd.get("postanski") || ""),
      gift_pack:     giftPack,
      shipping:      10,
      product_price: 19.9,
      total:         Number(total.toFixed(2)),
      status:        "novo",
      source:        "zastita-stakla",
      utm_source:    utmSource,
      utm_campaign:  utmCampaign,
      utm_content:   utmContent,
      ad_id:         adId,
    };

    if (!order.full_name || !order.phone || !order.address_place || !order.postal_code) {
      alert("Molimo popunite sva polja.");
      setLoading(false);
      return;
    }

    const { error } = await supabase.from("orders").insert(order);
    if (error) { alert("Greška pri slanju. Pokušajte ponovo."); setLoading(false); return; }

    fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_name: order.product_name,
        full_name: order.full_name,
        phone: order.phone,
        address_place: order.address_place,
        total: order.total,
      }),
    }).catch(() => {});

    if (window.fbq) {
      window.fbq("track", "Lead", { content_name: order.product_name, value: order.total, currency: "BAM" });
    }

    form.reset();
    setGiftPack(false);
    setLoading(false);
    setSuccess(true);
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800;900&family=Nunito:wght@400;600;700;800;900&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #eef2f7; }

        .page {
          font-family: 'Nunito', sans-serif;
          background: #eef2f7; color: #0f172a;
          min-height: 100vh; max-width: 480px; margin: 0 auto;
          padding-bottom: 82px; overflow-x: hidden;
        }
        .disp { font-family: 'Outfit', sans-serif; letter-spacing: -.03em; }

        .topbar {
          background: #0c1c30; color: #7dd3fc; text-align: center;
          padding: 10px 16px; font-size: 12.5px; font-weight: 800;
        }

        /* ── SET BANNER ── */
        .setbar {
          background: linear-gradient(100deg, #dc2626, #b91c1c);
          padding: 14px 16px;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
        }
        .setbar-t { font-size: 21px; font-weight: 900; color: #fff; line-height: 1; }
        .setbar-s { font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,0.75); margin-top: 4px; }
        .setbar-p {
          background: #fff; color: #dc2626; font-size: 16px; font-weight: 900;
          padding: 9px 14px; border-radius: 10px; white-space: nowrap; line-height: 1;
          text-align: center;
        }
        .setbar-p small { display: block; font-size: 8.5px; font-weight: 800; margin-top: 3px; letter-spacing: .04em; }

        /* ── HERO ── */
        .hero {
          background:
            radial-gradient(900px 340px at 50% -8%, rgba(125,211,252,0.22), transparent 70%),
            linear-gradient(180deg, #0c1c30 0%, #122c47 72%, #15354f 100%);
          padding: 26px 16px 30px; position: relative; overflow: hidden;
        }
        .hero::after {
          content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 26px;
          background: linear-gradient(180deg, transparent, rgba(238,242,247,0.25));
          pointer-events: none;
        }
        .hero-in { position: relative; z-index: 1; }
        .hero-badge {
          display: inline-flex; align-items: center; gap: 6px;
          background: rgba(125,211,252,0.12); border: 1px solid rgba(125,211,252,0.32);
          color: #bae6fd; font-size: 11.5px; font-weight: 800;
          padding: 6px 12px; border-radius: 50px; margin-bottom: 15px;
        }
        .hero h1 {
          font-size: 34px; font-weight: 900; line-height: 1.08;
          color: #fff; margin-bottom: 11px;
        }
        .hero h1 em {
          font-style: normal;
          background: linear-gradient(100deg, #7dd3fc, #e0f2fe);
          -webkit-background-clip: text; background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .hero-sub { font-size: 14.5px; color: #a7bdd4; line-height: 1.62; margin-bottom: 18px; }

        .hero-img {
          width: 100%; border-radius: 16px; overflow: hidden;
          border: 2px solid rgba(125,211,252,0.35); position: relative;
          margin-bottom: 16px; background: #0f2238;
          box-shadow: 0 18px 46px rgba(0,0,0,0.42);
        }
        .hero-img img { width: 100%; display: block; }
        .hero-img-b {
          position: absolute; top: 11px; left: 11px;
          background: #dc2626; color: #fff; font-size: 12.5px; font-weight: 900;
          padding: 5px 11px; border-radius: 8px;
        }
        .hero-img-p {
          position: absolute; top: 11px; right: 11px;
          background: #16a34a; color: #fff; font-size: 14.5px; font-weight: 900;
          padding: 5px 11px; border-radius: 8px;
        }

        /* 4 komada */
        .quad {
          background: rgba(125,211,252,0.07); border: 2px dashed rgba(125,211,252,0.35);
          border-radius: 14px; padding: 14px; margin-bottom: 16px; text-align: center;
        }
        .quad-row { display: flex; align-items: center; justify-content: center; gap: 7px; margin-bottom: 9px; }
        .quad-i { font-size: 26px; }
        .quad-t { font-size: 15.5px; font-weight: 900; color: #e0f2fe; }
        .quad-s { font-size: 12px; font-weight: 700; color: #7dd3fc; margin-top: 3px; }

        .price-row { display: flex; align-items: baseline; gap: 10px; margin-bottom: 15px; flex-wrap: wrap; }
        .price-v { font-size: 40px; font-weight: 900; color: #4ade80; line-height: 1; }
        .price-tag {
          background: rgba(74,222,128,0.12); border: 1px solid rgba(74,222,128,0.3);
          color: #86efac; font-size: 11.5px; font-weight: 800;
          padding: 5px 11px; border-radius: 50px;
        }

        .cta {
          width: 100%; padding: 18px; background: #dc2626; color: #fff;
          font-family: 'Nunito', sans-serif; font-size: 18px; font-weight: 900;
          border: none; border-radius: 13px; cursor: pointer;
          transition: background .15s, transform .15s;
          box-shadow: 0 10px 28px rgba(220,38,38,0.4);
        }
        .cta:hover { background: #b91c1c; transform: translateY(-1px); }

        .trust { display: flex; justify-content: center; gap: 14px; margin-top: 13px; flex-wrap: wrap; }
        .trust span { font-size: 11.5px; font-weight: 700; color: #8fa8c2; }

        /* ── PROBLEM ── */
        .prob { background: #0c1c30; padding: 24px 16px; text-align: center; }
        .prob-ic { font-size: 34px; margin-bottom: 9px; }
        .prob-t { font-size: 18px; font-weight: 900; color: #fff; line-height: 1.26; margin-bottom: 8px; }
        .prob-s { font-size: 13.5px; color: #8fa8c2; line-height: 1.62; }

        /* ── SECTIONS ── */
        .sec { background: #fff; margin-top: 8px; padding: 26px 16px; }
        .sec.tint { background: #f6f9fc; }
        .sec-t { font-size: 22px; font-weight: 900; color: #0f172a; margin-bottom: 15px; line-height: 1.22; }

        /* ── VS ── */
        .vs { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .vs-c { border-radius: 14px; padding: 16px 13px; text-align: center; }
        .vs-bad { background: #fef2f2; border: 2px solid #fecaca; }
        .vs-good { background: #ecfdf5; border: 2px solid #16a34a; }
        .vs-ic { font-size: 30px; }
        .vs-h { font-size: 13px; font-weight: 900; margin-top: 7px; letter-spacing: .02em; }
        .vs-bad .vs-h { color: #dc2626; }
        .vs-good .vs-h { color: #15803d; }
        .vs-li { font-size: 11.5px; font-weight: 700; line-height: 1.75; margin-top: 8px; }
        .vs-bad .vs-li { color: #991b1b; }
        .vs-good .vs-li { color: #166534; }

        /* ── KORACI ── */
        .kor-l { display: flex; flex-direction: column; gap: 10px; }
        .kor {
          background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px;
          padding: 15px; display: flex; gap: 13px; align-items: flex-start;
        }
        .kor-br {
          width: 36px; height: 36px; border-radius: 11px; flex-shrink: 0;
          background: #0c1c30; color: #7dd3fc;
          display: flex; align-items: center; justify-content: center;
          font-size: 15px; font-weight: 900;
        }
        .kor-n { font-size: 14.5px; font-weight: 900; color: #0f172a; }
        .kor-t { font-size: 12.5px; color: #64748b; line-height: 1.55; margin-top: 4px; }

        /* ── UŠTEDA ── */
        .usteda {
          background: linear-gradient(165deg, #122c47, #0c1c30);
          border-radius: 18px; padding: 24px 18px; text-align: center;
        }
        .us-lbl {
          font-size: 11px; font-weight: 800; color: #7dd3fc;
          text-transform: uppercase; letter-spacing: .12em; margin-bottom: 14px;
        }
        .us-row { display: flex; align-items: center; justify-content: center; gap: 14px; }
        .us-box { }
        .us-v { font-size: 34px; font-weight: 900; line-height: 1; }
        .us-k { font-size: 11px; font-weight: 800; color: #8fa8c2; margin-top: 5px; }
        .us-arrow { font-size: 22px; color: #7dd3fc; }
        .us-note {
          margin-top: 16px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.1);
          font-size: 13px; font-weight: 700; color: #a7bdd4; line-height: 1.55;
        }
        .us-note b { color: #7dd3fc; }

        /* ── BENEFITI ── */
        .ben-l { display: flex; flex-direction: column; gap: 9px; }
        .ben {
          display: flex; align-items: center; gap: 12px; padding: 12px 14px;
          background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;
          font-size: 13.5px; font-weight: 700; color: #0f172a; line-height: 1.45;
        }
        .ben-ic { font-size: 20px; flex-shrink: 0; }

        /* ── LJETO ── */
        .ljeto {
          background: linear-gradient(135deg, #fff7ed, #ffedd5);
          border: 2px solid #fdba74; border-radius: 16px; padding: 20px 17px;
        }
        .lj-h { font-size: 17px; font-weight: 900; color: #9a3412; line-height: 1.3; margin-bottom: 8px; }
        .lj-t { font-size: 13.5px; color: #9a5528; line-height: 1.62; }

        /* ── MID CTA ── */
        .midcta { padding: 0 16px; margin-top: 8px; }
        .midcta-box {
          background: #fff; border: 2px solid #dc2626; border-radius: 16px;
          padding: 18px 16px; text-align: center;
        }
        .midcta-t { font-size: 16px; font-weight: 900; color: #0f172a; margin-bottom: 4px; }
        .midcta-s { font-size: 12.5px; font-weight: 700; color: #64748b; margin-bottom: 13px; }

        /* ── URGENCY ── */
        .urg {
          background: #fef2f2; border: 2px solid #fecaca; border-radius: 13px;
          padding: 15px 16px; text-align: center; margin-top: 8px;
        }
        .urg-t { font-size: 16px; font-weight: 900; color: #dc2626; margin-bottom: 4px; }
        .urg-s { font-size: 13px; font-weight: 600; color: #475569; }

        /* ── FAQ ── */
        .faq {
          border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;
          margin-bottom: 8px; background: #fff;
        }
        .faq-q {
          display: flex; justify-content: space-between; align-items: center;
          padding: 15px 16px; cursor: pointer; user-select: none; gap: 10px;
        }
        .faq-qt { font-size: 13.5px; font-weight: 800; color: #0f172a; line-height: 1.35; }
        .faq-ic {
          width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
          background: #e0f2fe; border: 1px solid #bae6fd;
          display: flex; align-items: center; justify-content: center;
          font-size: 15px; font-weight: 700; color: #0369a1; transition: transform .2s;
        }
        .faq.open .faq-ic { transform: rotate(45deg); }
        .faq-a {
          font-size: 12.5px; color: #64748b; line-height: 1.7;
          max-height: 0; overflow: hidden; padding: 0 16px;
          transition: max-height .3s ease, padding .3s ease;
        }
        .faq.open .faq-a { max-height: 240px; padding: 0 16px 15px; }

        /* ── FORMA ── */
        .form-s {
          background: #fff; margin-top: 8px; padding: 26px 16px 32px;
          border-top: 4px solid #dc2626;
        }
        .fh { text-align: center; margin-bottom: 20px; }
        .fh-b {
          display: inline-block; background: #dc2626; color: #fff;
          font-size: 11.5px; font-weight: 800; padding: 5px 14px;
          border-radius: 50px; margin-bottom: 11px;
        }
        .fh-t { font-size: 25px; font-weight: 900; color: #0f172a; margin-bottom: 5px; }
        .fh-s { font-size: 13px; color: #64748b; font-weight: 600; }

        .inp {
          width: 100%; background: #f8fafc; border: 2px solid #e2e8f0;
          border-radius: 11px; padding: 14px 15px;
          font-family: 'Nunito', sans-serif; font-size: 15px; font-weight: 600;
          color: #0f172a; transition: border-color .2s, background .2s; outline: none;
        }
        .inp::placeholder { color: #94a3b8; font-weight: 600; }
        .inp:focus { border-color: #0ea5e9; background: #fff; }

        .gift {
          display: flex; align-items: flex-start; gap: 12px;
          background: #f8fafc; border: 2px solid #e2e8f0; border-radius: 11px;
          padding: 14px; cursor: pointer; transition: border-color .2s, background .2s;
        }
        .gift.on { border-color: #0ea5e9; background: #f0f9ff; }
        .gift input { accent-color: #0ea5e9; width: 18px; height: 18px; margin-top: 1px; flex-shrink: 0; }
        .gift-t { font-size: 14px; font-weight: 800; color: #0f172a; }
        .gift-s { font-size: 12px; font-weight: 600; color: #64748b; margin-top: 2px; }

        .sum { background: #f8fafc; border: 2px solid #e2e8f0; border-radius: 13px; padding: 16px; }
        .sum-r {
          display: flex; justify-content: space-between;
          font-size: 14px; font-weight: 600; color: #475569; padding: 4px 0;
        }
        .sum-tot {
          display: flex; justify-content: space-between; align-items: center;
          margin-top: 10px; padding-top: 12px; border-top: 2px solid #e2e8f0;
        }
        .sum-l { font-size: 18px; font-weight: 900; color: #0f172a; }
        .sum-v { font-size: 26px; font-weight: 900; color: #16a34a; }

        .submit {
          width: 100%; padding: 18px; background: #dc2626; color: #fff;
          font-family: 'Nunito', sans-serif; font-size: 19px; font-weight: 900;
          border: none; border-radius: 13px; cursor: pointer;
          transition: background .15s, transform .15s;
          box-shadow: 0 8px 24px rgba(220,38,38,0.3);
        }
        .submit:hover:not(:disabled) { background: #b91c1c; transform: translateY(-1px); }
        .submit:disabled { opacity: .62; cursor: not-allowed; }
        .fnote { text-align: center; font-size: 12px; font-weight: 600; color: #94a3b8; margin-top: 10px; }

        @keyframes pop { from { transform: scale(.85); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        .ok { text-align: center; padding: 42px 16px; animation: pop .4s ease both; }
        .ok-i { font-size: 62px; margin-bottom: 15px; }
        .ok-t { font-size: 26px; font-weight: 900; color: #16a34a; margin-bottom: 8px; }
        .ok-s { font-size: 15px; font-weight: 600; color: #475569; line-height: 1.6; }

        /* ── STICKY ── */
        .sticky {
          position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
          width: 100%; max-width: 480px; z-index: 90;
          background: rgba(255,255,255,0.97); backdrop-filter: blur(10px);
          border-top: 1px solid #e2e8f0;
          padding: 10px 15px calc(10px + env(safe-area-inset-bottom, 0px));
          display: flex; align-items: center; gap: 11px;
        }
        .st-v { font-size: 19px; font-weight: 900; color: #16a34a; line-height: 1; }
        .st-s { font-size: 10px; font-weight: 800; color: #dc2626; margin-top: 3px; }
        .st-b {
          flex: 1; padding: 14px; background: #dc2626; color: #fff;
          font-family: 'Nunito', sans-serif; font-size: 15px; font-weight: 900;
          border: none; border-radius: 11px; cursor: pointer;
        }

        .footer {
          background: #0c1c30; padding: 20px 16px; text-align: center;
          font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.3);
          margin-top: 8px;
        }
        .footer a { color: rgba(255,255,255,0.3); text-decoration: none; margin: 0 6px; }
        .footer a:hover { color: #fff; }
      `}</style>

      <div className="page">

        <div className="topbar">
          ❄️ Zimska akcija · Plaćanje pouzećem · Dostava 2–4 dana
        </div>

        {/* SET BANNER */}
        <div className="setbar">
          <div>
            <div className="setbar-t disp">4 KOMADA U SETU</div>
            <div className="setbar-s">Svega 4,98 KM po komadu</div>
          </div>
          <div className="setbar-p disp">19,90<small>KM SET</small></div>
        </div>

        {/* HERO */}
        <section className="hero">
          <div className="hero-in">
            <div className="hero-badge">❄️ Zima je stigla — spremi auto</div>

            <h1 className="disp">
              Jutros si strugao led.<br /><em>Sutra ne moraš.</em>
            </h1>

            <p className="hero-sub">
              Navečer prebaciš ceradu preko stakla, ujutro je samo skineš — led i snijeg odu s njom. Staklo ispod je čisto i suho, a ti sjedaš i voziš.
            </p>

            <div className="hero-img">
              <span className="hero-img-b">SET 4 KOM</span>
              <span className="hero-img-p">19,90 KM</span>
              <img src="https://i.imgur.com/6fcK5Am.jpeg" alt="Zaštita za vjetrobransko staklo — set 4 komada" />
            </div>

            <div className="quad">
              <div className="quad-row">
                <span className="quad-i">🚗</span>
                <span className="quad-i">🚗</span>
                <span className="quad-i">🚗</span>
                <span className="quad-i">🚗</span>
              </div>
              <div className="quad-t">U paketu dobijaš 4 komada</div>
              <div className="quad-s">Za svoj auto, drugi u kući, roditelje ili na poklon</div>
            </div>

            <div className="price-row">
              <span className="price-v disp">19,90 KM</span>
              <span className="price-tag">📦 Za sva 4 komada</span>
            </div>

            <button className="cta" onClick={scrollToOrder}>🛒 NARUČI SET OD 4</button>

            <div className="trust">
              <span>✅ Plaćanje pouzećem</span>
              <span>🚚 Dostava 2–4 dana</span>
              <span>🚗 Univerzalna veličina</span>
            </div>
          </div>
        </section>

        {/* PROBLEM */}
        <div className="prob">
          <div className="prob-ic">🥶</div>
          <div className="prob-t disp">Svako jutro ista priča.</div>
          <div className="prob-s">
            Izađeš, staklo zaleđeno. Pališ auto da se odmrzava, grebeš strugalicom, ruke ti se smrzavaju — i sve to dok kasniš na posao. A kroz pola sata moraš opet isto sutra.
          </div>
        </div>

        {/* VS */}
        <section className="sec">
          <div className="sec-t disp">Dva jutra, dvije priče</div>
          <div className="vs">
            <div className="vs-c vs-bad">
              <div className="vs-ic">🧊</div>
              <div className="vs-h">BEZ CERADE</div>
              <div className="vs-li">
                10–15 min struganja<br />
                Smrznute ruke<br />
                Trošiš gorivo<br />
                Grebeš staklo<br />
                Kasniš na posao
              </div>
            </div>
            <div className="vs-c vs-good">
              <div className="vs-ic">✨</div>
              <div className="vs-h">SA CERADOM</div>
              <div className="vs-li">
                Skineš za 20 sek<br />
                Ruke na toplom<br />
                Odmah kreneš<br />
                Staklo netaknuto<br />
                Stigneš na vrijeme
              </div>
            </div>
          </div>
        </section>

        {/* KORACI */}
        <section className="sec tint">
          <div className="sec-t disp">Postavi večeras, zaboravi ujutro</div>
          <div className="kor-l">
            {koraci.map((k) => (
              <div className="kor" key={k.br}>
                <div className="kor-br disp">{k.br}</div>
                <div>
                  <div className="kor-n">{k.ic} {k.n}</div>
                  <div className="kor-t">{k.t}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* UŠTEDA */}
        <section className="sec">
          <div className="usteda">
            <div className="us-lbl">Koliko vremena dobiješ nazad</div>
            <div className="us-row">
              <div className="us-box">
                <div className="us-v disp" style={{ color: "#f87171" }}>10–15</div>
                <div className="us-k">MIN SVAKO JUTRO</div>
              </div>
              <div className="us-arrow">→</div>
              <div className="us-box">
                <div className="us-v disp" style={{ color: "#4ade80" }}>20</div>
                <div className="us-k">SEKUNDI</div>
              </div>
            </div>
            <div className="us-note">
              To je oko <b>sat vremena sedmično</b> koje ti se vraća — i to baš onih jutarnjih minuta kad ti najviše trebaju.
            </div>
          </div>
        </section>

        {/* MID CTA */}
        <div className="midcta">
          <div className="midcta-box">
            <div className="midcta-t disp">Spreman da ti jutra budu lakša?</div>
            <div className="midcta-s">4 komada · 19,90 KM · Plaćaš pri preuzimanju</div>
            <button className="cta" onClick={scrollToOrder}>🛒 NARUČI ODMAH</button>
          </div>
        </div>

        {/* BENEFITI */}
        <section className="sec">
          <div className="sec-t disp">Zašto ti ovo treba</div>
          <div className="ben-l">
            {benefits.map((b) => (
              <div className="ben" key={b.t}>
                <span className="ben-ic">{b.ic}</span>
                <span>{b.t}</span>
              </div>
            ))}
          </div>
        </section>

        {/* LJETO */}
        <section className="sec tint">
          <div className="ljeto">
            <div className="lj-h disp">☀️ Ne služi samo zimi</div>
            <div className="lj-t">
              Kad dođu vrućine okreneš je i koristiš protiv sunca. Auto na parkingu ne postaje pećnica, volan nije užaren, a armatura i sjedišta ne blijede. Jedna stvar, dvije sezone — zato ti se isplati držati je u gepeku cijele godine.
            </div>
          </div>
        </section>

        <div className="urg">
          <div className="urg-t">⏳ Zimske zalihe su ograničene!</div>
          <div className="urg-s">19,90 KM za set od 4 komada vrijedi dok ima zaliha.</div>
        </div>

        {/* FAQ */}
        <section className="sec">
          <div className="sec-t disp">❓ Često postavljana pitanja</div>
          {faqs.map((item, i) => (
            <div
              className={`faq${openFaq === i ? " open" : ""}`}
              key={i}
              onClick={() => setOpenFaq(openFaq === i ? null : i)}
            >
              <div className="faq-q">
                <span className="faq-qt">{item.q}</span>
                <div className="faq-ic">+</div>
              </div>
              <div className="faq-a">{item.a}</div>
            </div>
          ))}
        </section>

        {/* FORMA */}
        <section ref={orderRef} className="form-s">
          {success ? (
            <div className="ok">
              <div className="ok-i">✅</div>
              <div className="ok-t disp">Narudžba primljena!</div>
              <p className="ok-s">
                Hvala! Naš tim će vas uskoro nazvati radi potvrde.<br />
                Dostava za 2–4 radna dana. Plaćate pouzećem.
              </p>
            </div>
          ) : (
            <>
              <div className="fh">
                <div className="fh-b">📦 SET OD 4 KOMADA</div>
                <div className="fh-t disp">Naruči odmah</div>
                <div className="fh-s">Upišite podatke i nazvat ćemo vas radi potvrde</div>
              </div>

              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <input className="inp" name="ime"       autoComplete="off" placeholder="Ime i prezime" />
                <input className="inp" name="telefon"   autoComplete="off" placeholder="Broj telefona" />
                <input className="inp" name="adresa"    autoComplete="off" placeholder="Adresa i mjesto" />
                <input className="inp" name="postanski" autoComplete="off" placeholder="Poštanski broj" />

                <label className={`gift${giftPack ? " on" : ""}`}>
                  <input type="checkbox" checked={giftPack} onChange={(e) => setGiftPack(e.target.checked)} />
                  <div>
                    <div className="gift-t">🎁 Želim poklon paket</div>
                    <div className="gift-s">+5,00 KM (vrijednost do 50,00 KM)</div>
                  </div>
                </label>

                <div className="sum">
                  <div className="sum-r"><span>Zaštita za staklo — set 4 kom</span><span>19,90 KM</span></div>
                  <div className="sum-r"><span>Dostava</span><span>10,00 KM</span></div>
                  {giftPack && (
                    <div className="sum-r" style={{ color: "#0ea5e9", fontWeight: 700 }}>
                      <span>Poklon paket</span><span>5,00 KM</span>
                    </div>
                  )}
                  <div className="sum-tot">
                    <span className="sum-l">UKUPNO</span>
                    <span className="sum-v disp">{total.toFixed(2)} KM</span>
                  </div>
                </div>

                <button type="submit" disabled={loading} className="submit">
                  {loading ? "ŠALJE SE..." : "🛒 NARUČI SET OD 4"}
                </button>
                <div className="fnote">🔒 Plaćanje pouzećem · Platite tek pri preuzimanju</div>
              </form>
            </>
          )}
        </section>

        <footer className="footer">
          © 2026 TV-SHOP ·
          <a href="/privatnost">Privatnost</a> ·
          <a href="/impressum">Impressum</a> ·
          <a href="/uslovi">Uslovi</a>
        </footer>

      </div>

      {!success && (
        <div className="sticky">
          <div>
            <div className="st-v disp">19,90 KM</div>
            <div className="st-s">SET 4 KOM</div>
          </div>
          <button className="st-b" onClick={scrollToOrder}>NARUČI ODMAH</button>
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PageContent />
    </Suspense>
  );
}