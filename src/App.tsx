import React, { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  Calendar,
  Clock,
  Users,
  Wine,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  ArrowRight,
  Flame,
  Leaf,
  Compass,
  Phone,
  Mail,
  MapPin,
  ChevronRight,
  ChevronLeft,
  Utensils,
  Award,
  ShieldCheck,
  Download,
  UserCheck,
  MessageSquare,
  Bell,
  Search,
  Menu,
  Plus,
  ArrowDown,
  Layers,
  Heart,
  ExternalLink,
} from "lucide-react";
import { ConciergeChat, UserProfile } from "./components/ConciergeChat.tsx";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

// 11-Course Ancient Indian-Malaysian Gastronomic Repertoire
interface CourseItem {
  number: string;
  name: string;
  description: string;
  pairing: string;
  technique: string;
  rasa: string;
}

const COURSES: CourseItem[] = [
  {
    number: "01",
    name: "Vetiver Root & Wild Kokum Botanical Elixir",
    description: "Cold-distilled vetiver (khus) and sun-ripened Malabar kokum steeped with mountain spring water, poured in chilled bell-metal kansa chalices.",
    pairing: "2023 Domaine Belluard Brut 'Les Perles' / Vetiver Tisane",
    technique: "Vedic steam distillation, stone infusion",
    rasa: "Amla & Tikta (Sour & Cleansing)",
  },
  {
    number: "02",
    name: "Wild Langkawi Swimmer Crab & Curry Leaf Emulsion",
    description: "Hand-picked Andaman blue swimmer crab tossed in stone-ground coconut rempah, crispy curry leaf crackling, and cold-pressed mustard oil pearls.",
    pairing: "2021 Keller Riesling Trocken 'Von der Fels'",
    technique: "Stone sil-batta grinding, flash vapor sear",
    rasa: "Madhura & Lavana (Sweet & Saline)",
  },
  {
    number: "03",
    name: "Smoked Duck Rendang Tok Tartlet with 24K Gold Leaf",
    description: "Aged Perak duck breast slow-braised for 14 hours over coconut shell embers, toasted kerisik coconut, Sarawak white pepper, gilded with Tanjore edible gold.",
    pairing: "2020 Emidio Pepe Trebbiano d'Abruzzo",
    technique: "Ember braise, Madhuchehishtavidhana brass pot simmer",
    rasa: "Katu & Kashaya (Pungent & Warm Depth)",
  },
  {
    number: "04",
    name: "Woodfired Hand-Stretched Roti & 48-Hour Bone Marrow Dalcha",
    description: "Flaky multilayered roti charred on an 800°C clay tandoor hearth, accompanied by grass-fed bone marrow slow-rendered with heritage toor lentils and green mango.",
    pairing: "House Wild Ferment Toddy & Spiced Cardamom Cider",
    technique: "Clay tandoor blister, brass degchi reduction",
    rasa: "Madhura & Lavana (Rich Comfort)",
  },
  {
    number: "05",
    name: "Malacca Strait Coral Trout Charred in Turmeric Leaf",
    description: "Line-caught wild coral trout parcelled in bruised turmeric and banana leaves, smoked gently over dried coconut husks, finished with cold-pressed laksa leaf oil.",
    pairing: "2022 Domaine de la Romanée biodynamic pour",
    technique: "Banana leaf parcel smoke, cold herbal extraction",
    rasa: "Kashaya & Tikta (Aromatic Herbaceous)",
  },
  {
    number: "06",
    name: "Slow-Braised Chettinad Wagyu Cheek in Koji Tamarind",
    description: "MBS 9+ Wagyu cheek braised in a 28-spice Chettinad masala with subterranean koji-fermented asam gelugur tamarind, shallot confit, and roasted fennel pollen.",
    pairing: "2016 Giuseppe Rinaldi Barolo 'Brunate'",
    technique: "Ural stone-ground masala, 72-hour slow braise",
    rasa: "Katu & Amla (Complex Savory Fire)",
  },
  {
    number: "07",
    name: "Highland King Oyster & Smoked Morel in Roasted Rempah",
    description: "Cameron Highlands foraged wild morels and king oyster mushroom seared in spiced ghee, resting in an emulsion of charred coconut santan and Tellicherry peppercorn.",
    pairing: "2019 Domaine Overnoy-Houillon Savagnin",
    technique: "Charcoal grill, emulsion of sacred fats",
    rasa: "Lavana & Tikta (Forest Umami)",
  },
  {
    number: "08",
    name: "Bunga Kantan (Torch Ginger) & Calamansi Snow Granita",
    description: "A refreshing intermezzo of wild pink torch ginger flower granita with preserved calamansi citrus and holy basil (tulsi) dew in hand-hammered kansa.",
    pairing: "Chilled Saffron & Star Anise Hydrosol",
    technique: "Cryo-granita, aromatic floral freeze",
    rasa: "Amla & Madhura (Palate Awakening)",
  },
  {
    number: "09",
    name: "Claypot Bamboo Briyani with Aged Dehradun Saffron Rice",
    description: "Two-year aged Himalayan basmati steamed inside fresh hollow green bamboo over burning charcoal, sealed with saffron dough, infused with Ceylon cinnamon bark.",
    pairing: "2017 Château Musar Gaston Hochar (Lebanon)",
    technique: "Dum cooking in natural bamboo vessels",
    rasa: "Madhura & Katu (Royal Grain Alchemy)",
  },
  {
    number: "10",
    name: "Palm Jaggery & Smoked Coconut Milk Parfait",
    description: "Subterranean Malacca gula melaka palm nectar whipped with smoked coconut cream, salted cashew praline, and sun-dried green cardamom pod crisp.",
    pairing: "2015 Château d'Yquem Sauternes",
    technique: "Palm caramelization, cryogenic smoke whipped",
    rasa: "Madhura (Golden Sweet Resonance)",
  },
  {
    number: "11",
    name: "Betel Leaf Mignardises & Mysore Pak with Silver Varak",
    description: "Paan leaf confection infused with gulkand damask rose preserve, paired with royal melt-in-the-mouth ghee Mysore Pak coated with pure hand-beaten silver leaf.",
    pairing: "Atelier Suvarna Chola Spice Digestif No. 9",
    technique: "Traditional royal sweet craft, herbal encapsulation",
    rasa: "Kashaya & Madhura (Sacred Vedic Farewell)",
  },
];

interface CellarItem {
  vintage: string;
  name: string;
  region: string;
  varietal: string;
  sommelierNotes: string;
  allocation: string;
}

const CELLAR_VINTAGES: CellarItem[] = [
  {
    vintage: "2018",
    name: "Radikon Ribolla Gialla 'Anfora' (Macerated Orange)",
    region: "Friuli-Venezia Giulia, Italy",
    varietal: "Ribolla Gialla (3-Month Skin Contact)",
    sommelierNotes: "Dried apricot, roasted cardamoms, smoky tea leaf, deep mineral tannins that harmonize seamlessly with roasted coconut rempah.",
    allocation: "Strict limit: 1 bottle per table",
  },
  {
    vintage: "2019",
    name: "Domaine Overnoy-Houillon Savagnin Arbois-Pupillin",
    region: "Jura, France",
    varietal: "Savagnin (Unfiltered & Living)",
    sommelierNotes: "Oxidative depth, green walnut, white truffle, preserved Meyer lemon, vibrant tension against rich Chettinad spices.",
    allocation: "Cellar Reserve Exclusive",
  },
  {
    vintage: "2016",
    name: "Giuseppe Rinaldi Barolo 'Brunate'",
    region: "Piedmont, Italy",
    varietal: "Nebbiolo",
    sommelierNotes: "Tar and dried roses, wild juniper, bitter orange peel, volcanic minerals framing our slow-braised Wagyu cheek.",
    allocation: "Private Cellar Vault",
  },
  {
    vintage: "2017",
    name: "Château Musar Gaston Hochar",
    region: "Bekaa Valley, Lebanon",
    varietal: "Cabernet Sauvignon, Cinsault, Carignan",
    sommelierNotes: "Cured leather, dried figs, incense, cedar box, echoing ancient silk route caravans across maritime straits.",
    allocation: "By-the-glass Spice Voyage Pairing",
  },
  {
    vintage: "2024",
    name: "Suvarna Botanical Elixir No. 5 (Non-Alcoholic)",
    region: "George Town Heritage Atelier",
    varietal: "Cold Distilled Vetiver, Kokum & Betel Vine",
    sommelierNotes: "Hand-harvested Penang torch ginger flower, Malabar black pepper hydrosol, palm jaggery reduction, effervescent botanical finish.",
    allocation: "Vedic Temperance Progression",
  },
];

