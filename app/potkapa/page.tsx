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

  const zone = [
    { ic: "🧠", n: "Glava", t: "Potpuno prekrivena — uši i potiljak na toplom" },
    { ic: "😮‍💨", n: "Lice", t: "Obrazi, nos i brada zaštićeni od vjetra" },
    { ic: "🧣", n: "Vrat", t: "Produženi dio ulazi pod jaknu, nema propuha" },
  ];

  const upotreba = [
    { ic: "⛷️", n: "Skijanje", o: "Pod kacigom ili samostalno" },
    { ic: "🚴", n: "Biciklo", o: "Vjetar više ne sječe lice" },
    { ic: "🏗️", n: "Posao napolju", o: "Gradilište, teren, dostava" },
    { ic: "🏍️", n: "Motor", o: "Ispod kacige, bez stezanja" },
    { ic: "🐕", n: "Šetnja", o: "Jutarnje i večernje hladnoće" },
    { ic: "🎣", n: "Lov i ribolov", o: "Sati na hladnom bez drhtanja" },
  ];

  const benefits = [
    { ic: "🌬️", t: "Otvori na maski — dišeš normalno, nema gušenja pod tkaninom" },
    { ic: "👓", t: "Manje maglenja naočala jer dah izlazi kroz otvore, a ne gore" },
    { ic: "🔥", t: "Grije tri zone odjednom — glavu, lice i vrat" },
    { ic: "🧵", t: "Rastezljiv materijal — prianja uz lice, ne spada i ne steže" },
    { ic: "🪖", t: "Tanka je taman toliko da stane pod kacigu ili kapuljaču" },
    { ic: "🔄", t: "Nosi se na više načina — kao potkapa, maska ili samo oko vrata" },
    { ic: "👕", t: "Univerzalna veličina — odgovara i muškarcima i ženama" },
    { ic: "📦", t: "4 komada u setu — za cijelu porodicu ili rezerva u svakoj jakni" },
  ];

  const faqs = [
    { q: "Koliko komada dobijam?", a: "Dobijate 4 komada u setu za 19,90 KM. To je 4,98 KM po komadu — jedan sebi, ostali ukućanima ili kao rezerva u autu i radnoj jakni." },
    { q: "Mogu li normalno disati?", a: "Da. Maska ima otvore na predjelu usta i nosa, pa zrak prolazi slobodno. To je glavna razlika u odnosu na obične potkape pod kojima se guši." },
    { q: "Hoće li mi se magliti naočale?", a: "Otvori usmjeravaju dah naprijed umjesto prema gore, što znatno smanjuje maglenje. Zato je pogodna za skijanje i vožnju bicikla s naočalama." },
    { q: "Da li odgovara svima?", a: "Univerzalna je veličina od rastezljivog materijala — prilagođava se obliku glave i odgovara i muškarcima i ženama." },
    { q: "Može li se nositi pod kacigu?", a: "Da. Dovoljno je tanka da stane pod skijašku ili motociklističku kacigu, a da ne steže glavu." },
    { q: "Kako se pere?", a: "Ručno u mlakoj vodi ili u mašini na programu za osjetljivo rublje. Suši se na zraku i zadržava oblik." },
    { q: "Kako se plaća?", a: "Plaćanje je pouzećem — platite kuriru tek kada preuzmete paket na svojoj adresi. Nema rizika." },
  ];

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    const form = e.currentTarget;
    const fd   = new FormData(form);

    const order = {
      product_name:  "Zimska potkapa sa maskom — set 4 komada",
      full_name:     String(fd.get("ime") || ""),
      phone:         String(fd.get("telefon") || ""),
      address_place: String(fd.get("adresa") || ""),
      postal_code:   String(fd.get("postanski") || ""),
      gift_pack:     giftPack,
      shipping:      10,
      product_price: 19.9,
      total:         Number(total.toFixed(2)),
      status:        "novo",
      source:        "potkapa",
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
        body { background: #f0f1f4; }

        .page {
          font-family: 'Nunito', sans-serif;
          background: #f0f1f4; color: #16181d;
          min-height: 100vh; max-width: 480px; margin: 0 auto;
          padding-bottom: 82px; overflow-x: hidden;
        }
        .disp { font-family: 'Outfit', sans-serif; letter-spacing: -.03em; }

        .topbar {
          background: #16181d; color: #fbbf24; text-align: center;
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
            radial-gradient(760px 320px at 50% -6%, rgba(251,191,36,0.16), transparent 68%),
            linear-gradient(180deg, #16181d 0%, #22262f 74%, #2a2f39 100%);
          padding: 26px 16px 30px; position: relative; overflow: hidden;
        }
        .hero-in { position: relative; z-index: 1; }
        .hero-badge {
          display: inline-flex; align-items: center; gap: 6px;
          background: rgba(251,191,36,0.1); border: 1px solid rgba(251,191,36,0.32);
          color: #fcd34d; font-size: 11.5px; font-weight: 800;
          padding: 6px 12px; border-radius: 50px; margin-bottom: 15px;
        }
        .hero h1 {
          font-size: 34px; font-weight: 900; line-height: 1.08;
          color: #fff; margin-bottom: 11px;
        }
        .hero h1 em {
          font-style: normal;
          background: linear-gradient(100deg, #fbbf24, #fde68a);
          -webkit-background-clip: text; background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .hero-sub { font-size: 14.5px; color: #a9afbc; line-height: 1.62; margin-bottom: 18px; }

        .hero-img {
          width: 100%; border-radius: 16px; overflow: hidden;
          border: 2px solid rgba(251,191,36,0.3); position: relative;
          margin-bottom: 16px; background: #1c1f26;
          box-shadow: 0 18px 46px rgba(0,0,0,0.45);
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

        .quad {
          background: rgba(251,191,36,0.06); border: 2px dashed rgba(251,191,36,0.32);
          border-radius: 14px; padding: 14px; margin-bottom: 16px; text-align: center;
        }
        .quad-row { display: flex; align-items: center; justify-content: center; gap: 7px; margin-bottom: 9px; }
        .quad-i { font-size: 26px; }
        .quad-t { font-size: 15.5px; font-weight: 900; color: #fde68a; }
        .quad-s { font-size: 12px; font-weight: 700; color: #fbbf24; margin-top: 3px; }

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
        .trust span { font-size: 11.5px; font-weight: 700; color: #9aa1af; }

        /* ── PROBLEM ── */
        .prob { background: #16181d; padding: 24px 16px; text-align: center; }
        .prob-ic { font-size: 34px; margin-bottom: 9px; }
        .prob-t { font-size: 18px; font-weight: 900; color: #fff; line-height: 1.26; margin-bottom: 8px; }
        .prob-s { font-size: 13.5px; color: #9aa1af; line-height: 1.62; }

        /* ── SECTIONS ── */
        .sec { background: #fff; margin-top: 8px; padding: 26px 16px; }
        .sec.tint { background: #f7f8fa; }
        .sec-t { font-size: 22px; font-weight: 900; color: #16181d; margin-bottom: 15px; line-height: 1.22; }
        .sec-p { font-size: 14px; color: #5f6672; line-height: 1.65; margin-bottom: 16px; }

        /* ── OTVORI HIGHLIGHT ── */
        .otv {
          background: #fffbeb; border: 2px solid #fcd34d; border-radius: 14px;
          padding: 15px 16px; display: flex; gap: 13px; align-items: center;
          margin-bottom: 16px;
        }
        .otv-ic { font-size: 30px; flex-shrink: 0; }
        .otv-t { font-size: 14.5px; font-weight: 900; color: #92400e; line-height: 1.3; }
        .otv-s { font-size: 12.5px; font-weight: 600; color: #a16207; margin-top: 4px; line-height: 1.5; }

        /* ── ZONE ── */
        .zone-l { display: flex; flex-direction: column; gap: 9px; }
        .zone {
          background: #f7f8fa; border: 1px solid #e3e6ea; border-radius: 13px;
          padding: 14px; display: flex; gap: 13px; align-items: center;
        }
        .zone-ic {
          width: 42px; height: 42px; border-radius: 12px; flex-shrink: 0;
          background: #fffbeb; border: 1px solid #fde68a;
          display: flex; align-items: center; justify-content: center; font-size: 21px;
        }
        .zone-n { font-size: 15px; font-weight: 900; color: #16181d; }
        .zone-t { font-size: 12.5px; color: #6b7280; line-height: 1.5; margin-top: 3px; }

        /* ── SLIKA NA OSOBI ── */
        .worn {
          width: 100%; border-radius: 16px; overflow: hidden;
          border: 2px solid #e3e6ea; background: #f7f8fa;
          position: relative; box-shadow: 0 10px 28px rgba(22,24,29,0.1);
        }
        .worn img { width: 100%; display: block; }
        .worn-lbl {
          position: absolute; bottom: 11px; left: 11px;
          background: rgba(22,24,29,0.88); color: #fbbf24;
          font-size: 11.5px; font-weight: 800; padding: 6px 12px; border-radius: 8px;
        }

        /* ── UPOTREBA ── */
        .up-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
        .up {
          background: #f7f8fa; border: 1px solid #e3e6ea; border-radius: 12px;
          padding: 14px 12px; text-align: center;
        }
        .up-ic { font-size: 25px; }
        .up-n { font-size: 13px; font-weight: 900; color: #16181d; margin-top: 6px; }
        .up-o { font-size: 10.5px; font-weight: 600; color: #9aa1af; margin-top: 3px; line-height: 1.4; }

        /* ── BENEFITI ── */
        .ben-l { display: flex; flex-direction: column; gap: 9px; }
        .ben {
          display: flex; align-items: center; gap: 12px; padding: 12px 14px;
          background: #f7f8fa; border: 1px solid #e3e6ea; border-radius: 12px;
          font-size: 13.5px; font-weight: 700; color: #16181d; line-height: 1.45;
        }
        .ben-ic { font-size: 20px; flex-shrink: 0; }

        /* ── MID CTA ── */
        .midcta { padding: 0 16px; margin-top: 8px; }
        .midcta-box {
          background: #fff; border: 2px solid #dc2626; border-radius: 16px;
          padding: 18px 16px; text-align: center;
        }
        .midcta-t { font-size: 16px; font-weight: 900; color: #16181d; margin-bottom: 4px; }
        .midcta-s { font-size: 12.5px; font-weight: 700; color: #6b7280; margin-bottom: 13px; }

        /* ── URGENCY ── */
        .urg {
          background: #fef2f2; border: 2px solid #fecaca; border-radius: 13px;
          padding: 15px 16px; text-align: center; margin-top: 8px;
        }
        .urg-t { font-size: 16px; font-weight: 900; color: #dc2626; margin-bottom: 4px; }
        .urg-s { font-size: 13px; font-weight: 600; color: #4b5563; }

        /* ── FAQ ── */
        .faq {
          border: 1px solid #e3e6ea; border-radius: 12px; overflow: hidden;
          margin-bottom: 8px; background: #fff;
        }
        .faq-q {
          display: flex; justify-content: space-between; align-items: center;
          padding: 15px 16px; cursor: pointer; user-select: none; gap: 10px;
        }
        .faq-qt { font-size: 13.5px; font-weight: 800; color: #16181d; line-height: 1.35; }
        .faq-ic {
          width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
          background: #fffbeb; border: 1px solid #fde68a;
          display: flex; align-items: center; justify-content: center;
          font-size: 15px; font-weight: 700; color: #b45309; transition: transform .2s;
        }
        .faq.open .faq-ic { transform: rotate(45deg); }
        .faq-a {
          font-size: 12.5px; color: #6b7280; line-height: 1.7;
          max-height: 0; overflow: hidden; padding: 0 16px;
          transition: max-height .3s ease, padding .3s ease;
        }
        .faq.open .faq-a { max-height: 260px; padding: 0 16px 15px; }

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
        .fh-t { font-size: 25px; font-weight: 900; color: #16181d; margin-bottom: 5px; }
        .fh-s { font-size: 13px; color: #6b7280; font-weight: 600; }

        .inp {
          width: 100%; background: #f7f8fa; border: 2px solid #e3e6ea;
          border-radius: 11px; padding: 14px 15px;
          font-family: 'Nunito', sans-serif; font-size: 15px; font-weight: 600;
          color: #16181d; transition: border-color .2s, background .2s; outline: none;
        }
        .inp::placeholder { color: #9aa1af; font-weight: 600; }
        .inp:focus { border-color: #f59e0b; background: #fff; }

        .gift {
          display: flex; align-items: flex-start; gap: 12px;
          background: #f7f8fa; border: 2px solid #e3e6ea; border-radius: 11px;
          padding: 14px; cursor: pointer; transition: border-color .2s, background .2s;
        }
        .gift.on { border-color: #f59e0b; background: #fffbeb; }
        .gift input { accent-color: #f59e0b; width: 18px; height: 18px; margin-top: 1px; flex-shrink: 0; }
        .gift-t { font-size: 14px; font-weight: 800; color: #16181d; }
        .gift-s { font-size: 12px; font-weight: 600; color: #6b7280; margin-top: 2px; }

        .sum { background: #f7f8fa; border: 2px solid #e3e6ea; border-radius: 13px; padding: 16px; }
        .sum-r {
          display: flex; justify-content: space-between;
          font-size: 14px; font-weight: 600; color: #4b5563; padding: 4px 0;
        }
        .sum-tot {
          display: flex; justify-content: space-between; align-items: center;
          margin-top: 10px; padding-top: 12px; border-top: 2px solid #e3e6ea;
        }
        .sum-l { font-size: 18px; font-weight: 900; color: #16181d; }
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
        .fnote { text-align: center; font-size: 12px; font-weight: 600; color: #9aa1af; margin-top: 10px; }

        @keyframes pop { from { transform: scale(.85); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        .ok { text-align: center; padding: 42px 16px; animation: pop .4s ease both; }
        .ok-i { font-size: 62px; margin-bottom: 15px; }
        .ok-t { font-size: 26px; font-weight: 900; color: #16a34a; margin-bottom: 8px; }
        .ok-s { font-size: 15px; font-weight: 600; color: #4b5563; line-height: 1.6; }

        /* ── STICKY ── */
        .sticky {
          position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
          width: 100%; max-width: 480px; z-index: 90;
          background: rgba(255,255,255,0.97); backdrop-filter: blur(10px);
          border-top: 1px solid #e3e6ea;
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
          background: #16181d; padding: 20px 16px; text-align: center;
          font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.3);
          margin-top: 8px;
        }
        .footer a { color: rgba(255,255,255,0.3); text-decoration: none; margin: 0 6px; }
        .footer a:hover { color: #fff; }
      `}</style>

      <div className="page">

        <div className="topbar">
          🥶 Zimska akcija · Plaćanje pouzećem · Dostava 2–4 dana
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
            <div className="hero-badge">🌬️ Sa otvorima za disanje</div>

            <h1 className="disp">
              Hladan vjetar u lice?<br /><em>Više ne.</em>
            </h1>

            <p className="hero-sub">
              Potkapa koja grije glavu, lice i vrat odjednom — a otvori na maski te puštaju da dišeš normalno. Za skijanje, biciklo i posao napolju.
            </p>

            <div className="hero-img">
              <span className="hero-img-b">SET 4 KOM</span>
              <span className="hero-img-p">19,90 KM</span>
              <img src="https://i.imgur.com/mf5IjhF.jpeg" alt="Zimska potkapa sa maskom — set 4 komada" />
            </div>

            <div className="quad">
              <div className="quad-row">
                <span className="quad-i">🧣</span>
                <span className="quad-i">🧣</span>
                <span className="quad-i">🧣</span>
                <span className="quad-i">🧣</span>
              </div>
              <div className="quad-t">U paketu dobijaš 4 komada</div>
              <div className="quad-s">Za cijelu porodicu ili rezerva u svakoj jakni</div>
            </div>

            <div className="price-row">
              <span className="price-v disp">19,90 KM</span>
              <span className="price-tag">📦 Za sva 4 komada</span>
            </div>

            <button className="cta" onClick={scrollToOrder}>🛒 NARUČI SET OD 4</button>

            <div className="trust">
              <span>✅ Plaćanje pouzećem</span>
              <span>🚚 Dostava 2–4 dana</span>
              <span>👕 Univerzalna veličina</span>
            </div>
          </div>
        </section>

        {/* PROBLEM */}
        <div className="prob">
          <div className="prob-ic">🥶</div>
          <div className="prob-t disp">Obična kapa ti ne pokriva ono što najviše zebe.</div>
          <div className="prob-s">
            Uši, obrazi i vrat ostaju otkriveni, a vjetar ide pravo u lice. Šal se odmotava, a pod običnom maskom se guši i magle naočale. Potkapa s otvorima rješava sve to odjednom.
          </div>
        </div>

        {/* OTVORI + ZONE */}
        <section className="sec">
          <div className="sec-t disp">Grije gdje treba, a dišeš slobodno</div>

          <div className="otv">
            <div className="otv-ic">🌬️</div>
            <div>
              <div className="otv-t">Otvori na predjelu usta i nosa</div>
              <div className="otv-s">
                Zrak prolazi slobodno — nema gušenja pod tkaninom, a dah ide naprijed pa se naočale manje magle.
              </div>
            </div>
          </div>

          <div className="zone-l">
            {zone.map((z) => (
              <div className="zone" key={z.n}>
                <div className="zone-ic">{z.ic}</div>
                <div>
                  <div className="zone-n">{z.n}</div>
                  <div className="zone-t">{z.t}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* NA OSOBI */}
        <section className="sec tint">
          <div className="sec-t disp">Ovako stoji</div>
          <p className="sec-p">
            Prianja uz lice bez stezanja, a produženi dio ulazi pod jaknu da vjetar ne nalazi put do vrata.
          </p>
          <div className="worn">
            <img src="https://i.imgur.com/8tkyzAm.jpeg" alt="Zimska potkapa na osobi" />
            <span className="worn-lbl">🧣 Glava · lice · vrat</span>
          </div>
        </section>

        {/* UPOTREBA */}
        <section className="sec">
          <div className="sec-t disp">Gdje ćeš je najviše koristiti</div>
          <div className="up-grid">
            {upotreba.map((u) => (
              <div className="up" key={u.n}>
                <div className="up-ic">{u.ic}</div>
                <div className="up-n">{u.n}</div>
                <div className="up-o">{u.o}</div>
              </div>
            ))}
          </div>
        </section>

        {/* MID CTA */}
        <div className="midcta">
          <div className="midcta-box">
            <div className="midcta-t disp">Zima je tek počela</div>
            <div className="midcta-s">4 komada · 19,90 KM · Plaćaš pri preuzimanju</div>
            <button className="cta" onClick={scrollToOrder}>🛒 NARUČI ODMAH</button>
          </div>
        </div>

        {/* BENEFITI */}
        <section className="sec">
          <div className="sec-t disp">Zašto baš ova potkapa</div>
          <div className="ben-l">
            {benefits.map((b) => (
              <div className="ben" key={b.t}>
                <span className="ben-ic">{b.ic}</span>
                <span>{b.t}</span>
              </div>
            ))}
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
                  <div className="sum-r"><span>Zimska potkapa — set 4 kom</span><span>19,90 KM</span></div>
                  <div className="sum-r"><span>Dostava</span><span>10,00 KM</span></div>
                  {giftPack && (
                    <div className="sum-r" style={{ color: "#b45309", fontWeight: 700 }}>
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