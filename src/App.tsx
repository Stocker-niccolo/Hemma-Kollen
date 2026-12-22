import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
  DEMO_HUSHALL,
  DEMO_HUSHALLSAVTAL,
  DEMO_HUSHALLSNAMN,
  DEMO_INKOP,
  DEMO_MEDLEM,
  DEMO_RAKNINGAR,
  DEMO_SYSSLOR,
} from "./data/demo";
import { arRiktigLank } from "./data/marknadssnitt";
import type {
  Avtalskategori,
  Hushallsavtal,
  Inkopskategori,
  Inkopsvara,
  Rakning,
  Syssla,
  Vertikal,
} from "./domain/types";
import { avtalForMotorn, beraknaBesparingar, totalArsbesparing } from "./engine/besparingar";
import {
  hamtaEllerSkapaHushall,
  hamtaHushallsavtal,
  hamtaInkop,
  hamtaRakningar,
  hamtaSysslor,
  sattInkopsvaraKopd,
  sattRakningBetald,
  sattSysslaKlar,
  skapaHushallsavtal,
  skapaInkopsvara,
  skapaRakning,
  skapaSyssla,
  taBortPost,
  uppdateraHushallsavtal,
  uppdateraInkopsvara,
  uppdateraRakning,
  uppdateraSyssla,
} from "./lib/database";
import { forfallsText } from "./lib/datum";
import { harSupabase, loggaInMedEpost, loggaUt, raderaKonto, supabase } from "./lib/supabase";
import ChattRuta from "./components/ChattRuta";
import "./App.css";

type Vy = "oversikt" | "rakningar" | "sysslor" | "inkop" | "avtal";
type Formular = "rakning" | "syssla" | "inkop" | "avtal" | null;
type Redigering =
  | { typ: "rakning"; post: Rakning }
  | { typ: "syssla"; post: Syssla }
  | { typ: "inkop"; post: Inkopsvara }
  | { typ: "avtal"; post: Hushallsavtal };
type DataKalla = "demo" | "synkar" | "live";

const NU = new Date();

const nav: Array<{ id: Vy; ikon: string; etikett: string }> = [
  { id: "oversikt", ikon: "⌂", etikett: "Översikt" },
  { id: "rakningar", ikon: "▤", etikett: "Räkningar" },
  { id: "inkop", ikon: "◌", etikett: "Inköpslista" },
  { id: "sysslor", ikon: "✓", etikett: "Sysslor" },
  { id: "avtal", ikon: "◇", etikett: "Jämför avtal" },
];

const vyRubriker: Record<Vy, string> = {
  oversikt: "",
  rakningar: "Räkningar",
  sysslor: "Sysslor",
  inkop: "Inköpslista",
  avtal: "Jämför avtal",
};

const avtalskategorier: Record<Avtalskategori, { etikett: string; ikon: string }> = {
  forsakring: { etikett: "Försäkringar", ikon: "▣" },
  bredband: { etikett: "Bredband", ikon: "⌁" },
  streaming_tv: { etikett: "Streaming & TV", ikon: "▻" },
  mobil: { etikett: "Mobil", ikon: "▯" },
  el: { etikett: "El", ikon: "ϟ" },
  vatten: { etikett: "Vatten", ikon: "◒" },
  gym: { etikett: "Gym", ikon: "↔" },
};

function kronor(belopp: number) {
  return new Intl.NumberFormat("sv-SE", {
    style: "currency",
    currency: "SEK",
    maximumFractionDigits: 0,
  }).format(belopp);
}

function kortDatum(iso: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    day: "numeric",
    month: "short",
  }).format(new Date(`${iso.slice(0, 10)}T12:00:00`));
}