// 4 Ancient Artwork & Temple Craftsmanship Pillars
const ARTISAN_PILLARS = [
  {
    number: "01",
    title: "Sacred Kansa Vessels",
    subtitle: "Bell-metal bronze hand-forged by 7th-generation temple metalsmiths",
    detail: "An ancient metallurgical alloy of 78% copper and 22% tin. According to the Charaka Samhita, dining from bell-metal kansa balances the body's three doshas (Vata, Pitta, Kapha) and preserves the prana of every broth.",
    badge: "Vedic Metallurgy",
    image: "https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=1000&q=80",
  },
  {
    number: "02",
    title: "Thanjavur 24K Gold Leaf Relics",
    subtitle: "Embossed wooden relief panels chronicling the Chola maritime fleet",
    detail: "Handmade in Tamil Nadu with pure 24-karat gold foil, Jaipur semi-precious rubies, and vegetable dyes on aged teakwood boards. Each panel narrates the naval expedition of Rajendra Chola I sailing across the Straits of Malacca.",
    badge: "Temple Gold Guild",
    image: "https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=1000&q=80",
  },
  {
    number: "03",
    title: "Lost-Wax Bronze Urulis & Degchis",
    subtitle: "Madhuchehishtavidhana casting for slow-fire rempah reduction",
    detail: "Cast over clay molds using beeswax and riverside silt, these heavy bronze cooking vessels hold stable radiant heat for 48-hour bone broths and slow-caramelized rendang tok without scorching the delicate spices.",
    badge: "Chola Lost-Wax Craft",
    image: "https://images.unsplash.com/photo-1584727638096-042c45049ebe?auto=format&fit=crop&w=1000&q=80",
  },
  {
    number: "04",
    title: "Sandstone Jali Screens & Teak Arches",
    subtitle: "Intricate temple lattices diffusing tropical twilight into intimate counter spaces",
    detail: "Carved by master stonemasons from royal red and golden sandstone, replicating geometric motifs of Gangaikonda Cholapuram. The screens temper ocean breezes while framing viewports of the glowing open tandoor hearth.",
    badge: "Temple Architecture",
    image: "https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=1000&q=80",
  },
];

const GUEST_CHRONICLES = [
  {
    id: 1,
    quote: "“Atelier Suvarna achieves what few kitchens on earth dare: a profound historical synthesis where ancient Chola temple metaphysics and bold Malayan firecookery meet in breathtaking elegance.”",
    author: "MICHELIN GUIDE ASIA INSPECTOR’S EVALUATION 2026",
  },
  {
    id: 2,
    quote: "“The claypot bamboo briyani and the 14-hour smoked duck rendang in hand-beaten kansa vessels redefine Southeast Asian fine dining. An unforgettable pilgrimage.”",
    author: "WORLD’S 50 BEST DISCOVERY 2026",
  },
  {
    id: 3,
    quote: "“The confluence of stone-ground Chettinad aromatics, biodynamic skin-contact orange wines, and 24k gold leaf Tanjore artwork creates a sacred sensory cathedral.”",
    author: "TATLER DINING ASIA — RESTAURANT OF THE YEAR",
  },
  {
    id: 4,
    quote: "“Sublime artistry. Chef Devendra and Sommelier Priya orchestrate the spice routes with monastic precision and princely generosity.”",
    author: "LE FIGARO GASTRONOMIE",
  },
];