function dagensRubrik() {
  const text = new Intl.DateTimeFormat("sv-SE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(NU);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function App() {
  const [vy, setVy] = useState<Vy>("oversikt");
  const [formular, setFormular] = useState<Formular>(null);
  const [redigering, setRedigering] = useState<Redigering | null>(null);
  const [rakningar, setRakningar] = useState<Rakning[]>(harSupabase ? [] : DEMO_RAKNINGAR);
  const [sysslor, setSysslor] = useState<Syssla[]>(harSupabase ? [] : DEMO_SYSSLOR);
  const [inkop, setInkop] = useState<Inkopsvara[]>(harSupabase ? [] : DEMO_INKOP);
  const [hushallsavtal, setHushallsavtal] = useState<Hushallsavtal[]>(harSupabase ? [] : DEMO_HUSHALLSAVTAL);
  const [notis, setNotis] = useState<string | null>(null);
  const [authKontrollerad, setAuthKontrollerad] = useState(!harSupabase);
  const [anvandarId, setAnvandarId] = useState<string | null>(null);
  const [visningsnamn, setVisningsnamn] = useState(DEMO_MEDLEM);
  const [hushallId, setHushallId] = useState(harSupabase ? "" : DEMO_HUSHALL);
  const [hushallsnamn, setHushallsnamn] = useState(DEMO_HUSHALLSNAMN);
  const [dataKalla, setDataKalla] = useState<DataKalla>(harSupabase ? "synkar" : "demo");
  const [visaLanding, setVisaLanding] = useState(
    () => !new URLSearchParams(window.location.search).has("app"),
  );

  useEffect(() => {
    const klient = supabase;
    if (!klient) return;

    let aktiv = true;
    void klient.auth.getSession().then(({ data }) => {
      if (!aktiv) return;
      const anvandare = data.session?.user;
      setAnvandarId(anvandare?.id ?? null);
      setVisningsnamn(
        String(anvandare?.user_metadata.display_name ?? anvandare?.email?.split("@")[0] ?? "hemma"),
      );
      setAuthKontrollerad(true);
    });

    const { data } = klient.auth.onAuthStateChange((_handelse, session) => {
      const anvandare = session?.user;
      setAnvandarId(anvandare?.id ?? null);
      setVisningsnamn(
        String(anvandare?.user_metadata.display_name ?? anvandare?.email?.split("@")[0] ?? "hemma"),
      );
      setAuthKontrollerad(true);
    });

    return () => {
      aktiv = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (anvandarId) setVisaLanding(false);
  }, [anvandarId]);

  useEffect(() => {
    if (!harSupabase || !anvandarId) return;
    let aktiv = true;
    setDataKalla("synkar");

    void (async () => {
      try {
        const hushall = await hamtaEllerSkapaHushall();
        const [nyaRakningar, nyaSysslor, nyaInkop, nyaHushallsavtal] = await Promise.all([
          hamtaRakningar(hushall.id),
          hamtaSysslor(hushall.id),
          hamtaInkop(hushall.id),
          hamtaHushallsavtal(hushall.id),
        ]);
        if (!aktiv) return;
        setHushallId(hushall.id);
        setHushallsnamn(hushall.namn);
        setRakningar(nyaRakningar);
        setSysslor(nyaSysslor);
        setInkop(nyaInkop);
        setHushallsavtal(nyaHushallsavtal);
        setDataKalla("live");
      } catch (error) {
        console.error("Kunde inte synka hushållet", error);
        if (!aktiv) return;
        setHushallId(DEMO_HUSHALL);
        setHushallsnamn(DEMO_HUSHALLSNAMN);
        setRakningar(DEMO_RAKNINGAR);
        setSysslor(DEMO_SYSSLOR);
        setInkop(DEMO_INKOP);
        setHushallsavtal(DEMO_HUSHALLSAVTAL);
        setDataKalla("demo");
        visaNotis("Databasen är inte redo ännu — visar demo");
      }
    })();

    return () => {
      aktiv = false;
    };
  }, [anvandarId]);

  const forslag = useMemo(
    // Marknadssnitten är platshållare tills de verifierats, så riktiga hushåll
    // får bara förslag som bygger på deras egna datum och räkningar.
    () =>
      beraknaBesparingar(avtalForMotorn(hushallsavtal), rakningar, NU, {
        medMarknadssnitt: dataKalla === "demo",
      }),
    [hushallsavtal, rakningar, dataKalla],
  );
  const obetalda = rakningar.filter((rakning) => !rakning.betald);
  const oppnaSysslor = sysslor.filter((syssla) => !syssla.klar);
  const nastaRakning = [...obetalda].sort((a, b) =>
    a.forfallodatum.localeCompare(b.forfallodatum),
  )[0];

  function bytVy(nyVy: Vy) {
    setVy(nyVy);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function visaNotis(text: string) {
    setNotis(text);
    window.setTimeout(() => setNotis(null), 2800);
  }

  function stangFormular() {
    setFormular(null);
    setRedigering(null);
  }

  function redigera(nasta: Redigering) {
    setRedigering(nasta);
    setFormular(nasta.typ);
  }

  async function taBort() {
    if (!redigering) return;
    const { typ, post } = redigering;
    const tabell = { rakning: "bills", syssla: "chores", inkop: "shopping_items", avtal: "contracts" } as const;
    try {
      if (dataKalla === "live") await taBortPost(tabell[typ], post.id);
      if (typ === "rakning") setRakningar((alla) => alla.filter((p) => p.id !== post.id));
      if (typ === "syssla") setSysslor((alla) => alla.filter((p) => p.id !== post.id));
      if (typ === "inkop") setInkop((alla) => alla.filter((p) => p.id !== post.id));
      if (typ === "avtal") setHushallsavtal((alla) => alla.filter((p) => p.id !== post.id));
      stangFormular();
      visaNotis("Borttaget");
    } catch (error) {
      console.error("Kunde inte ta bort posten", error);
      visaNotis("Kunde inte ta bort. Bara den som lade till posten eller hushållets ägare kan göra det.");
    }
  }

  async function bekraftaRaderaKonto() {
    const ok = window.confirm(
      "Vill du radera ditt konto? Är du ensam i hushållet raderas även alla räkningar, avtal, inköp och sysslor. Det går inte att ångra.",
    );
    if (!ok) return;
    try {
      await raderaKonto();
    } catch (error) {
      console.error("Kunde inte radera kontot", error);
      visaNotis("Kontot kunde inte raderas. Försök igen.");
    }
  }

  async function markeraBetald(id: string) {
    const befintlig = rakningar.find((rakning) => rakning.id === id);
    if (!befintlig) return;
    const betald = !befintlig.betald;
    setRakningar((nuvarande) =>
      nuvarande.map((rakning) =>
        rakning.id === id ? { ...rakning, betald } : rakning,
      ),
    );
    if (dataKalla !== "live") return;
    try {
      await sattRakningBetald(id, betald);
    } catch (error) {
      console.error("Kunde inte uppdatera räkningen", error);
      setRakningar((nuvarande) =>
        nuvarande.map((rakning) =>
          rakning.id === id ? { ...rakning, betald: befintlig.betald } : rakning,
        ),
      );
      visaNotis("Kunde inte spara ändringen");
    }
  }

  async function markeraSyssla(id: string) {
    const befintlig = sysslor.find((syssla) => syssla.id === id);
    if (!befintlig) return;
    const klar = !befintlig.klar;
    setSysslor((nuvarande) =>
      nuvarande.map((syssla) =>
        syssla.id === id ? { ...syssla, klar } : syssla,
      ),
    );
    if (dataKalla !== "live") return;
    try {
      await sattSysslaKlar(id, klar);
    } catch (error) {
      console.error("Kunde inte uppdatera sysslan", error);
      setSysslor((nuvarande) =>
        nuvarande.map((syssla) =>
          syssla.id === id ? { ...syssla, klar: befintlig.klar } : syssla,
        ),
      );
      visaNotis("Kunde inte spara ändringen");
    }
  }

  async function markeraInkopsvara(id: string) {
    const befintlig = inkop.find((vara) => vara.id === id);
    if (!befintlig) return;
    const kopd = !befintlig.kopd;
    setInkop((nuvarande) =>
      nuvarande.map((vara) => vara.id === id ? { ...vara, kopd } : vara),
    );
    if (dataKalla !== "live") return;
    try {
      await sattInkopsvaraKopd(id, kopd);
    } catch (error) {
      console.error("Kunde inte uppdatera inköpsvaran", error);
      setInkop((nuvarande) =>
        nuvarande.map((vara) => vara.id === id ? { ...vara, kopd: befintlig.kopd } : vara),
      );
      visaNotis("Kunde inte spara ändringen");
    }
  }

  async function laggTillRakning(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const innehall = {
      leverantor: String(data.get("leverantor")),
      belopp: Number(data.get("belopp")),
      forfallodatum: String(data.get("forfallodatum")),
      vertikal: String(data.get("kategori")) as Vertikal,
      kalla: "manuell" as const,
    };
    try {
      if (redigering?.typ === "rakning") {
        const andrad = { ...redigering.post, ...innehall, kalla: redigering.post.kalla };
        const sparad = dataKalla === "live" ? await uppdateraRakning(andrad) : andrad;
        setRakningar((nuvarande) => nuvarande.map((p) => (p.id === sparad.id ? sparad : p)));
        stangFormular();
        visaNotis("Ändringen är sparad");
        return;
      }
      const ny = dataKalla === "live"
        ? await skapaRakning(hushallId, innehall)
        : { ...innehall, id: crypto.randomUUID(), hushallId: DEMO_HUSHALL, betald: false };
      setRakningar((nuvarande) => [...nuvarande, ny]);
      stangFormular();
      visaNotis(dataKalla === "live" ? "Räkningen är sparad" : "Räkningen är tillagd i demon");
    } catch (error) {
      console.error("Kunde inte skapa räkningen", error);
      visaNotis("Kunde inte spara räkningen");
    }
  }

  async function laggTillSyssla(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const innehall = {
      titel: String(data.get("titel")),
      ansvarig: String(data.get("ansvarig")),
      forfallodatum: String(data.get("forfallodatum")),
      kategori: "hem" as const,
    };
    try {
      if (redigering?.typ === "syssla") {
        const andrad = { ...redigering.post, ...innehall, kategori: redigering.post.kategori };
        const sparad = dataKalla === "live" ? await uppdateraSyssla(andrad) : andrad;
        setSysslor((nuvarande) => nuvarande.map((p) => (p.id === sparad.id ? sparad : p)));
        stangFormular();
        visaNotis("Ändringen är sparad");
        return;
      }
      const ny = dataKalla === "live"
        ? await skapaSyssla(hushallId, innehall)
        : { ...innehall, id: crypto.randomUUID(), hushallId: DEMO_HUSHALL, klar: false };
      setSysslor((nuvarande) => [...nuvarande, ny]);
      stangFormular();
      visaNotis(dataKalla === "live" ? "Sysslan är sparad" : "Sysslan är tillagd i demon");
    } catch (error) {
      console.error("Kunde inte skapa sysslan", error);
      visaNotis("Kunde inte spara sysslan");
    }
  }

  async function laggTillInkopsvara(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const innehall = {
      namn: String(data.get("namn")),
      antal: String(data.get("antal")),
      kategori: String(data.get("kategori")) as Inkopskategori,
    };
    try {
      if (redigering?.typ === "inkop") {
        const andrad = { ...redigering.post, ...innehall };
        const sparad = dataKalla === "live" ? await uppdateraInkopsvara(andrad) : andrad;
        setInkop((nuvarande) => nuvarande.map((p) => (p.id === sparad.id ? sparad : p)));
        stangFormular();
        visaNotis("Ändringen är sparad");
        return;
      }
      const ny = dataKalla === "live"
        ? await skapaInkopsvara(hushallId, innehall)
        : { ...innehall, id: crypto.randomUUID(), hushallId: DEMO_HUSHALL, kopd: false };
      setInkop((nuvarande) => [...nuvarande, ny]);
      stangFormular();
      visaNotis(dataKalla === "live" ? "Inköpet är sparat" : "Inköpet är tillagt i demon");
    } catch (error) {
      console.error("Kunde inte skapa inköpsvaran", error);
      visaNotis("Kunde inte spara inköpet");
    }
  }

  async function laggTillHushallsavtal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const underkategori = String(data.get("underkategori") ?? "").trim();
    const fornyasDatum = String(data.get("fornyasDatum") ?? "").trim();
    const innehall = {
      kategori: String(data.get("kategori")) as Avtalskategori,
      underkategori: underkategori || undefined,
      namn: String(data.get("namn")),
      leverantor: String(data.get("leverantor")),
      manadskostnad: Number(data.get("manadskostnad")),
      fornyasDatum: fornyasDatum || undefined,
      status: "aktivt" as const,
    };
    try {
      if (redigering?.typ === "avtal") {
        const andrad = { ...redigering.post, ...innehall, status: redigering.post.status };
        const sparad = dataKalla === "live" ? await uppdateraHushallsavtal(andrad) : andrad;
        setHushallsavtal((nuvarande) => nuvarande.map((p) => (p.id === sparad.id ? sparad : p)));
        stangFormular();
        visaNotis("Ändringen är sparad");
        return;
      }
      const nyttAvtal = dataKalla === "live"
        ? await skapaHushallsavtal(hushallId, innehall)
        : { ...innehall, id: crypto.randomUUID(), hushallId: DEMO_HUSHALL };
      setHushallsavtal((nuvarande) => [...nuvarande, nyttAvtal]);
      stangFormular();
      visaNotis(dataKalla === "live" ? "Avtalet är sparat" : "Avtalet är tillagt i demon");
    } catch (error) {
      console.error("Kunde inte skapa avtalet", error);
      visaNotis("Kunde inte spara avtalet");
    }
  }

  if (harSupabase && !authKontrollerad) {
    return <LoadingScreen text="Öppnar Hemmakollen…" />;
  }

  if (visaLanding && !anvandarId) {
    return <Landing onEnter={() => setVisaLanding(false)} harSupabase={harSupabase} />;
  }

  if (harSupabase && !anvandarId) {
    return <LoginScreen />;
  }

  if (dataKalla === "synkar") {
    return <LoadingScreen text="Hämtar hushållet…" />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Huvudmeny">
        <button className="brand" onClick={() => bytVy("oversikt")}>
          <span className="brand-mark" aria-hidden="true">H</span>
          <span>Hemmakollen</span>
        </button>

        <nav className="desktop-nav">
          {nav.map((item) => (
            <button
              key={item.id}
              className={vy === item.id ? "nav-item aktiv" : "nav-item"}
              onClick={() => bytVy(item.id)}
              aria-current={vy === item.id ? "page" : undefined}
            >
              <span aria-hidden="true">{item.ikon}</span>
              {item.etikett}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="household-switcher">
            <span className="avatar">{visningsnamn.slice(0, 2).toUpperCase()}</span>
            <span><strong>{hushallsnamn}</strong><small>{dataKalla === "live" ? "Synkat hushåll" : "2 medlemmar"}</small></span>
            <span aria-hidden="true">⌄</span>
          </div>
          <div className="privacy-note">
            <span aria-hidden="true">●</span>
            Dina uppgifter stannar i hushållet.
          </div>
          {!anvandarId && (
            <button className="landing-return" onClick={() => setVisaLanding(true)}>
              ‹ Om Hemmakollen
            </button>
          )}
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">{dagensRubrik()}</p>
            <h1>{vy === "oversikt" ? `Hej ${visningsnamn}!` : vyRubriker[vy]}</h1>
          </div>
          <div className="topbar-actions">
            {dataKalla === "demo" && <span className="demo-pill">Demo</span>}
            {dataKalla === "live" && <span className="live-pill">Synkad</span>}
            <button className="invite-button" onClick={() => visaNotis("Inbjudningar är på väg")}>+ Bjud in</button>
            {harSupabase && <button className="logout-button" onClick={() => void loggaUt()}>Logga ut</button>}
          </div>
        </header>

        {vy === "oversikt" && (
          <Overview
            nastaRakning={nastaRakning}
            obetalda={obetalda}
            oppnaSysslor={oppnaSysslor}
            sysslor={sysslor}
            inkop={inkop}
            hushallsavtal={hushallsavtal}
            forslag={forslag}
            onOpenForm={setFormular}
            onChangeView={bytVy}
            onToggleChore={markeraSyssla}
          />
        )}

        {vy === "rakningar" && (
          <Bills
            rakningar={rakningar}
            onToggle={markeraBetald}
            onEdit={(post) => redigera({ typ: "rakning", post })}
            onAdd={() => setFormular("rakning")}
          />
        )}

        {vy === "sysslor" && (
          <Chores
            sysslor={sysslor}
            onToggle={markeraSyssla}
            onEdit={(post) => redigera({ typ: "syssla", post })}
            onAdd={() => setFormular("syssla")}
          />
        )}

        {vy === "inkop" && (
          <Shopping
            inkop={inkop}
            onToggle={markeraInkopsvara}
            onEdit={(post) => redigera({ typ: "inkop", post })}
            onAdd={() => setFormular("inkop")}
          />
        )}

        {vy === "avtal" && (
          <Contracts
            avtal={hushallsavtal}
            onEdit={(post) => redigera({ typ: "avtal", post })}
            onAdd={() => setFormular("avtal")}
          />
        )}

        {anvandarId && (
          <footer className="account-footer">
            <button className="text-button" onClick={() => void loggaUt()}>Logga ut</button>
            <button className="text-button danger" onClick={() => void bekraftaRaderaKonto()}>Radera konto</button>
          </footer>
        )}
      </main>

      <nav className="mobile-nav" aria-label="Mobilmeny">
        {nav.map((item) => (
          <button key={item.id} className={vy === item.id ? "aktiv" : ""} onClick={() => bytVy(item.id)}>
            <span aria-hidden="true">{item.ikon}</span>{item.etikett}
          </button>
        ))}
      </nav>

      {formular && (
        <div className="modal-backdrop" role="presentation" onMouseDown={stangFormular}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onMouseDown={(e) => e.stopPropagation()}>
            <button className="modal-close" aria-label="Stäng" onClick={stangFormular}>×</button>
            <p className="eyebrow">{hushallsnamn}</p>
            <h2 id="modal-title">
              {redigering ? { rakning: "Ändra räkning", syssla: "Ändra syssla", inkop: "Ändra inköp", avtal: "Ändra avtal" }[redigering.typ] : formular === "rakning" ? "Lägg till räkning" : formular === "syssla" ? "Ny syssla" : formular === "inkop" ? "Lägg till inköp" : "Lägg till avtal"}
            </h2>
            {!redigering && <p className="modal-intro">
              {formular === "rakning"
                ? "Fyll i det viktigaste nu. Du kan komplettera senare."
                : formular === "syssla"
                  ? "Gör det tydligt vad som ska göras och vem som tar den."
                  : formular === "inkop"
                    ? "Lägg till det som behövs. Alla i hushållet ser samma lista."
                    : "Samla kostnad och nästa viktiga datum på ett ställe."}
            </p>}
            {formular === "rakning" ? (
              <BillForm onSubmit={laggTillRakning} post={redigering?.typ === "rakning" ? redigering.post : undefined} />
            ) : formular === "syssla" ? (
              <ChoreForm onSubmit={laggTillSyssla} post={redigering?.typ === "syssla" ? redigering.post : undefined} />
            ) : formular === "inkop" ? (
              <ShoppingForm onSubmit={laggTillInkopsvara} post={redigering?.typ === "inkop" ? redigering.post : undefined} />
            ) : (
              <ContractForm onSubmit={laggTillHushallsavtal} post={redigering?.typ === "avtal" ? redigering.post : undefined} />
            )}
            {redigering && <DeleteButton onDelete={() => void taBort()} />}
          </section>
        </div>
      )}

      {notis && <div className="toast" role="status">✓ {notis}</div>}
    </div>
  );
}

function Landing({ onEnter, harSupabase }: { onEnter: () => void; harSupabase: boolean }) {
  const ctaText = harSupabase ? "Logga in" : "Utforska demon";

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-brand">
          <span className="brand-mark" aria-hidden="true">H</span>
          <span>Hemmakollen</span>
        </div>
        <nav className="landing-nav" aria-label="Sidmeny">
          <a href="#sa-funkar-det">Så funkar det</a>
          <a href="#transparens">Transparens</a>
          <button className="primary-button" onClick={onEnter}>{ctaText}</button>
        </nav>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <span className="welcome-kicker">Din digitala hemmapartner · Kostnadsfritt</span>
            <h1>Samla ditt hem.<br />Få koll. Spara pengar.</h1>
            <p>
              Hemmakollen samlar hushållets återkommande kostnader, avtal och viktiga datum
              på ett ställe — och säger till när det är läge att agera. Innan bindningstiden
              löper ut. Innan provperioden börjar kosta. Innan räkningen förfaller.
            </p>
            <div className="quick-actions">
              <button className="primary-button" onClick={onEnter}>{ctaText} →</button>
              <a className="secondary-button landing-secondary" href="#sa-funkar-det">Så funkar det</a>
            </div>
            <small className="landing-hero-note">Gratis för dig som användare. Inga kortuppgifter. Ingen bankinloggning.</small>
          </div>
          <div className="home-illustration landing-illustration" aria-hidden="true">
            <div className="sun" />
            <div className="cloud cloud-one" />
            <div className="cloud cloud-two" />
            <div className="house"><span className="roof" /><span className="door" /><span className="window" /></div>
            <div className="shrub shrub-one" /><div className="shrub shrub-two" />
          </div>
        </section>

        <section className="landing-insight" aria-label="Exempel på insikt">
          <article className="insight-card">
            <span className="insight-badge">Exempel på hur Hemmakollen säger till</span>
            <h2>Din elkostnad har ökat tre månader i rad — och avtalet löper ut om 21 dagar.</h2>
            <p>
              Det kan vara ett bra tillfälle att jämföra alternativ. En möjlig besparing är
              cirka 180 kr per månad.
            </p>
            <small>Om du tecknar ett avtal via Hemmakollen kan vi få ersättning från leverantören. Det påverkar inte ditt pris — och vi säger alltid till.</small>
          </article>
        </section>

        <section className="landing-pillars" id="sa-funkar-det">
          <h2 className="landing-section-title">Vad Hemmakollen gör för ditt hushåll</h2>
          <div className="pillar-grid">
            <article className="pillar-card">
              <span className="stat-icon green" aria-hidden="true">▤</span>
              <h3>Hela bilden av vad hemmet kostar</h3>
              <p>
                El, försäkringar, mobil, bredband, streaming, gym — se den totala
                månadskostnaden, vad som förändrats och vad som förfaller härnäst.
              </p>
            </article>
            <article className="pillar-card">
              <span className="stat-icon coral" aria-hidden="true">◇</span>
              <h3>Påminnelser när det faktiskt spelar roll</h3>
              <p>
                I dag ser du förfallodatum och avtal som snart löper ut i översikten.
                Påminnelser till mobilen och mejlen är på väg.
              </p>
            </article>
            <article className="pillar-card">
              <span className="stat-icon gold" aria-hidden="true">↗</span>
              <h3>Begripliga förslag, aldrig påtryckningar</h3>
              <p>
                När något ser dyrt ut förklarar vi varför, vad du kan göra och vad du
                ungefär kan spara. Alla belopp är tydligt märkta som uppskattningar.
              </p>
            </article>
          </div>
        </section>

        <section className="landing-steps">
          <h2 className="landing-section-title">Så kommer du igång</h2>
          <ol className="step-list">
            <li><strong>Skapa ditt hushåll.</strong> Ensam, som par eller familj. Inbjudningar är på väg.</li>
            <li><strong>Lägg in dina kostnader och avtal.</strong> Några minuter räcker för en första överblick.</li>
            <li><strong>Luta dig tillbaka.</strong> Översikten visar vad som behöver din uppmärksamhet.</li>
          </ol>
        </section>

        <section className="landing-transparency" id="transparens">
          <h2 className="landing-section-title">Gratis — och ärligt om varför</h2>
          <p>
            Hemmakollen kostar ingenting för dig. Om du väljer att gå vidare med ett erbjudande
            från en partner kan vi få ersättning från leverantören. Det påverkar aldrig ditt
            pris, det märks alltid ut tydligt, och vi visar aldrig ett erbjudande bara för
            att ersättningen är hög. Dina uppgifter säljs inte vidare.
          </p>
        </section>

        <section className="landing-cta">
          <h2>Nyfiken på hur det känns?</h2>
          <p>Utforska demon med ett fiktivt hushåll — inga konton, ingen registrering.</p>
          <button className="primary-button" onClick={onEnter}>{ctaText} →</button>
        </section>
      </main>

      <footer className="landing-footer">
        <span>© {new Date().getFullYear()} Hemmakollen</span>
        <span>Under utveckling — sluten beta öppnar snart.</span>
      </footer>
    </div>
  );
}

function LoadingScreen({ text }: { text: string }) {
  return (
    <main className="auth-screen">
      <div className="auth-card loading-card" role="status">
        <span className="auth-brand-mark" aria-hidden="true">H</span>
        <div className="loading-dot" aria-hidden="true" />
        <p>{text}</p>
      </div>
    </main>
  );
}

function LoginScreen() {
  const [epost, setEpost] = useState("");
  const [skickad, setSkickad] = useState(false);
  const [skickar, setSkickar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);

  async function skickaInloggningslank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSkickar(true);
    setFel(null);
    const { error } = await loggaInMedEpost(epost);
    setSkickar(false);
    if (error) {
      console.error("Kunde inte skicka inloggningslänk", error);
      setFel("Länken kunde inte skickas. Kontrollera adressen och försök igen.");
      return;
    }
    setSkickad(true);
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark" aria-hidden="true">H</span>
          <span>Hemmakollen</span>
        </div>
        <p className="eyebrow">Välkommen hem</p>
        <h1>Logga in utan lösenord.</h1>
        <p className="auth-intro">Vi skickar en säker engångslänk till din mejl. Första gången skapar vi ditt hushåll automatiskt.</p>

        {skickad ? (
          <div className="auth-success" role="status">
            <span aria-hidden="true">✓</span>
            <div><strong>Kolla inkorgen</strong><p>Öppna länken vi skickade till {epost}.</p></div>
          </div>
        ) : (
          <form className="form auth-form" onSubmit={skickaInloggningslank}>
            <label>
              E-postadress
              <input
                type="email"
                value={epost}
                onChange={(event) => setEpost(event.target.value)}
                placeholder="du@exempel.se"
                autoComplete="email"
                required
              />
            </label>
            {fel && <p className="form-error" role="alert">{fel}</p>}
            <button className="primary-button full" type="submit" disabled={skickar}>
              {skickar ? "Skickar…" : "Skicka inloggningslänk"}
            </button>
          </form>
        )}
        <small className="auth-privacy">Dina räkningar och sysslor skyddas per hushåll.</small>
      </section>
    </main>
  );
}

interface OverviewProps {
  nastaRakning?: Rakning;
  obetalda: Rakning[];
  oppnaSysslor: Syssla[];
  sysslor: Syssla[];
  inkop: Inkopsvara[];
  hushallsavtal: Hushallsavtal[];
  forslag: ReturnType<typeof beraknaBesparingar>;
  onOpenForm: (form: Formular) => void;
  onChangeView: (view: Vy) => void;
  onToggleChore: (id: string) => void;
}

function Overview({ nastaRakning, obetalda, oppnaSysslor, sysslor, inkop, hushallsavtal, forslag, onOpenForm, onChangeView, onToggleChore }: OverviewProps) {
  const obetalt = obetalda.reduce((summa, rakning) => summa + rakning.belopp, 0);
  const klara = sysslor.length - oppnaSysslor.length;
  const attKopa = inkop.filter((vara) => !vara.kopd).length;
  const avtalskostnad = hushallsavtal.reduce((summa, avtal) => summa + avtal.manadskostnad, 0);
  const framsteg = sysslor.length ? Math.round((klara / sysslor.length) * 100) : 0;

  return (
    <>
      <section className="welcome-card">
        <div className="welcome-copy">
          <span className="welcome-kicker">Läget hemma</span>
          <h2>Allt viktigt,<br />på ett ställe.</h2>
          <p>
            {obetalda.length === 0 && oppnaSysslor.length === 0
              ? "Ni har full koll. Inget väntar just nu."
              : `Ni har bra koll. ${obetalda.length === 1 ? "En räkning" : `${obetalda.length} räkningar`} att betala och ${oppnaSysslor.length === 1 ? "en syssla" : `${oppnaSysslor.length} sysslor`} kvar den här veckan.`}
          </p>
          <div className="quick-actions">
            <button className="primary-button" onClick={() => onOpenForm("rakning")}>+ Lägg till räkning</button>
            <button className="secondary-button" onClick={() => onOpenForm("inkop")}>+ Lägg till inköp</button>
          </div>
        </div>
        <div className="home-illustration" aria-hidden="true">
          <div className="sun" />
          <div className="cloud cloud-one" />
          <div className="cloud cloud-two" />
          <div className="house"><span className="roof" /><span className="door" /><span className="window" /></div>
          <div className="shrub shrub-one" /><div className="shrub shrub-two" />
        </div>
      </section>

      <ChattRuta />

      <section className="stats-grid" aria-label="Hushållets nuläge">
        <button className="stat-card" onClick={() => onChangeView("rakningar")}>
          <span className="stat-icon coral">▤</span>
          <span><small>Nästa räkning</small><strong>{nastaRakning ? kronor(nastaRakning.belopp) : "Klart"}</strong><em>{nastaRakning ? `${nastaRakning.leverantor} · ${kortDatum(nastaRakning.forfallodatum)}` : "Inget väntar"}</em></span>
          <span className="arrow">→</span>
        </button>
        <button className="stat-card" onClick={() => onChangeView("sysslor")}>
          <span className="stat-icon green">✓</span>
          <span><small>Sysslor kvar</small><strong>{oppnaSysslor.length} st</strong><em>{klara} av {sysslor.length} klara denna vecka</em></span>
          <span className="arrow">→</span>
        </button>
        <article className="stat-card">
          <span className="stat-icon gold">↗</span>
          {totalArsbesparing(forslag) > 0 ? (
            <span><small>Möjlig besparing</small><strong>~{totalArsbesparing(forslag).toLocaleString("sv-SE")} kr</strong><em>per år · uppskattning</em></span>
          ) : (
            <span><small>Att se över</small><strong>{forslag.length} st</strong><em>{forslag.length ? "avtal eller räkningar" : "inget just nu"}</em></span>
          )}
        </article>
        <button className="stat-card" onClick={() => onChangeView("inkop")}>
          <span className="stat-icon coral">◌</span>
          <span><small>På inköpslistan</small><strong>{attKopa} st</strong><em>mat, hem och djur</em></span>
          <span className="arrow">→</span>
        </button>
        <button className="stat-card" onClick={() => onChangeView("avtal")}>
          <span className="stat-icon green">◇</span>
          <span><small>Jämför avtal</small><strong>{kronor(avtalskostnad)}</strong><em>per månad · {hushallsavtal.length} avtal</em></span>
          <span className="arrow">→</span>
        </button>
      </section>

      <div className="dashboard-grid">
        <section className="panel bills-panel">
          <div className="section-heading">
            <div><p className="eyebrow">Pengarna</p><h2>Kommande räkningar</h2></div>
            <button className="text-button" onClick={() => onChangeView("rakningar")}>Visa alla →</button>
          </div>
          <div className="bill-summary"><span>Obetalt denna månad</span><strong>{kronor(obetalt)}</strong></div>
          <div className="item-list">
            {obetalda.slice(0, 3).map((rakning) => (
              <div className="list-row" key={rakning.id}>
                <span className={`supplier-logo ${rakning.vertikal}`}>{rakning.leverantor.slice(0, 1)}</span>
                <span className="row-main"><strong>{rakning.leverantor}</strong><small>{forfallsText(rakning.forfallodatum, NU)} · {kortDatum(rakning.forfallodatum)}</small></span>
                <strong>{kronor(rakning.belopp)}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="panel chores-panel">
          <div className="section-heading">
            <div><p className="eyebrow">Att göra</p><h2>Veckans sysslor</h2></div>
            <button className="text-button" onClick={() => onChangeView("sysslor")}>Visa alla →</button>
          </div>
          <div className="progress-wrap">
            <span><strong>{klara} av {sysslor.length}</strong> klara</span><span>{framsteg}%</span>
            <div className="progress-track"><span style={{ width: `${framsteg}%` }} /></div>
          </div>
          <div className="item-list">
            {sysslor.slice(0, 4).map((syssla) => (
              <button className={syssla.klar ? "chore-row done" : "chore-row"} key={syssla.id} onClick={() => onToggleChore(syssla.id)}>
                <span className="checkmark">{syssla.klar ? "✓" : ""}</span>
                <span className="row-main"><strong>{syssla.titel}</strong><small>{syssla.ansvarig} · {kortDatum(syssla.forfallodatum)}</small></span>
              </button>
            ))}
          </div>
        </section>

        <section className="savings-card">
          <span className="savings-icon" aria-hidden="true">↗</span>
          <div>
            <p className="eyebrow">En smart koll</p>
            <h2>{forslag[0]?.rubrik ?? "Inget att se över just nu"}</h2>
            <p>{forslag[0]?.anledning ?? "Lägg in avtal med datum, så visar vi här när det är dags att jämföra."}</p>
          </div>
          {forslag[0] && arRiktigLank(forslag[0].affiliateUrl) && <a href={forslag[0].affiliateUrl} target="_blank" rel="noreferrer">Se jämförelsen →</a>}
          <small>{totalArsbesparing(forslag) > 0 ? "Uppskattning med exempelsiffror i demon. " : ""}Hemmakollen förmedlar inte avtal och märker alltid ut när vi kan få ersättning.</small>
        </section>
      </div>
    </>
  );
}

function Bills({ rakningar, onToggle, onEdit, onAdd }: { rakningar: Rakning[]; onToggle: (id: string) => void; onEdit: (post: Rakning) => void; onAdd: () => void }) {
  const sorterade = [...rakningar].sort((a, b) => a.forfallodatum.localeCompare(b.forfallodatum));
  return (
    <section className="page-panel">
      <div className="page-intro"><div><p>Samla förfallodatum, belopp och betalstatus utan att leta i inkorgen.</p></div><button className="primary-button" onClick={onAdd}>+ Lägg till räkning</button></div>
      <div className="table-card">
        <div className="table-head"><span>Leverantör</span><span>Förfaller</span><span>Belopp</span><span>Status</span><span /></div>
        {sorterade.map((rakning) => (
          <div className={rakning.betald ? "table-row paid" : "table-row"} key={rakning.id}>
            <span className="vendor-cell"><span className={`supplier-logo ${rakning.vertikal}`}>{rakning.leverantor.slice(0, 1)}</span><span><strong>{rakning.leverantor}</strong><small>{rakning.vertikal}</small></span></span>
            <span><small className="mobile-label">Förfaller</small>{kortDatum(rakning.forfallodatum)}</span>
            <strong><small className="mobile-label">Belopp</small>{kronor(rakning.belopp)}</strong>
            <button className={rakning.betald ? "status-button paid" : "status-button"} onClick={() => onToggle(rakning.id)}>{rakning.betald ? "✓ Betald" : "Markera betald"}</button>
            <EditButton namn={rakning.leverantor} onClick={() => onEdit(rakning)} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Chores({ sysslor, onToggle, onEdit, onAdd }: { sysslor: Syssla[]; onToggle: (id: string) => void; onEdit: (post: Syssla) => void; onAdd: () => void }) {
  const personer = ["Alla", ...new Set(sysslor.map((syssla) => syssla.ansvarig))];
  const [filter, setFilter] = useState("Alla");
  const filtrerade = filter === "Alla" ? sysslor : sysslor.filter((syssla) => syssla.ansvarig === filter);
  return (
    <section className="page-panel">
      <div className="page-intro"><div><p>Fördela det som behöver göras och gör framstegen synliga för alla.</p><div className="filter-tabs">{personer.map((person) => <button key={person} className={filter === person ? "aktiv" : ""} onClick={() => setFilter(person)}>{person}</button>)}</div></div><button className="primary-button" onClick={onAdd}>+ Ny syssla</button></div>
      <div className="chore-grid">
        {filtrerade.map((syssla) => (
          <div className="editable" key={syssla.id}>
          <button className={syssla.klar ? "chore-card done" : "chore-card"} onClick={() => onToggle(syssla.id)}>
            <span className="large-check">{syssla.klar ? "✓" : ""}</span>
            <span><small>{syssla.kategori}</small><strong>{syssla.titel}</strong><em>{syssla.ansvarig} · {kortDatum(syssla.forfallodatum)}</em></span>
            {syssla.aterkommer && <span className="repeat-badge">↻ återkommer</span>}
          </button>
          <EditButton namn={syssla.titel} onClick={() => onEdit(syssla)} />
          </div>
        ))}
      </div>
    </section>
  );
}

const inkopskategorier: Record<Inkopskategori, string> = {
  mat: "Mat",
  hushall: "Hushåll",
  djur: "Djur",
  ovrigt: "Övrigt",
};

function Shopping({ inkop, onToggle, onEdit, onAdd }: { inkop: Inkopsvara[]; onToggle: (id: string) => void; onEdit: (post: Inkopsvara) => void; onAdd: () => void }) {
  const [filter, setFilter] = useState<Inkopskategori | "alla">("alla");
  const filtrerade = inkop
    .filter((vara) => filter === "alla" || vara.kategori === filter)
    .sort((a, b) => Number(a.kopd) - Number(b.kopd));
  const kvar = inkop.filter((vara) => !vara.kopd).length;

  return (
    <section className="page-panel">
      <div className="page-intro shopping-intro">
        <div>
          <p>En gemensam lista för mat, hushållsvaror, djur och allt annat som behöver handlas.</p>
          <div className="filter-tabs category-tabs">
            <button className={filter === "alla" ? "aktiv" : ""} onClick={() => setFilter("alla")}>Alla</button>
            {(Object.entries(inkopskategorier) as Array<[Inkopskategori, string]>).map(([id, etikett]) => (
              <button key={id} className={filter === id ? "aktiv" : ""} onClick={() => setFilter(id)}>{etikett}</button>
            ))}
          </div>
        </div>
        <button className="primary-button" onClick={onAdd}>+ Lägg till inköp</button>
      </div>

      <div className="shopping-layout">
        <aside className="shopping-count" aria-label="Inköpsstatus">
          <span className="shopping-bag" aria-hidden="true">◌</span>
          <small>Kvar att handla</small>
          <strong>{kvar}</strong>
          <p>{kvar === 1 ? "sak på listan" : "saker på listan"}</p>
        </aside>
        <div className="shopping-list">
          {filtrerade.length ? filtrerade.map((vara) => (
            <div className="editable" key={vara.id}>
            <button className={vara.kopd ? "shopping-row done" : "shopping-row"} onClick={() => onToggle(vara.id)}>
              <span className="large-check">{vara.kopd ? "✓" : ""}</span>
              <span className="shopping-main"><strong>{vara.namn}</strong><small>{inkopskategorier[vara.kategori]}</small></span>
              <span className="quantity">{vara.antal}</span>
            </button>
            <EditButton namn={vara.namn} onClick={() => onEdit(vara)} />
            </div>
          )) : (
            <div className="empty-state"><span>✓</span><strong>Listan är tom</strong><p>Lägg till något ni behöver köpa.</p></div>
          )}
        </div>
      </div>
    </section>
  );
}

function Contracts({ avtal, onEdit, onAdd }: { avtal: Hushallsavtal[]; onEdit: (post: Hushallsavtal) => void; onAdd: () => void }) {
  const [filter, setFilter] = useState<Avtalskategori | "alla">("alla");
  const filtrerade = avtal.filter((post) => filter === "alla" || post.kategori === filter);
  const total = avtal.reduce((summa, post) => summa + post.manadskostnad, 0);
  const nastaDatum = avtal
    .filter((post) => post.fornyasDatum)
    .sort((a, b) => String(a.fornyasDatum).localeCompare(String(b.fornyasDatum)))[0];

  return (
    <section className="page-panel">
      <div className="page-intro">
        <div><p>Samla och jämför försäkringar, abonnemang och löpande avtal. Se vad hemmet kostar och när det är dags att se över något.</p></div>
        <button className="primary-button" onClick={onAdd}>+ Lägg till avtal</button>
      </div>

      <div className="contract-summary">
        <article><small>Total månadskostnad</small><strong>{kronor(total)}</strong><span>{kronor(total * 12)} per år</span></article>
        <article><small>Aktiva avtal</small><strong>{avtal.filter((post) => post.status === "aktivt").length}</strong><span>i {new Set(avtal.map((post) => post.kategori)).size} kategorier</span></article>
        <article><small>Nästa viktiga datum</small><strong>{nastaDatum?.fornyasDatum ? kortDatum(nastaDatum.fornyasDatum) : "–"}</strong><span>{nastaDatum ? nastaDatum.namn : "Inget datum sparat"}</span></article>
      </div>

      <div className="filter-tabs category-tabs contract-tabs" aria-label="Filtrera avtal">
        <button className={filter === "alla" ? "aktiv" : ""} onClick={() => setFilter("alla")}>Alla</button>
        {(Object.entries(avtalskategorier) as Array<[Avtalskategori, { etikett: string; ikon: string }]>).map(([id, info]) => (
          <button key={id} className={filter === id ? "aktiv" : ""} onClick={() => setFilter(id)}>{info.etikett}</button>
        ))}
      </div>

      <div className="contract-grid">
        {filtrerade.map((post) => {
          const info = avtalskategorier[post.kategori];
          return (
            <article className="contract-card" key={post.id}>
              <div className={`contract-icon ${post.kategori}`} aria-hidden="true">{info.ikon}</div>
              <div className="contract-card-main">
                <div className="contract-meta"><span>{post.underkategori ?? info.etikett}</span><em>{post.status}</em></div>
                <h2>{post.namn}</h2>
                <p>{post.leverantor}</p>
              </div>
              <div className="contract-cost"><strong>{kronor(post.manadskostnad)}</strong><small>/ mån</small></div>
              <div className="contract-date">
                <span>{post.fornyasDatum ? `Nästa datum ${kortDatum(post.fornyasDatum)}` : "Löpande avtal"}</span>
                {post.uppsagningstidManader != null && <span>{post.uppsagningstidManader} mån uppsägning</span>}
                <EditButton namn={post.namn} onClick={() => onEdit(post)} />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function BillForm({ onSubmit, post }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; post?: Rakning }) {
  return (
    <form className="form" onSubmit={onSubmit}>
      <label>Leverantör<input name="leverantor" maxLength={120} defaultValue={post?.leverantor} placeholder="Till exempel Vattenfall" required /></label>
      <div className="form-row"><label>Belopp<input name="belopp" type="number" min="0.01" step="0.01" defaultValue={post?.belopp} placeholder="0 kr" required /></label><label>Förfallodatum<input name="forfallodatum" type="date" defaultValue={post?.forfallodatum} required /></label></div>
      <label>Kategori<select name="kategori" defaultValue={post?.vertikal ?? "el"}><option value="el">El</option><option value="forsakring">Försäkring</option><option value="mobil">Mobil</option><option value="mat">Mat</option><option value="hantverk">Hem & hantverk</option></select></label>
      <button className="primary-button full" type="submit">{post ? "Spara ändringen" : "Spara räkningen"}</button>
    </form>
  );
}

function ChoreForm({ onSubmit, post }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; post?: Syssla }) {
  return (
    <form className="form" onSubmit={onSubmit}>
      <label>Vad ska göras?<input name="titel" maxLength={160} defaultValue={post?.titel} placeholder="Till exempel dammsuga" required /></label>
      <div className="form-row"><label>Ansvarig<input name="ansvarig" maxLength={80} defaultValue={post?.ansvarig} placeholder="Vem tar den?" required /></label><label>Klart senast<input name="forfallodatum" type="date" defaultValue={post?.forfallodatum} required /></label></div>
      <button className="primary-button full" type="submit">{post ? "Spara ändringen" : "Lägg till sysslan"}</button>
    </form>
  );
}

function ShoppingForm({ onSubmit, post }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; post?: Inkopsvara }) {
  return (
    <form className="form" onSubmit={onSubmit}>
      <label>Vad behövs?<input name="namn" maxLength={160} defaultValue={post?.namn} placeholder="Till exempel havremjölk" required /></label>
      <div className="form-row">
        <label>Mängd<input name="antal" maxLength={60} defaultValue={post?.antal ?? "1 st"} placeholder="1 st" required /></label>
        <label>Kategori<select name="kategori" defaultValue={post?.kategori ?? "mat"}><option value="mat">Mat</option><option value="hushall">Hushåll</option><option value="djur">Djur</option><option value="ovrigt">Övrigt</option></select></label>
      </div>
      <button className="primary-button full" type="submit">{post ? "Spara ändringen" : "Lägg till på listan"}</button>
    </form>
  );
}

function ContractForm({ onSubmit, post }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; post?: Hushallsavtal }) {
  const [kategori, setKategori] = useState<Avtalskategori>(post?.kategori ?? "forsakring");
  return (
    <form className="form" onSubmit={onSubmit}>
      <label>Kategori
        <select name="kategori" value={kategori} onChange={(event) => setKategori(event.target.value as Avtalskategori)}>
          {(Object.entries(avtalskategorier) as Array<[Avtalskategori, { etikett: string }]>).map(([id, info]) => <option key={id} value={id}>{info.etikett}</option>)}
        </select>
      </label>
      {kategori === "forsakring" ? (
        <label>Vad är försäkrat?<select name="underkategori" defaultValue={post?.underkategori ?? "Hem"}><option>Hem</option><option>Bil</option><option>Djur</option><option>Resa</option><option>Person</option><option>Annat</option></select></label>
      ) : (
        <label>Typ eller paket, valfritt<input name="underkategori" maxLength={80} defaultValue={post?.kategori === kategori ? post.underkategori : undefined} placeholder="Till exempel Fiber 500 eller familj" /></label>
      )}
      <label>Namn<input name="namn" maxLength={160} defaultValue={post?.namn} placeholder="Till exempel Hemförsäkring" required /></label>
      <label>Leverantör<input name="leverantor" maxLength={120} defaultValue={post?.leverantor} placeholder="Företag eller organisation" required /></label>
      <div className="form-row">
        <label>Kostnad per månad<input name="manadskostnad" type="number" min="0" step="0.01" defaultValue={post?.manadskostnad} placeholder="0 kr" required /></label>
        <label>Förnyas / löper ut<input name="fornyasDatum" type="date" defaultValue={post?.fornyasDatum} /></label>
      </div>
      <button className="primary-button full" type="submit">{post ? "Spara ändringen" : "Spara avtalet"}</button>
    </form>
  );
}

function EditButton({ namn, onClick }: { namn: string; onClick: () => void }) {
  return <button className="edit-button" type="button" aria-label={`Ändra ${namn}`} onClick={onClick}>Ändra</button>;
}

function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [saker, setSaker] = useState(false);
  return (
    <button className="delete-button" type="button" onClick={() => (saker ? onDelete() : setSaker(true))}>
      {saker ? "Tryck igen för att ta bort" : "Ta bort"}
    </button>
  );
}