export default function App() {
  const mainRef = useRef<HTMLElement>(null);
  const manifestoRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);

  // Audio ambient synthesizer (Web Audio API - Indian tanpura / meditative drone)
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Accordion active state for 4 Ancient Artistry Pillars
  const [activeStage, setActiveStage] = useState<number>(0);

  // Guest chronicles carousel
  const [activeChronicleIdx, setActiveChronicleIdx] = useState(0);

  // Reservation state
  const [selectedDate, setSelectedDate] = useState<string>("Oct 24, 2026 (Fully Booked)");
  const [selectedParty, setSelectedParty] = useState<string>("2 Guests");
  const [selectedExperience, setSelectedExperience] = useState<string>("11-Course Ancient Repertoire");
  const [selectedTime, setSelectedTime] = useState<string>("17:30 (First Seating)");

  // Modals & Chat
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: "Rohan Deshmukh",
    occasion: "Royal Spice Celebration",
    dietary: "Pescatarian & Vedic friendly (loves toasted rempah)",
    preferences: "Stone-ground Chettinad pepper, natural orange wines, kansa dining rituals",
    origin: "Kuala Lumpur / George Town Heritage Quarter",
  });

  const [isReserveModalOpen, setIsReserveModalOpen] = useState(false);
  const [isMenuModalOpen, setIsMenuModalOpen] = useState(false);
  const [isCellarModalOpen, setIsCellarModalOpen] = useState(false);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);
  const [reservationCode, setReservationCode] = useState("");
  const [guestName, setGuestName] = useState("Rohan Deshmukh");
  const [guestEmail, setGuestEmail] = useState("rohan.deshmukh@spiceheritage.my");
  const [guestPhone, setGuestPhone] = useState("+60 12 384 9901");
  const [dietaryNotes, setDietaryNotes] = useState("Pescatarian & Vedic friendly (loves toasted rempah) — Royal celebration");

  // Waitlist State & Config
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [waitlistSubmitted, setWaitlistSubmitted] = useState(false);
  const [waitlistCode, setWaitlistCode] = useState("");
  const [waitlistPosition, setWaitlistPosition] = useState(3);
  const [waitlistName, setWaitlistName] = useState("Rohan Deshmukh");
  const [waitlistEmail, setWaitlistEmail] = useState("rohan.deshmukh@spiceheritage.my");
  const [waitlistPhone, setWaitlistPhone] = useState("+60 12 384 9901");
  const [waitlistDate, setWaitlistDate] = useState("Oct 24, 2026 (Fully Booked)");
  const [waitlistParty, setWaitlistParty] = useState("2 Guests");
  const [waitlistSeating, setWaitlistSeating] = useState("Any Seating (First available release)");
  const [waitlistNotice, setWaitlistNotice] = useState("Up to 24 hours prior");
  const [waitlistNotes, setWaitlistNotes] = useState("");

  // Newsletter state
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterStatus, setNewsletterStatus] = useState<string>("");

  const FULLY_BOOKED_DATES = [
    "Oct 24, 2026 (Fully Booked)",
    "Saturday, Oct 11 (Royal Feast - Fully Booked)",
    "Full Moon Mahotsav, Oct 18 (Fully Booked)",
  ];

  const isCurrentDateFullyBooked = FULLY_BOOKED_DATES.some((d) => selectedDate.includes(d) || d.includes(selectedDate));

  const openWaitlistModal = (prefillDate?: string) => {
    setWaitlistSubmitted(false);
    setWaitlistDate(prefillDate || selectedDate);
    setWaitlistParty(selectedParty);
    setWaitlistName(userProfile.name || guestName || "Rohan Deshmukh");
    setWaitlistEmail(guestEmail || "rohan.deshmukh@spiceheritage.my");
    setWaitlistPhone(guestPhone || "+60 12 384 9901");
    setIsWaitlistModalOpen(true);
  };

  const handleWaitlistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = `SUV-WL-${Math.floor(1000 + Math.random() * 9000)}`;
    const pos = Math.floor(2 + Math.random() * 3);
    setWaitlistCode(code);
    setWaitlistPosition(pos);
    setWaitlistSubmitted(true);
  };

  const openReservationModal = () => {
    setBookingConfirmed(false);
    setGuestName(userProfile.name || "Rohan Deshmukh");
    setDietaryNotes(
      `${userProfile.dietary || "None stated"} — Palate: ${userProfile.preferences || "Standard"}`
    );
    setIsReserveModalOpen(true);
  };

  const handleBookingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setReservationCode(`SUV-${Math.floor(100000 + Math.random() * 900000)}`);
    setBookingConfirmed(true);
  };

  const handleNewsletterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail) return;
    setNewsletterStatus("success");
    setTimeout(() => {
      setNewsletterEmail("");
      setNewsletterStatus("");
    }, 4000);
  };

  // Toggle ambient temple tanpura & bell acoustic drone using Web Audio API
  const toggleAmbientSound = () => {
    if (isPlayingAudio) {
      if (audioContextRef.current) {
        audioContextRef.current.close();
        audioContextRef.current = null;
      }
      setIsPlayingAudio(false);
    } else {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;

        // Base root drone (108 Hz - Sacred harmonic frequency)
        const osc1 = ctx.createOscillator();
        osc1.type = "sawtooth";
        osc1.frequency.setValueAtTime(108, ctx.currentTime);

        const filter1 = ctx.createBiquadFilter();
        filter1.type = "lowpass";
        filter1.frequency.setValueAtTime(320, ctx.currentTime);

        const gain1 = ctx.createGain();
        gain1.gain.setValueAtTime(0.045, ctx.currentTime);

        // Fifth harmonic (162 Hz - Panchama drone)
        const osc2 = ctx.createOscillator();
        osc2.type = "triangle";
        osc2.frequency.setValueAtTime(162, ctx.currentTime);

        const gain2 = ctx.createGain();
        gain2.gain.setValueAtTime(0.035, ctx.currentTime);

        // Sub-bass resonance (54 Hz)
        const oscSub = ctx.createOscillator();
        oscSub.type = "sine";
        oscSub.frequency.setValueAtTime(54, ctx.currentTime);

        const gainSub = ctx.createGain();
        gainSub.gain.setValueAtTime(0.06, ctx.currentTime);

        // Master output
        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.8, ctx.currentTime);

        osc1.connect(filter1);
        filter1.connect(gain1);
        gain1.connect(masterGain);

        osc2.connect(gain2);
        gain2.connect(masterGain);

        oscSub.connect(gainSub);
        gainSub.connect(masterGain);

        masterGain.connect(ctx.destination);

        osc1.start();
        osc2.start();
        oscSub.start();

        setIsPlayingAudio(true);
      } catch (err) {
        console.error("Audio API error:", err);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  // GSAP Scrubbing text animation for Manifesto section
  useEffect(() => {
    if (!manifestoRef.current) return;
    const ctx = gsap.context(() => {
      const words = manifestoRef.current?.querySelectorAll(".scrub-word");
      if (words && words.length > 0) {
        gsap.fromTo(
          words,
          { opacity: 0.18, y: 4 },
          {
            opacity: 1,
            y: 0,
            stagger: 0.05,
            scrollTrigger: {
              trigger: manifestoRef.current,
              start: "top 78%",
              end: "bottom 55%",
              scrub: 0.6,
            },
          }
        );
      }
    });

    return () => ctx.revert();
  }, []);

  return (
    <main
      ref={mainRef}
      className="min-h-screen bg-[#0A0807] text-[#EDE7DC] selection:bg-[#D49E47] selection:text-[#0A0807] relative overflow-x-hidden font-sans bg-grid-lines"
    >
      {/* Intricate Background Ambient Lighting Glows (No white space) */}
      <div className="fixed top-0 left-1/4 w-[600px] h-[600px] rounded-full bg-radial from-[#D49E47]/10 via-[#B84A28]/5 to-transparent blur-[140px] pointer-events-none -z-10" />
      <div className="fixed bottom-1/4 right-10 w-[700px] h-[700px] rounded-full bg-radial from-[#B84A28]/8 via-[#D49E47]/4 to-transparent blur-[160px] pointer-events-none -z-10" />

      {/* =========================================================================
          TOP FLOATING PILL NAVBAR
          ========================================================================= */}
      <nav className="fixed top-5 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-6xl">
        <div className="px-5 py-3 sm:px-7 sm:py-3.5 rounded-full bg-[#120E0B]/85 backdrop-blur-xl border border-[#D49E47]/30 shadow-2xl flex items-center justify-between transition-all duration-300">
          {/* Brand Logo & Heritage Title */}
          <a href="#" className="flex items-center gap-3 group">
            <span className="w-8 h-8 rounded-full bg-[#D49E47]/15 border border-[#D49E47]/60 flex items-center justify-center text-[#E5A93C] group-hover:scale-105 transition-transform">
              ✦
            </span>
            <div className="flex flex-col text-left">
              <span className="font-serif tracking-[0.2em] text-sm sm:text-base font-medium text-white group-hover:text-[#E5A93C] transition-colors">
                ATELIER SUVARNA
              </span>
              <span className="text-[9px] uppercase tracking-[0.25em] text-[#D49E47] font-mono -mt-0.5">
                Chola Spice &amp; Malacca Gastronomy
              </span>
            </div>
          </a>

          {/* Desktop Nav Links */}
          <div className="hidden lg:flex items-center gap-7 text-xs tracking-wider uppercase text-[#C4BDAF] font-medium">
            <a href="#philosophy" className="hover:text-[#E5A93C] transition-colors">
              Philosophy
            </a>
            <a href="#artistry" className="hover:text-[#E5A93C] transition-colors">
              Temple Artistry
            </a>
            <a href="#repertoire" className="hover:text-[#E5A93C] transition-colors">
              11-Course Repertoire
            </a>
            <a href="#artisans" className="hover:text-[#E5A93C] transition-colors">
              Meet Artisans
            </a>
            <a href="#cellar" className="hover:text-[#E5A93C] transition-colors">
              Maritime Cellar
            </a>
            <a href="#reserve" className="hover:text-[#E5A93C] transition-colors">
              Reservations
            </a>
          </div>

          {/* Right Action Group: Sound + Concierge + Reserve */}
          <div className="flex items-center gap-2.5">
            {/* Ambient Sound Drone Toggle */}
            <button
              type="button"
              onClick={toggleAmbientSound}
              title={isPlayingAudio ? "Mute Sacred Temple Drone" : "Play Sacred Temple Drone (108 Hz)"}
              className={`p-2 sm:p-2.5 rounded-full border transition-all duration-300 ${
                isPlayingAudio
                  ? "bg-[#D49E47] text-[#0A0807] border-[#D49E47] shadow-lg shadow-[#D49E47]/30"
                  : "bg-[#18130F] border-[#382C22] text-[#A69C8E] hover:text-white"
              }`}
            >
              {isPlayingAudio ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            {/* AI Concierge Trigger Button */}
            <button
              type="button"
              onClick={() => setIsChatOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1C1510] border border-[#D49E47]/40 text-[#E5A93C] hover:bg-[#D49E47] hover:text-[#0A0807] transition-all text-xs font-medium cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Sommelier</span>
            </button>

            {/* Reserve CTA Button */}
            <button
              type="button"
              onClick={openReservationModal}
              className="btn-ochre-glow px-4 sm:px-6 py-2 sm:py-2.5 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer shadow-lg whitespace-nowrap"
            >
              Reserve Table
            </button>
          </div>
        </div>
      </nav>

      {/* =========================================================================
          HERO SANCTUARY (ATTENTION)
          ========================================================================= */}
      <section className="relative pt-36 pb-24 md:pt-44 md:pb-32 px-6 flex flex-col items-center justify-center text-center overflow-hidden border-b border-[#251C15]">
        {/* Decorative Temple Arch Graphic */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[750px] border border-[#D49E47]/15 rounded-[450px_450px_0_0] pointer-events-none -z-10" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[600px] border border-[#D49E47]/10 rounded-[360px_360px_0_0] pointer-events-none -z-10" />

        <div className="max-w-4xl mx-auto z-10">
          {/* Heritage Pill Tag */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#1A130E] border border-[#D49E47]/40 text-[#E5A93C] text-[10px] sm:text-xs font-mono uppercase tracking-[0.25em] mb-7 shadow-xl">
            <span className="w-2 h-2 rounded-full bg-[#E5A93C] animate-pulse" />
            <span>ANCIENT CHOLA MARITIME HERITAGE · STRAITS OF MALACCA GASTRONOMY</span>
          </div>

          {/* Grand Headline */}
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-serif font-light text-white leading-[1.08] tracking-tight mb-7">
            Forged in Ancient Fire, <br />
            <span className="italic text-[#E5A93C] font-normal">Sculpted by Temple Masters</span>
          </h1>

          {/* Subtitle */}
          <p className="text-sm sm:text-base lg:text-lg text-[#C8BFB2] max-w-2xl mx-auto font-light leading-relaxed mb-10">
            An eleven-course gastronomic passage across the historic spice routes—uniting Chola dynasty lost-wax bronze craft, stone-ground Chettinad rempah, and Malayan coconut-husk tandoor cookery.
          </p>

          {/* Hero CTAs */}
          <div className="flex flex-wrap items-center justify-center gap-4 mb-16">
            <button
              type="button"
              onClick={openReservationModal}
              className="btn-ochre-glow px-8 py-4 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer shadow-2xl flex items-center gap-2 group"
            >
              <span>Reserve Counter Allocation (14 Seats)</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>

            <button
              type="button"
              onClick={() => setIsChatOpen(true)}
              className="btn-gold-outline px-6 py-4 rounded-full text-[#E5A93C] text-xs uppercase tracking-widest font-semibold cursor-pointer flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>Consult AI Concierge (Google Maps)</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMenuModalOpen(true)}
              className="px-6 py-4 rounded-full bg-[#18130E] border border-[#382C22] text-[#EDE7DC] hover:text-white hover:border-[#D49E47] transition-all text-xs uppercase tracking-widest font-semibold cursor-pointer flex items-center gap-2"
            >
              <Utensils className="w-4 h-4 text-[#D49E47]" />
              <span>Explore 11-Course Repertoire</span>
            </button>
          </div>

          {/* Spec Badges Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-3xl mx-auto pt-8 border-t border-[#231A14] text-left">
            <div className="p-3.5 rounded-2xl bg-[#140F0B]/80 border border-[#2E2218]">
              <span className="text-[10px] font-mono text-[#D49E47] block mb-1">CAPACITY</span>
              <span className="text-xs sm:text-sm font-serif text-white font-medium block">14 Counter Seats</span>
              <span className="text-[10px] text-[#8C8274]">Circular teakwood hearth</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#140F0B]/80 border border-[#2E2218]">
              <span className="text-[10px] font-mono text-[#D49E47] block mb-1">FIRE ELEMENT</span>
              <span className="text-xs sm:text-sm font-serif text-white font-medium block">800°C Coconut Hearth</span>
              <span className="text-[10px] text-[#8C8274]">Clay tandoor &amp; charcoal embers</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#140F0B]/80 border border-[#2E2218]">
              <span className="text-[10px] font-mono text-[#D49E47] block mb-1">METALLURGY</span>
              <span className="text-xs sm:text-sm font-serif text-white font-medium block">Sacred Kansa Bronze</span>
              <span className="text-[10px] text-[#8C8274]">Bell metal dosha balance</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#140F0B]/80 border border-[#2E2218]">
              <span className="text-[10px] font-mono text-[#D49E47] block mb-1">COORDINATES</span>
              <span className="text-xs sm:text-sm font-serif text-white font-medium block">George Town Heritage</span>
              <span className="text-[10px] text-[#8C8274]">05°25′N — 100°19′E</span>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION: MANIFESTO & SCRUBBING REVEAL (GSAP)
          ========================================================================= */}
      <section id="philosophy" className="py-28 px-6 lg:px-16 border-b border-[#251C15] bg-jali-pattern relative">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-xs font-mono uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-2">
              THE VEDIC &amp; MARITIME MANIFESTO
            </span>
            <h2 className="text-2xl sm:text-4xl font-serif text-white">
              A Millenary Confluence of Sea Wind and Temple Fire
            </h2>
          </div>

          {/* GSAP Scrubbing Reveal Text Block */}
          <div
            ref={manifestoRef}
            className="text-2xl sm:text-4xl lg:text-5xl font-serif font-light text-[#E8DFD1] leading-[1.4] text-center max-w-4xl mx-auto mb-16"
          >
            {[
              "Before", "the", "modern", "world", "charted", "the", "oceans,",
              "the", "maritime", "fleets", "of", "Rajendra", "Chola", "I",
              "journeyed", "across", "the", "Bay", "of", "Bengal", "into",
              "the", "Spice", "Kingdoms", "of", "Kedah", "and", "Malacca.",
              "They", "carried", "sacred", "temple", "alchemy,", "stone-ground",
              "Tellicherry", "black", "gold,", "and", "lost-wax", "bell-metal", "craft.",
              "At", "Atelier", "Suvarna,", "we", "reignite", "this", "sacred",
              "confluence:", "slow-braised", "rendangs", "bubbling", "in",
              "generational", "brass", "urulis,", "crushed", "laksa", "leaf", "oils,",
              "and", "twenty-four", "karat", "Tanjore", "gold", "leaf",
              "served", "on", "sacred", "kansa", "bronze."
            ].map((w, idx) => (
              <span key={idx} className="scrub-word inline-block mr-2.5 transition-all">
                {w}
              </span>
            ))}
          </div>

          {/* 3 Heritage Pillars Mini-Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-10 border-t border-[#2A1E16] text-left">
            <div className="p-6 rounded-3xl bg-[#140F0B]/90 border border-[#332318] shadow-xl">
              <span className="w-10 h-10 rounded-full bg-[#D49E47]/15 border border-[#D49E47]/40 flex items-center justify-center text-[#E5A93C] mb-4">
                <Flame className="w-5 h-5" />
              </span>
              <h3 className="text-lg font-serif text-white mb-2">Woodfire Tandoor &amp; Brass Degchi</h3>
              <p className="text-xs text-[#B3A999] leading-relaxed">
                Open fire is not merely heat; it is an elemental catalyst transforming wild coconut husk smoke into sweet aromatics and bone marrow depth.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-[#140F0B]/90 border border-[#332318] shadow-xl">
              <span className="w-10 h-10 rounded-full bg-[#D49E47]/15 border border-[#D49E47]/40 flex items-center justify-center text-[#E5A93C] mb-4">
                <Leaf className="w-5 h-5" />
              </span>
              <h3 className="text-lg font-serif text-white mb-2">Stone Sil-Batta &amp; Ural Alchemy</h3>
              <p className="text-xs text-[#B3A999] leading-relaxed">
                Spices crushed between granite millstones release volatile botanical oils without frictional heat damage, yielding vibrant layered rempah.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-[#140F0B]/90 border border-[#332318] shadow-xl">
              <span className="w-10 h-10 rounded-full bg-[#D49E47]/15 border border-[#D49E47]/40 flex items-center justify-center text-[#E5A93C] mb-4">
                <Compass className="w-5 h-5" />
              </span>
              <h3 className="text-lg font-serif text-white mb-2">The Six Vedic Rasas</h3>
              <p className="text-xs text-[#B3A999] leading-relaxed">
                Every tasting progression meticulously balances the six fundamental tastes (Sweet, Sour, Saline, Pungent, Bitter, Astringent) to nourish mind and digestion.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION: ANCIENT INDIAN ARTWORK & TEMPLE ARTISAN PILLARS (ACCORDION)
          ========================================================================= */}
      <section id="artistry" className="py-28 px-6 lg:px-16 border-b border-[#251C15] bg-[#0E0A08] relative">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6 text-left">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold mb-2">
                HEREDITARY GUILDS &amp; CHOLA METALWORK
              </p>
              <h2 className="text-3xl sm:text-5xl font-serif text-white">
                The Four Sacred Pillars of Craft
              </h2>
            </div>
            <p className="text-xs text-[#B0A696] max-w-md font-light leading-relaxed">
              Every detail of our sanctuary—from sacred bell-metal kansa tableware to hand-beaten 24k gold leaf murals—is commissioned from generational temple artisan families.
            </p>
          </div>

          {/* Interactive Horizontal Accordion Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {ARTISAN_PILLARS.map((pillar, idx) => {
              const isSelected = activeStage === idx;
              return (
                <div
                  key={pillar.number}
                  onClick={() => setActiveStage(idx)}
                  className={`relative rounded-3xl overflow-hidden cursor-pointer transition-all duration-500 border ${
                    isSelected
                      ? "md:col-span-2 border-[#D49E47] bg-[#1A130E] shadow-2xl"
                      : "border-[#2D2118] bg-[#120E0B] hover:border-[#D49E47]/50"
                  } p-6 sm:p-8 flex flex-col justify-between min-h-[380px]`}
                >
                  <img
                    src={pillar.image}
                    alt={pillar.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover filter brightness-[0.25] transition-transform duration-700 hover:scale-105 pointer-events-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0E0A08] via-[#0E0A08]/70 to-transparent" />

                  {/* Top Badge & Number */}
                  <div className="relative z-10 flex items-center justify-between">
                    <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-[#D49E47]/20 border border-[#D49E47]/40 text-[#E5A93C]">
                      {pillar.number}
                    </span>
                    <span className="text-[10px] uppercase tracking-widest font-mono text-[#D49E47]">
                      {pillar.badge}
                    </span>
                  </div>

                  {/* Bottom Text Content */}
                  <div className="relative z-10 pt-16">
                    <h3 className="text-xl sm:text-2xl font-serif text-white mb-2">
                      {pillar.title}
                    </h3>
                    <p className="text-xs text-[#E5A93C] font-medium mb-3">
                      {pillar.subtitle}
                    </p>
                    {isSelected && (
                      <p className="text-xs text-[#CBC1B1] font-light leading-relaxed animate-fadeIn">
                        {pillar.detail}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION: 11-COURSE ANCIENT REPERTOIRE PREVIEW
          ========================================================================= */}
      <section id="repertoire" className="py-28 px-6 lg:px-16 border-b border-[#251C15] bg-jali-pattern relative">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs font-mono uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-2">
              AUTUMN FEAST OF THE STRAITS
            </span>
            <h2 className="text-3xl sm:text-5xl font-serif text-white mb-4">
              The 11-Course Ancient Repertoire
            </h2>
            <p className="text-xs sm:text-sm text-[#B3A999] font-light leading-relaxed">
              Forged over coconut-husk embers and presented in sacred kansa bell-metal vessels. Every course incorporates hand-pounded rempah, wild coastal botanicals, and Vedic herbal extractions.
            </p>
          </div>

          {/* Featured Courses Showcase Grid (First 6 shown inline, button opens all 11) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-left">
            {COURSES.slice(0, 6).map((course) => (
              <div
                key={course.number}
                className="group rounded-3xl bg-[#140F0B]/90 border border-[#2F2118] p-6 sm:p-7 hover:border-[#D49E47] transition-all duration-300 shadow-xl flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono font-bold text-[#D49E47]">
                      COURSE {course.number}
                    </span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#201711] text-[#A69C8E] border border-white/5">
                      {course.rasa}
                    </span>
                  </div>

                  <h3 className="text-lg sm:text-xl font-serif text-white mb-2 group-hover:text-[#E5A93C] transition-colors">
                    {course.name}
                  </h3>

                  <p className="text-xs text-[#B8AE9F] font-light leading-relaxed mb-6">
                    {course.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#261A13] flex items-center justify-between text-[11px]">
                  <span className="text-[#8E8373] italic">
                    {course.technique}
                  </span>
                  <span className="text-[#E5A93C] font-mono">
                    ✦
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* View Full 11-Course Repertoire Button */}
          <div className="mt-12 text-center">
            <button
              type="button"
              onClick={() => setIsMenuModalOpen(true)}
              className="btn-gold-outline px-8 py-4 rounded-full text-[#E5A93C] text-xs uppercase tracking-widest font-semibold cursor-pointer shadow-xl inline-flex items-center gap-2.5 hover:scale-105 transition-transform"
            >
              <Utensils className="w-4 h-4" />
              <span>Inspect Complete 11-Course Progression &amp; Pairings ↗</span>
            </button>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION: THE MARITIME CELLAR & THE SOMMELIER
          ========================================================================= */}
      <section id="cellar" className="py-28 px-6 lg:px-16 border-b border-[#251C15] bg-[#0C0907] relative">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column: Cellar Card */}
            <div className="lg:col-span-6 text-left">
              <div className="flex items-center gap-3 mb-4 font-mono text-xs text-[#D49E47]">
                <span>05</span>
                <span className="w-6 h-px bg-[#D49E47]" />
                <span className="uppercase tracking-[0.2em] text-[#EDE7DC] font-medium">
                  SUBTERRANEAN SPICE VAULT
                </span>
              </div>

              <h2 className="text-3xl sm:text-5xl font-serif text-white mb-6">
                Biodynamic Crus &amp; Vedic Elixirs
              </h2>

              <p className="text-xs sm:text-sm text-[#B3A999] font-light leading-relaxed mb-8">
                Curated by Head Sommelier Priya Ananthasivam. Our cellar brings together low-intervention skin-contact orange wines, ancestral clay amphora bottlings, and house-distilled cold hydrosols of vetiver, green cardamom leaf, and wild betel vine.
              </p>

              <div className="rounded-3xl border border-[#302319] bg-[#140F0B] p-6 sm:p-7 shadow-2xl">
                <span className="text-[10px] uppercase font-mono tracking-widest text-[#D49E47] block mb-1">
                  SOMMELIER'S FEATURED ALLOCATION
                </span>
                <h4 className="text-xl font-serif text-white mb-1">
                  2018 Radikon Ribolla Gialla 'Anfora'
                </h4>
                <p className="text-xs text-[#C2B7A7] font-light mb-4">
                  3-month skin contact · Notes of dried apricot, roasted cardamoms, smokey Darjeeling tea, deep volcanic tannins.
                </p>
                <div className="pt-4 border-t border-[#261A13] flex items-center justify-between text-xs">
                  <span className="text-[#8C8274]">Paired with: Course 03 Wagyu Rendang</span>
                  <button
                    type="button"
                    onClick={() => setIsCellarModalOpen(true)}
                    className="text-[#E5A93C] hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <span>View Cellar Reserve ↗</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Guest Chronicles Slider */}
            <div className="lg:col-span-6 flex flex-col justify-between pl-0 lg:pl-6 text-left">
              <div>
                <span className="font-sans uppercase tracking-[0.25em] text-xs font-semibold text-[#D49E47] block mb-8">
                  GUEST CHRONICLES &amp; RECOGNITIONS
                </span>

                <blockquote className="text-2xl sm:text-4xl font-serif font-light text-[#FAF6EE] leading-snug mb-8">
                  {GUEST_CHRONICLES[activeChronicleIdx].quote}
                </blockquote>

                <p className="text-xs font-mono uppercase tracking-widest text-[#D49E47] mb-12">
                  — {GUEST_CHRONICLES[activeChronicleIdx].author}
                </p>
              </div>

              {/* Slider Controls */}
              <div className="flex items-center gap-6 font-mono text-xs text-[#8C8274]">
                <button
                  type="button"
                  onClick={() => setActiveChronicleIdx((prev) => (prev > 0 ? prev - 1 : GUEST_CHRONICLES.length - 1))}
                  className="p-2 hover:text-[#E5A93C] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="text-white font-medium">0{activeChronicleIdx + 1} / 04</span>
                <button
                  type="button"
                  onClick={() => setActiveChronicleIdx((prev) => (prev < GUEST_CHRONICLES.length - 1 ? prev + 1 : 0))}
                  className="p-2 hover:text-[#E5A93C] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION: RESERVATIONS & FULLY BOOKED WAITLIST SYSTEM
          ========================================================================= */}
      <section id="reserve" className="py-28 px-6 lg:px-16 border-b border-[#251C15] bg-jali-pattern relative">
        <div className="max-w-5xl mx-auto text-center">
          <p className="text-xs uppercase tracking-[0.35em] text-[#D49E47] font-semibold mb-3">
            CLAIM YOUR SEAT AT THE SACRED HEARTH
          </p>
          <h2 className="text-3xl sm:text-5xl lg:text-6xl font-serif font-light text-white leading-tight mb-4">
            Fourteen Counter Seats Nightly
          </h2>
          <p className="text-xs sm:text-sm text-[#B3A999] max-w-xl mx-auto font-light leading-relaxed mb-10">
            Bookings open sixty days in advance on the first day of every lunar month. For fully booked seatings, register your party in our priority waitlist below.
          </p>

          {/* Interactive Reservation Capsule Bar */}
          <div className="p-4 sm:p-5 rounded-3xl bg-[#140F0B] border border-[#35251B] flex flex-col md:flex-row items-center justify-between gap-4 shadow-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full md:w-auto px-4 py-2 text-xs divide-y sm:divide-y-0 sm:divide-x divide-[#2E2017]">
              {/* Date Selector */}
              <div className="flex flex-col text-left sm:pr-4">
                <label className="text-[10px] uppercase text-[#8C8274] font-mono">Date</label>
                <select
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent text-sm text-[#FAF6EE] focus:outline-none cursor-pointer mt-1 font-medium"
                >
                  <option className="bg-[#140F0B]" value="Wednesday, Oct 21 (Counter Available)">Wednesday, Oct 21</option>
                  <option className="bg-[#140F0B]" value="Thursday, Oct 22 (Counter Available)">Thursday, Oct 22</option>
                  <option className="bg-[#140F0B] text-[#E5A93C]" value="Oct 24, 2026 (Fully Booked)">Oct 24, 2026 (Fully Booked)</option>
                  <option className="bg-[#140F0B] text-[#E5A93C]" value="Saturday, Oct 11 (Royal Feast - Fully Booked)">Saturday, Oct 11 (Fully Booked)</option>
                  <option className="bg-[#140F0B] text-[#E5A93C]" value="Full Moon Mahotsav, Oct 18 (Fully Booked)">Full Moon Mahotsav (Fully Booked)</option>
                </select>
              </div>

              {/* Party Size Selector */}
              <div className="flex flex-col text-left sm:px-4 pt-2 sm:pt-0">
                <label className="text-[10px] uppercase text-[#8C8274] font-mono">Party</label>
                <select
                  value={selectedParty}
                  onChange={(e) => setSelectedParty(e.target.value)}
                  className="bg-transparent text-sm text-[#FAF6EE] focus:outline-none cursor-pointer mt-1 font-medium"
                >
                  <option className="bg-[#140F0B]">2 Guests (Counter)</option>
                  <option className="bg-[#140F0B]">4 Guests (Corner Hearth)</option>
                  <option className="bg-[#140F0B]">6 Guests (Salon Banquet)</option>
                  <option className="bg-[#140F0B]">Private Atelier Buyout (14 Guests)</option>
                </select>
              </div>

              {/* Experience Selector */}
              <div className="flex flex-col text-left sm:pl-4 pt-2 sm:pt-0">
                <label className="text-[10px] uppercase text-[#8C8274] font-mono">Experience</label>
                <select
                  value={selectedExperience}
                  onChange={(e) => setSelectedExperience(e.target.value)}
                  className="bg-transparent text-sm text-[#FAF6EE] focus:outline-none cursor-pointer mt-1 font-medium"
                >
                  <option className="bg-[#140F0B]">11-Course Ancient Repertoire (RM 1,180 / €240)</option>
                  <option className="bg-[#140F0B]">Maritime Cellar Reserve Pairing (+RM 680)</option>
                  <option className="bg-[#140F0B]">Vedic Temperance Elixir Pairing (+RM 380)</option>
                </select>
              </div>
            </div>

            {/* Dynamic Buttons (Join Waitlist vs Confirm Reservation) */}
            <div className="flex items-center gap-2.5 w-full md:w-auto">
              {isCurrentDateFullyBooked ? (
                /* Primary Button: Join Waitlist for fully booked nights */
                <button
                  type="button"
                  onClick={() => openWaitlistModal(selectedDate)}
                  className="btn-ochre-glow w-full md:w-auto px-8 py-4 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer whitespace-nowrap shadow-xl flex items-center justify-center gap-2 animate-pulse-subtle"
                >
                  <Bell className="w-4 h-4 text-[#FAF6EE]" />
                  <span>Join Waitlist for This Night</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={openReservationModal}
                    className="btn-ochre-glow w-full md:w-auto px-8 py-4 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer whitespace-nowrap shadow-xl"
                  >
                    Confirm Reservation
                  </button>
                  <button
                    type="button"
                    onClick={() => openWaitlistModal("Oct 24, 2026 (Fully Booked)")}
                    title="Join Priority Waitlist for Sold Out Dates"
                    className="px-4 py-4 rounded-full border border-[#D49E47]/40 text-[#E5A93C] hover:bg-[#D49E47] hover:text-[#0A0807] text-xs uppercase tracking-wider font-medium transition-colors"
                  >
                    <Bell className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Explicit Standalone Waitlist Trigger Notice */}
          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[#8C8274]">
            <span>Seeking a sold-out weekend seating?</span>
            <button
              type="button"
              onClick={() => openWaitlistModal()}
              className="text-[#E5A93C] underline hover:text-white cursor-pointer font-medium"
            >
              Open Priority Waitlist Registry →
            </button>
          </div>

          {/* Active Personalization Dossier Sync Bar */}
          <div className="mt-8 p-4 rounded-2xl bg-[#140F0B] border border-[#2F2118] flex flex-col sm:flex-row items-center justify-between gap-3 text-left">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-full bg-[#D49E47]/15 border border-[#D49E47]/50 flex items-center justify-center text-[#E5A93C]">
                <UserCheck className="w-4 h-4" />
              </span>
              <div>
                <span className="text-xs text-white font-medium">Personalized for {userProfile.name}</span>
                <p className="text-[11px] text-[#8C8274]">
                  {userProfile.occasion} · {userProfile.dietary} · {userProfile.preferences}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsChatOpen(true)}
              className="text-[11px] uppercase tracking-wider px-3.5 py-1.5 rounded-full border border-[#D49E47]/40 text-[#E5A93C] hover:bg-[#D49E47] hover:text-[#0A0807] transition-colors"
            >
              Modify with AI Concierge ✦
            </button>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION: MEET THE ARTISANS (PRE-FOOTER SHOWCASE)
          ========================================================================= */}
      <section id="artisans" className="py-28 px-6 lg:px-16 border-b border-[#251C15] bg-[#0A0807] relative">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6 text-left">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold mb-2">
                HEARTH DIRECTORS &amp; BOTANICAL ALCHEMISTS
              </p>
              <h2 className="text-3xl sm:text-5xl font-serif text-white">
                Meet the Artisans
              </h2>
            </div>
            <p className="text-xs text-[#B3A999] max-w-md font-light leading-relaxed">
              Every course and botanical pour is authored by our culinary director and head sommelier, synthesizing hereditary Chettinad firecraft, ancient temple metallurgy, and rare Straits aromatics.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
            {/* Chef Card */}
            <div className="group rounded-3xl border border-[#302319] bg-[#140F0B] p-6 sm:p-8 flex flex-col justify-between hover:border-[#D49E47] transition-all duration-300 shadow-2xl relative overflow-hidden">
              <div>
                {/* Visual Editorial Portrait Container */}
                <div className="aspect-[16/11] rounded-2xl overflow-hidden mb-6 relative bg-[#1E1611] border border-[#3A2A1E]">
                  <img
                    src="https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=1200&q=80"
                    alt="Chef Devendra Arumugam — Master of Chola Firecraft"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top filter contrast-110 brightness-90 group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#140F0B] via-transparent to-black/30" />
                  <span className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-[10px] font-mono text-[#E5A93C] border border-[#D49E47]/40">
                    Chola Fire &amp; Nusantara Rempah
                  </span>
                  <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[11px] text-white/90">
                    <span className="font-serif italic">30-Year Heritage Culinary Veteran</span>
                    <span className="text-[#E5A93C] font-mono">Karaikudi · Penang</span>
                  </div>
                </div>

                <span className="text-xs uppercase tracking-widest text-[#D49E47] font-semibold block mb-1">
                  Executive Chef &amp; Master of Ancient Firecraft
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif text-white mb-2">
                  Chef Devendra Arumugam
                </h3>
                <p className="text-xs text-[#C8BFB2] font-light leading-relaxed mb-4">
                  Born into a hereditary spice lineage in Tamil Nadu and refined across Michelin institutions in Southeast Asia, Chef Devendra commands our 800°C coconut-husk tandoor hearth, ancestral stone sil-batta grinding rituals, and 48-hour brass degchi reductions.
                </p>
                <blockquote className="p-4 rounded-2xl bg-[#1C1510] border border-[#332418] text-xs text-[#E5DFC5] italic font-serif leading-relaxed mb-4">
                  “Spices are not merely heat; they are sacred planetary resonances and maritime stories preserved across a thousand years of ocean trade.”
                </blockquote>
              </div>

              <div className="pt-4 border-t border-[#261A13] flex items-center justify-between">
                <span className="text-[11px] text-[#8C8274]">
                  Signature: Charred Coral Trout &amp; Wagyu Rendang Tok
                </span>
                <button
                  type="button"
                  onClick={() => setIsChatOpen(true)}
                  className="text-xs text-[#E5A93C] hover:underline cursor-pointer flex items-center gap-1 font-medium"
                >
                  <span>Consult Chef via AI Concierge ↗</span>
                </button>
              </div>
            </div>

            {/* Sommelier Card */}
            <div className="group rounded-3xl border border-[#302319] bg-[#140F0B] p-6 sm:p-8 flex flex-col justify-between hover:border-[#D49E47] transition-all duration-300 shadow-2xl relative overflow-hidden">
              <div>
                {/* Visual Editorial Portrait Container */}
                <div className="aspect-[16/11] rounded-2xl overflow-hidden mb-6 relative bg-[#1E1611] border border-[#3A2A1E]">
                  <img
                    src="https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=1200&q=80"
                    alt="Priya Ananthasivam — Master Sommelier & Vedic Elixir Alchemist"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top filter contrast-110 brightness-90 group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#140F0B] via-transparent to-black/30" />
                  <span className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-[10px] font-mono text-[#E5A93C] border border-[#D49E47]/40">
                    Vedic Botanical Alchemist
                  </span>
                  <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[11px] text-white/90">
                    <span className="font-serif italic">Curator of Ancient Cellar Allocations</span>
                    <span className="text-[#E5A93C] font-mono">Biodynamic &amp; Toddy Crus</span>
                  </div>
                </div>

                <span className="text-xs uppercase tracking-widest text-[#D49E47] font-semibold block mb-1">
                  Head Sommelier &amp; Master of Vedic Elixirs
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif text-white mb-2">
                  Priya Ananthasivam
                </h3>
                <p className="text-xs text-[#C8BFB2] font-light leading-relaxed mb-4">
                  Overseeing our 450-bin spice route cellar, Priya champions unfiltered biodynamic macerated orange wines, rare Georgian amphora vintages, and cold-distilled non-alcoholic hydrosols of vetiver root, torch ginger flower, and wild betel vine.
                </p>
                <blockquote className="p-4 rounded-2xl bg-[#1C1510] border border-[#332418] text-xs text-[#E5DFC5] italic font-serif leading-relaxed mb-4">
                  “A true pairing never subdues the spice; it harmonizes with its aromatic frequency, illuminating the earthen minerals of the vine.”
                </blockquote>
              </div>

              <div className="pt-4 border-t border-[#261A13] flex items-center justify-between">
                <span className="text-[11px] text-[#8C8274]">
                  Specialty: Friuli Orange Wines &amp; Vetiver Hydrosols
                </span>
                <button
                  type="button"
                  onClick={() => setIsChatOpen(true)}
                  className="text-xs text-[#E5A93C] hover:underline cursor-pointer flex items-center gap-1 font-medium"
                >
                  <span>Ask Sommelier via AI Concierge ↗</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          GRAND ARCHITECTURAL 5-COLUMN FOOTER
          ========================================================================= */}
      <footer className="pt-24 pb-12 border-t border-[#251C15] bg-[#080605] relative">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 text-xs text-left mb-16">
          {/* Column 1: Brand & Legacy */}
          <div>
            <span className="text-[10px] uppercase font-mono tracking-widest text-[#D49E47] block mb-3">
              Brand &amp; Heritage Legacy
            </span>
            <span className="font-serif tracking-[0.18em] uppercase text-lg text-white font-medium block mb-1">
              ATELIER SUVARNA
            </span>
            <p className="text-[#8C8274] font-light leading-relaxed">
              Where ancient Chola temple metallurgy and Maritime Straits spice cookery meet in sacred dining rituals.
            </p>
          </div>

          {/* Column 2: Location & Contact */}
          <div>
            <span className="text-[10px] uppercase font-mono tracking-widest text-[#D49E47] block mb-3">
              Coordinates &amp; Location
            </span>
            <span className="font-sans uppercase text-xs font-semibold text-white block mb-1">
              THE SANCTUARY
            </span>
            <p className="text-[#B3A999] font-light leading-relaxed">
              88 Suvarna Promenade, Heritage Quarter<br />
              George Town, Penang / Straits of Malacca<br />
              +60 4 261 8899<br />
              <a href="mailto:reservations@ateliersuvarna.com" className="hover:text-[#E5A93C] transition-colors">
                reservations@ateliersuvarna.com
              </a>
            </p>
          </div>

          {/* Column 3: Service Hours */}
          <div>
            <span className="text-[10px] uppercase font-mono tracking-widest text-[#D49E47] block mb-3">
              Sacred Service Hours
            </span>
            <span className="font-sans uppercase text-xs font-semibold text-white block mb-1">
              THE HEARTH
            </span>
            <p className="text-[#B3A999] font-light leading-relaxed">
              Wednesday – Sunday<br />
              Sunset Turn: 17:30 – 20:15<br />
              Royal Twilight: 20:45 – 23:30<br />
              Closed Monday &amp; Tuesday
            </p>
          </div>

          {/* Column 4: Private Salons */}
          <div>
            <span className="text-[10px] uppercase font-mono tracking-widest text-[#D49E47] block mb-3">
              Private Dining &amp; Salons
            </span>
            <span className="font-sans uppercase text-xs font-semibold text-white block mb-1">
              THE SALONS
            </span>
            <p className="text-[#B3A999] font-light leading-relaxed mb-2">
              Full Atelier Buyouts &amp; Auspicious Banquets<br />
              concierge@ateliersuvarna.com
            </p>
            <button
              type="button"
              onClick={openReservationModal}
              className="text-[#E5A93C] underline hover:text-white transition-colors cursor-pointer"
            >
              Inquire for Private Salon Buyout
            </button>
          </div>

          {/* Column 5: Cellar Allocations Newsletter */}
          <div>
            <span className="text-[10px] uppercase font-mono tracking-widest text-[#D49E47] block mb-3">
              Cellar Allocations (Journal)
            </span>
            <span className="font-sans uppercase text-xs font-semibold text-white block mb-1">
              THE ALLOCATIONS
            </span>
            <p className="text-[#8C8274] font-light mb-3">
              Subscribe for seasonal lunar tasting releases and rare spice route vintage allocations.
            </p>
            <form onSubmit={handleNewsletterSubmit} className="flex gap-2">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="Email Address"
                className="bg-[#140F0B] border border-[#302319] rounded-full px-3.5 py-2 text-xs text-white focus:outline-none focus:border-[#D49E47] w-full"
              />
              <button
                type="submit"
                className="btn-ochre-glow px-4 py-2 rounded-full text-white text-xs font-medium uppercase tracking-wider transition-colors shrink-0 cursor-pointer"
              >
                Join
              </button>
            </form>
            {newsletterStatus === "success" && (
              <span className="text-[10px] text-[#E5A93C] block mt-1.5">
                ✓ Enrolled in Suvarna Cellar Allocations
              </span>
            )}
          </div>
        </div>

        {/* Real Glowing Hearth Fire Embers Strip */}
        <div className="relative mt-8 w-full h-24 overflow-hidden pointer-events-none">
          <img
            src="https://images.unsplash.com/photo-1543007630-9710e4a00a20?auto=format&fit=crop&w=2400&q=80"
            alt="Glowing tandoor fire embers"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-bottom filter contrast-125 brightness-95 opacity-60"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080605] via-transparent to-[#080605]" />
        </div>

        {/* Bottom Legal Line */}
        <div className="max-w-7xl mx-auto px-6 pt-6 flex flex-col md:flex-row items-center justify-between text-[10px] font-mono tracking-wider text-[#665B4F] gap-4">
          <span>© 2026 ATELIER SUVARNA. ALL RIGHTS RESERVED. CHOLA SPICE HERITAGE.</span>
          <div className="flex items-center gap-6">
            <a href="#" className="hover:text-white transition-colors">Instagram</a>
            <a href="#" className="hover:text-white transition-colors">Spice Gazette</a>
            <a href="#" className="hover:text-white transition-colors">Press &amp; Accolades</a>
          </div>
          <div className="flex items-center gap-6">
            <a href="#" className="hover:text-white transition-colors">Privacy Policy</a>
            <a href="#" className="hover:text-white transition-colors">Terms of Reservation</a>
            <a href="#" className="hover:text-white transition-colors">Accessibility</a>
          </div>
        </div>
      </footer>

      {/* =========================================================================
          PERSISTENT FLOATING AI CONCIERGE BUTTON
          ========================================================================= */}
      <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => setIsChatOpen(true)}
          className="group flex items-center gap-3 px-4 sm:px-5 py-3 sm:py-3.5 rounded-full bg-[#120E0B]/95 backdrop-blur-2xl border border-[#D49E47]/60 text-white shadow-2xl hover:bg-[#D49E47] hover:text-[#0A0807] transition-all duration-300 cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[#E5A93C] group-hover:bg-[#0A0807] animate-pulse" />
          <div className="flex flex-col text-left">
            <span className="text-xs font-semibold uppercase tracking-wider">
              AI Concierge
            </span>
            <span className="text-[10px] text-[#A69C8E] group-hover:text-[#0A0807]/90 font-mono">
              Google Maps · Spice Sommelier for {userProfile.name}
            </span>
          </div>
          <Sparkles className="w-4 h-4 text-[#E5A93C] group-hover:text-[#0A0807] transition-colors" />
        </button>
      </div>

      {/* =========================================================================
          MODALS: RESERVATION, WAITLIST, 11-COURSE MENU DRAWER, CELLAR DRAWER
          ========================================================================= */}

      {/* MODAL 1: RESERVATION CONCIERGE DIALOG */}
      {isReserveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-xl bg-[#140F0B] border border-[#35251B] rounded-3xl p-6 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsReserveModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-full text-[#8C8274] hover:text-white hover:bg-[#201711] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            {!bookingConfirmed ? (
              <div>
                <span className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-2">
                  Atelier Suvarna Hospitality
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif text-white mb-2">
                  Complete Your Table Reservation
                </h3>
                <p className="text-xs text-[#A89E90] font-light mb-6">
                  Please review your journey specifications and provide guest details for kansa table allocation.
                </p>

                <form onSubmit={handleBookingSubmit} className="space-y-4 text-left">
                  <div className="p-4 rounded-2xl bg-[#1A130E] border border-[#2E2017] space-y-2 text-xs">
                    <div className="flex justify-between text-[#8C8274]">
                      <span>Selected Date:</span>
                      <span className="text-white font-medium">{selectedDate}</span>
                    </div>
                    <div className="flex justify-between text-[#8C8274]">
                      <span>Party Size:</span>
                      <span className="text-white font-medium">{selectedParty}</span>
                    </div>
                    <div className="flex justify-between text-[#8C8274]">
                      <span>Experience Progression:</span>
                      <span className="text-[#E5A93C] font-medium">{selectedExperience}</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                      Seating Time
                    </label>
                    <select
                      value={selectedTime}
                      onChange={(e) => setSelectedTime(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47]"
                    >
                      <option value="17:30 (First Seating)">17:30 (First Seating — Sunset Glow)</option>
                      <option value="20:45 (Second Seating)">20:45 (Second Seating — Royal Twilight Hearth)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                        Primary Guest Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Rohan Deshmukh"
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                      />
                    </div>
                    <div>
                      <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder="rohan@example.com"
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                      Contact Telephone / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="+60 12 384 9901"
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                    />
                  </div>

                  <div>
                    <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                      Dietary Allergies &amp; Vedic Preferences
                    </label>
                    <textarea
                      rows={2}
                      value={dietaryNotes}
                      onChange={(e) => setDietaryNotes(e.target.value)}
                      placeholder="e.g. Jain / Vedic vegetarian, pescatarian, shellfish sensitivity, or royal anniversary"
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-xs text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="btn-ochre-glow w-full py-4 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer shadow-lg"
                    >
                      Authorize &amp; Reserve Counter Seats
                    </button>
                    <p className="mt-3 text-[11px] text-center text-[#786D60]">
                      No upfront deposit required. Formal confirmation notice dispatched immediately.
                    </p>
                  </div>
                </form>
              </div>
            ) : (
              /* Confirmation Slip */
              <div className="text-center py-4">
                <div className="w-14 h-14 rounded-full bg-[#D49E47]/20 border border-[#D49E47] text-[#E5A93C] flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <span className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-1">
                  Confirmed Table Allocation
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif text-white mb-2">
                  We Await You at the Sacred Hearth
                </h3>
                <p className="text-xs text-[#B3A999] font-light max-w-md mx-auto mb-6">
                  Your seat has been reserved at Atelier Suvarna. A formal royal itinerary with navigation coordinates has been sent to {guestEmail}.
                </p>

                <div className="p-5 rounded-2xl bg-[#1A130E] border border-[#2E2017] text-left text-xs space-y-2 mb-6">
                  <div className="flex justify-between items-center pb-2 border-b border-white/10">
                    <span className="text-[#8C8274]">Reservation Code:</span>
                    <span className="font-mono text-base font-bold text-[#E5A93C]">{reservationCode}</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Guest:</span>
                    <span className="text-white">{guestName}</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Date &amp; Time:</span>
                    <span className="text-white">{selectedDate} — {selectedTime}</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Party &amp; Menu:</span>
                    <span className="text-white">{selectedParty} · {selectedExperience}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      alert(`Reservation ${reservationCode} calendar event generated.`);
                    }}
                    className="flex-1 py-3 rounded-full border border-[#38281D] text-xs uppercase tracking-widest text-white hover:border-[#D49E47] transition-colors flex items-center justify-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5 text-[#E5A93C]" />
                    Save to Calendar (.ics)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsReserveModalOpen(false)}
                    className="btn-ochre-glow flex-1 py-3 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: JOIN PRIORITY WAITLIST DIALOG (REQUESTED FEATURE) */}
      {isWaitlistModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-xl bg-[#140F0B] border border-[#35251B] rounded-3xl p-6 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto text-left">
            <button
              type="button"
              onClick={() => setIsWaitlistModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-full text-[#8C8274] hover:text-white hover:bg-[#201711] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            {!waitlistSubmitted ? (
              <div>
                <span className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold flex items-center gap-1.5 mb-2">
                  <Bell className="w-3.5 h-3.5" />
                  Priority Waitlist Allocation
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif text-white mb-2">
                  Join the Suvarna Waitlist
                </h3>
                <p className="text-xs text-[#A89E90] font-light mb-6 leading-relaxed">
                  Our fourteen counter seats fill swiftly sixty days ahead. When a table allocation releases due to itinerary adjustments, our concierge immediately contacts waitlisted guests in strict priority sequence.
                </p>

                <form onSubmit={handleWaitlistSubmit} className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#1A130E] border border-[#2E2017] space-y-2 text-xs">
                    <div className="flex justify-between text-[#8C8274]">
                      <span>Target Night:</span>
                      <span className="text-[#E5A93C] font-medium font-mono">{waitlistDate}</span>
                    </div>
                    <div className="flex justify-between text-[#8C8274]">
                      <span>Party Size:</span>
                      <span className="text-white font-medium">{waitlistParty}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={waitlistName}
                        onChange={(e) => setWaitlistName(e.target.value)}
                        placeholder="Rohan Deshmukh"
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                      />
                    </div>
                    <div>
                      <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={waitlistEmail}
                        onChange={(e) => setWaitlistEmail(e.target.value)}
                        placeholder="rohan@example.com"
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                        Mobile Phone (for instant SMS / WhatsApp) *
                      </label>
                      <input
                        type="tel"
                        required
                        value={waitlistPhone}
                        onChange={(e) => setWaitlistPhone(e.target.value)}
                        placeholder="+60 12 384 9901"
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-sm text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                      />
                    </div>
                    <div>
                      <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                        Preferred Seating
                      </label>
                      <select
                        value={waitlistSeating}
                        onChange={(e) => setWaitlistSeating(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-xs text-white focus:outline-none focus:border-[#D49E47]"
                      >
                        <option value="Any Seating (First available release)">Any Seating (First available release)</option>
                        <option value="17:30 (First Seating — Sunset Glow)">17:30 (First Seating)</option>
                        <option value="20:45 (Second Seating — Royal Twilight)">20:45 (Second Seating)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                      Notification Notice Flexibility
                    </label>
                    <select
                      value={waitlistNotice}
                      onChange={(e) => setWaitlistNotice(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-xs text-white focus:outline-none focus:border-[#D49E47]"
                    >
                      <option value="Same-day or up to 24h prior">Same-day or up to 24 hours prior (Maximum release probability)</option>
                      <option value="Up to 48 hours prior">Up to 48 hours prior only</option>
                      <option value="Weekend notice only">Weekend notice only</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs uppercase tracking-wider text-[#8C8274] block mb-1">
                      Dietary Allergies or Special Occasion Notes
                    </label>
                    <textarea
                      rows={2}
                      value={waitlistNotes}
                      onChange={(e) => setWaitlistNotes(e.target.value)}
                      placeholder="e.g. Pescatarian, Vedic vegetarian, celebrating 10th anniversary, staying at E&O Hotel nearby"
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C1510] border border-[#332418] text-xs text-white focus:outline-none focus:border-[#D49E47] placeholder:text-[#55463A]"
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="btn-ochre-glow w-full py-4 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer shadow-lg flex items-center justify-center gap-2"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>Enter Priority Waitlist Registry</span>
                    </button>
                    <p className="mt-3 text-[11px] text-center text-[#786D60]">
                      Waitlist registration carries zero financial commitment. You are granted 20 minutes to confirm once contacted.
                    </p>
                  </div>
                </form>
              </div>
            ) : (
              /* Waitlist Confirmation Ticket */
              <div className="text-center py-4 animate-fadeIn">
                <div className="w-14 h-14 rounded-full bg-[#D49E47]/20 border border-[#D49E47] text-[#E5A93C] flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <span className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-1">
                  Waitlist Position Secured
                </span>
                <h3 className="text-2xl sm:text-3xl font-serif text-white mb-2">
                  You Are on the Priority List
                </h3>
                <p className="text-xs text-[#B3A999] font-light max-w-md mx-auto mb-6">
                  Thank you, {waitlistName}. Should seats open on {waitlistDate}, our concierge will dispatch an instant priority alert via WhatsApp/SMS to {waitlistPhone} and email to {waitlistEmail}.
                </p>

                <div className="p-5 rounded-2xl bg-[#1A130E] border border-[#2E2017] text-left text-xs space-y-2 mb-6">
                  <div className="flex justify-between items-center pb-2 border-b border-white/10">
                    <span className="text-[#8C8274]">Waitlist Reference:</span>
                    <span className="font-mono text-base font-bold text-[#E5A93C]">{waitlistCode}</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Current Queue Status:</span>
                    <span className="text-white font-medium">Position #{waitlistPosition} on Priority Queue</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Target Date &amp; Seating:</span>
                    <span className="text-white">{waitlistDate} · {waitlistSeating}</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Party:</span>
                    <span className="text-white">{waitlistParty}</span>
                  </div>
                  <div className="flex justify-between text-[#8C8274]">
                    <span>Notification Window:</span>
                    <span className="text-[#E5A93C]">{waitlistNotice}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsWaitlistModalOpen(false)}
                  className="btn-ochre-glow w-full py-3.5 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: 11-COURSE SPICE REPERTOIRE DRAWER */}
      {isMenuModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-3xl bg-[#140F0B] border border-[#35251B] rounded-3xl p-6 sm:p-10 shadow-2xl max-h-[88vh] overflow-y-auto text-left">
            <button
              type="button"
              onClick={() => setIsMenuModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-full text-[#8C8274] hover:text-white hover:bg-[#201711] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-8">
              <span className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-2">
                Atelier Suvarna · Autumn 2026
              </span>
              <h3 className="text-3xl sm:text-4xl font-serif text-white mb-2">
                The 11-Course Ancient Repertoire
              </h3>
              <p className="text-xs text-[#B3A999] font-light max-w-xl">
                Eleven progressive courses uniting Chola dynasty bronze metallurgy, stone-ground Chettinad rempah, and Malayan open-hearth coconut cookery.
              </p>
            </div>

            <div className="space-y-5">
              {COURSES.map((course) => (
                <div
                  key={course.number}
                  className="p-5 rounded-2xl border border-[#261A13] bg-[#1A130E]/70 hover:border-[#D49E47]/50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-4 mb-2">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs text-[#D49E47] font-semibold">
                        Course {course.number}
                      </span>
                      <h4 className="text-base sm:text-lg font-serif text-white">
                        {course.name}
                      </h4>
                    </div>
                    <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-[#251B14] text-[#A69C8E] border border-white/5 whitespace-nowrap">
                      {course.rasa}
                    </span>
                  </div>

                  <p className="text-xs text-[#C8BFB2] font-light leading-relaxed mb-3">
                    {course.description}
                  </p>

                  <div className="pt-2 border-t border-[#231710] flex flex-col sm:flex-row sm:items-center justify-between text-[11px] gap-2">
                    <div className="flex items-center gap-1.5 text-[#E5A93C]">
                      <Wine className="w-3 h-3" />
                      <span>Pairing: {course.pairing}</span>
                    </div>
                    <span className="text-[#8C8274] italic">Technique: {course.technique}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 pt-6 border-t border-[#261A13] flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-[#8C8274]">
                Tasting Menu: RM 1,180 (€240) · Cellar Pairing: RM 680 · Temperance: RM 380
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsMenuModalOpen(false);
                  openReservationModal();
                }}
                className="btn-ochre-glow px-6 py-3 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer"
              >
                Reserve This Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: CELLAR RESERVE VINTAGES DRAWER */}
      {isCellarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-2xl bg-[#140F0B] border border-[#35251B] rounded-3xl p-6 sm:p-10 shadow-2xl max-h-[88vh] overflow-y-auto text-left">
            <button
              type="button"
              onClick={() => setIsCellarModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-full text-[#8C8274] hover:text-white hover:bg-[#201711] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-8">
              <span className="text-xs uppercase tracking-[0.3em] text-[#D49E47] font-semibold block mb-2 flex items-center gap-1.5">
                <Wine className="w-3.5 h-3.5" />
                The Subterranean Spice Vault
              </span>
              <h3 className="text-3xl sm:text-4xl font-serif text-white mb-2">
                Cellar Allocations &amp; Pairings
              </h3>
              <p className="text-xs text-[#B3A999] font-light max-w-xl leading-relaxed">
                Curated by Head Sommelier Priya Ananthasivam. Low-intervention natural orange macerations, wild palm ferments, and cold-distilled Vedic botanical hydrosols.
              </p>
            </div>

            <div className="space-y-4">
              {CELLAR_VINTAGES.map((wine, idx) => (
                <div
                  key={idx}
                  className="p-5 rounded-2xl border border-[#261A13] bg-[#1A130E]/70 hover:border-[#D49E47]/50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-4 mb-1">
                    <div>
                      <span className="text-xs font-mono text-[#D49E47] font-semibold mr-2">{wine.vintage}</span>
                      <h4 className="text-base font-serif text-white inline">{wine.name}</h4>
                    </div>
                    <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-[#251B14] text-[#E5A93C] border border-[#D49E47]/30 whitespace-nowrap">
                      {wine.allocation}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8C8274] mb-2">
                    {wine.region} · {wine.varietal}
                  </div>
                  <p className="text-xs text-[#C4BDAF] font-light leading-relaxed">
                    {wine.sommelierNotes}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-8 pt-6 border-t border-[#261A13] flex flex-col sm:flex-row items-center justify-between gap-4">
              <span className="text-xs text-[#8C8274]">
                Full 450-bin cellar list presented at table.
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsCellarModalOpen(false);
                  openReservationModal();
                }}
                className="btn-ochre-glow px-6 py-3 rounded-full text-white text-xs uppercase tracking-widest font-semibold cursor-pointer"
              >
                Inquire &amp; Reserve Table
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-turn Personalized Gemini Concierge with Google Maps Grounding */}
      <ConciergeChat
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        userProfile={userProfile}
        setUserProfile={setUserProfile}
        onApplyProfileToBooking={openReservationModal}
      />
    </main>
  );
}
