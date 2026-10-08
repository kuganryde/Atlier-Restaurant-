import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  MapPin,
  Wine,
  Zap,
  Utensils,
  ExternalLink,
  LocateFixed,
  Sliders,
  ChevronDown,
  RefreshCw,
  UserCheck,
  Compass,
} from 'lucide-react';

export interface UserProfile {
  name: string;
  occasion: string;
  dietary: string;
  preferences: string;
  origin: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  modelUsed?: string;
  mapsSources?: Array<{
    title: string;
    uri?: string;
    snippet?: string;
  }>;
}

interface ConciergeChatProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  setUserProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  onApplyProfileToBooking?: () => void;
}

const PRESET_PROFILES: { label: string; profile: UserProfile }[] = [
  {
    label: 'Chettinad Spice & Grand Cru Collector',
    profile: {
      name: 'Rohan Deshmukh',
      occasion: 'Royal Celebration Banquet',
      dietary: 'None (ardent explorer of spice)',
      preferences: 'Stone-crushed Tellicherry pepper, aged tamarind, wild coconut rempah, mineral orange wines & Rhône reds',
      origin: 'Kuala Lumpur / George Town Heritage Quarter',
    },
  },
  {
    label: 'Vedic Sattvic & Botanical Rasas',
    profile: {
      name: 'Ananya Swaminathan',
      occasion: 'Auspicious Lunar Gathering',
      dietary: 'Vedic Vegetarian (no root alliums, pure cold-pressed coconut oil, temple ghee)',
      preferences: 'Torch ginger flower, kokum broths, palm jaggery cardamom extractions, temperance infusions',
      origin: 'Singapore / Chennai',
    },
  },
  {
    label: 'Straits Seafood & Natural Wines',
    profile: {
      name: 'Adrian Lee-Venkatesh',
      occasion: 'Anniversary Dinner',
      dietary: 'Pescatarian, loves wild sea herbs',
      preferences: 'Langkawi blue swimmer crab, charred calamansi, low-intervention dry Rieslings and skin-contact macerations',
      origin: 'Penang Island',
    },
  },
];

export const ConciergeChat: React.FC<ConciergeChatProps> = ({
  isOpen,
  onClose,
  userProfile,
  setUserProfile,
  onApplyProfileToBooking,
}) => {
  const [roleType, setRoleType] = useState<'sommelier' | 'maps_guide' | 'fast_concierge' | 'menu_architect'>('sommelier');
  const [modelPreference, setModelPreference] = useState<'gemini-3.5-flash' | 'gemini-3.1-flash-lite' | 'gemini-3.1-pro-preview'>('gemini-3.5-flash');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize with personalized welcome message
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          id: 'welcome-1',
          role: 'assistant',
          content: `Vanakkam & Selamat Datang to Atelier Suvarna, ${userProfile.name || 'esteemed guest'}. I am your dedicated AI Concierge & Spice Route Sommelier.
          
How may I curate your sacred feast today? I can guide you through our **11-course Ancient Indian-Malaysian Spice Repertoire**, recommend **temple brass pairings & biodynamic vintages**, provide **Google Maps transit & luxury colonial heritage stays in George Town & Kuala Lumpur**, or answer bespoke booking inquiries.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          modelUsed: 'gemini-3.5-flash',
        },
      ]);
    }
  }, [userProfile.name]);

  // Auto-scroll on new message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Request browser location for accurate Maps Grounding
  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('Geolocation unsupported on this browser');
      return;
    }
    setLocationStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setLocationStatus('Location acquired for Maps');
        setTimeout(() => setLocationStatus(''), 3000);
      },
      (err) => {
        console.warn('Geolocation declined:', err);
        setLocationStatus('Location access declined');
        setTimeout(() => setLocationStatus(''), 3000);
      }
    );
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInputValue('');
    setIsLoading(true);

    const isMapsRole = roleType === 'maps_guide' || text.toLowerCase().includes('map') || text.toLowerCase().includes('direction') || text.toLowerCase().includes('hotel') || text.toLowerCase().includes('transit') || text.toLowerCase().includes('chalet') || text.toLowerCase().includes('airport');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: newMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          roleType,
          modelPreference: isMapsRole ? 'gemini-3.5-flash' : modelPreference,
          userProfile,
          userLocation,
          enableMaps: isMapsRole,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Server responded with ${response.status}`);
      }

      const data = await response.json();

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: data.text || 'I have curated this recommendation for you.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: data.modelUsed,
        mapsSources: data.mapsSources || [],
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Unable to connect to the concierge';
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: `Apologies, ${userProfile.name || 'guest'}. I encountered an issue: ${errorMessage}. Please verify your connection or try again.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearHistory = () => {
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: `Conversation restarted. Ready to curate your Atelier Ochre experience for ${userProfile.name || 'you'}.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: modelPreference,
      },
    ]);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-2xl bg-[#141210] border border-[#2F2A26] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col h-[90vh] sm:h-[650px] overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[#24201D] bg-[#191714] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#D97736]/20 border border-[#D97736]/50 flex items-center justify-center text-[#D97736]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif text-base sm:text-lg text-white font-medium">
                  Atelier Suvarna Concierge
                </h3>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-[#D97736]/20 text-[#D97736] border border-[#D97736]/30">
                  {roleType === 'maps_guide'
                    ? 'Spice Route Maps'
                    : roleType === 'fast_concierge'
                    ? 'Fast Lite'
                    : 'Gemini 3.5'}
                </span>
              </div>
              <p className="text-[11px] text-[#8E8678]">
                Personalized for <span className="text-[#F3EFE6] font-medium">{userProfile.name || 'Guest'}</span> · {userProfile.occasion || 'Evening'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowProfileDrawer(!showProfileDrawer)}
              title="Personalize Profile"
              className={`p-2 rounded-full border transition-colors ${
                showProfileDrawer
                  ? 'bg-[#D97736] text-white border-[#D97736]'
                  : 'bg-[#221F1B] border-[#36302B] text-[#9E9689] hover:text-white'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClearHistory}
              title="Clear Thread"
              className="p-2 rounded-full bg-[#221F1B] border border-[#36302B] text-[#9E9689] hover:text-white transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-[#221F1B] border border-[#36302B] text-[#9E9689] hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Role Selector Tabs */}
        <div className="bg-[#12100E] border-b border-[#221F1C] px-3 py-2 flex items-center gap-2 overflow-x-auto text-xs">
          <button
            type="button"
            onClick={() => {
              setRoleType('sommelier');
              setModelPreference('gemini-3.5-flash');
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${
              roleType === 'sommelier'
                ? 'bg-[#D97736] text-white font-medium'
                : 'text-[#8E8678] hover:text-white hover:bg-[#1E1B18]'
            }`}
          >
            <Wine className="w-3.5 h-3.5" />
            <span>Sommelier &amp; Cellar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRoleType('maps_guide');
              setModelPreference('gemini-3.5-flash');
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${
              roleType === 'maps_guide'
                ? 'bg-[#D97736] text-white font-medium'
                : 'text-[#8E8678] hover:text-white hover:bg-[#1E1B18]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Spice Route &amp; Penang Maps</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRoleType('menu_architect');
              setModelPreference('gemini-3.5-flash');
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${
              roleType === 'menu_architect'
                ? 'bg-[#D97736] text-white font-medium'
                : 'text-[#8E8678] hover:text-white hover:bg-[#1E1B18]'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            <span>Menu Architect</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRoleType('fast_concierge');
              setModelPreference('gemini-3.1-flash-lite');
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${
              roleType === 'fast_concierge'
                ? 'bg-[#D97736] text-white font-medium'
                : 'text-[#8E8678] hover:text-white hover:bg-[#1E1B18]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Fast Policy (Lite)</span>
          </button>
        </div>

        {/* Collapsible Personalization Drawer */}
        {showProfileDrawer && (
          <div className="p-4 bg-[#191714] border-b border-[#2C2723] animate-fadeIn">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs uppercase tracking-wider text-[#D97736] font-semibold flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5" />
                Guest Dossier Personalization
              </span>
              <button
                type="button"
                onClick={() => setShowProfileDrawer(false)}
                className="text-xs text-[#8E8678] hover:text-white"
              >
                Close
              </button>
            </div>

            {/* Presets */}
            <div className="mb-3">
              <span className="text-[10px] uppercase text-[#736C61] block mb-1.5">Quick Palate Presets:</span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PROFILES.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setUserProfile(p.profile)}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-[#23201D] border border-[#37312C] text-[#C4BDAF] hover:border-[#D97736] hover:text-[#D97736] transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[10px] text-[#736C61] uppercase block mb-0.5">Guest Name</label>
                <input
                  type="text"
                  value={userProfile.name}
                  onChange={(e) => setUserProfile({ ...userProfile, name: e.target.value })}
                  placeholder="e.g. Julian Voss"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#141210] border border-[#2F2A26] text-white focus:outline-none focus:border-[#D97736]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#736C61] uppercase block mb-0.5">Occasion</label>
                <input
                  type="text"
                  value={userProfile.occasion}
                  onChange={(e) => setUserProfile({ ...userProfile, occasion: e.target.value })}
                  placeholder="e.g. 5th Anniversary"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#141210] border border-[#2F2A26] text-white focus:outline-none focus:border-[#D97736]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#736C61] uppercase block mb-0.5">Dietary Constraints</label>
                <input
                  type="text"
                  value={userProfile.dietary}
                  onChange={(e) => setUserProfile({ ...userProfile, dietary: e.target.value })}
                  placeholder="e.g. Pescatarian, no dairy"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#141210] border border-[#2F2A26] text-white focus:outline-none focus:border-[#D97736]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#736C61] uppercase block mb-0.5">Palate &amp; Wine Notes</label>
                <input
                  type="text"
                  value={userProfile.preferences}
                  onChange={(e) => setUserProfile({ ...userProfile, preferences: e.target.value })}
                  placeholder="e.g. Smoked wood, dry mineral whites"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#141210] border border-[#2F2A26] text-white focus:outline-none focus:border-[#D97736]"
                />
              </div>
            </div>

            {/* Geolocation Button */}
            <div className="mt-3 flex items-center justify-between text-xs pt-2 border-t border-[#23201D]">
              <button
                type="button"
                onClick={requestLocation}
                className="inline-flex items-center gap-1.5 text-[#D97736] hover:underline cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>Sync Real Geolocation for Penang &amp; Straits Transit</span>
              </button>
              {locationStatus && <span className="text-[11px] text-[#8E8678]">{locationStatus}</span>}
            </div>
          </div>
        )}

        {/* Scrollable Message Thread */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-2 mb-1 text-[10px] text-[#6E675D]">
                <span>{msg.role === 'user' ? (userProfile.name || 'You') : 'Atelier Suvarna Concierge'}</span>
                <span>·</span>
                <span>{msg.timestamp}</span>
                {msg.modelUsed && (
                  <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-black/40 text-[#D97736]">
                    {msg.modelUsed}
                  </span>
                )}
              </div>

              <div
                className={`max-w-[85%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#D97736] text-white rounded-br-none shadow-md'
                    : 'bg-[#1C1A17] text-[#EDE7DC] border border-[#2B2724] rounded-bl-none shadow-md'
                }`}
              >
                <div className="whitespace-pre-line space-y-2">{msg.content}</div>

                {/* Google Maps Grounding Links (if present) */}
                {msg.mapsSources && msg.mapsSources.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
                    <span className="text-[11px] font-medium text-[#D97736] uppercase tracking-wider flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      Google Maps Grounded Locations &amp; Reviews:
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {msg.mapsSources.map((source, sIdx) => (
                        <a
                          key={sIdx}
                          href={source.uri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(source.title)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between p-2 rounded-lg bg-black/30 border border-white/5 hover:border-[#D97736] text-[#F3EFE6] hover:text-[#D97736] transition-colors"
                        >
                          <div className="flex flex-col">
                            <span className="font-medium text-xs flex items-center gap-1">
                              {source.title}
                              <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                            </span>
                            {source.snippet && (
                              <span className="text-[10px] text-[#9C9487] line-clamp-1 italic">
                                "{source.snippet}"
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[#D97736] font-mono whitespace-nowrap pl-2">
                            Open Maps ↗
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-[#8E8678] italic p-2">
              <Sparkles className="w-3.5 h-3.5 text-[#D97736] animate-spin" />
              <span>Consulting spice route archives and heritage navigation...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggestion Prompts */}
        <div className="px-4 py-2 bg-[#12100E] border-t border-[#1F1C19] flex gap-2 overflow-x-auto text-[11px]">
          <button
            type="button"
            onClick={() => handleSendMessage("What are the best luxury heritage hotels in George Town Penang near Atelier Suvarna?")}
            className="px-3 py-1 rounded-full bg-[#1A1815] border border-[#2B2724] text-[#C4BDAF] hover:border-[#D97736] hover:text-[#D97736] whitespace-nowrap transition-colors"
          >
            🗺️ George Town Heritage Mansions (Maps)
          </button>
          <button
            type="button"
            onClick={() => handleSendMessage(`Please customize the 11-course Ancient Repertoire for ${userProfile.name || 'our party'} with ${userProfile.dietary || 'no dietary restrictions'}.`)}
            className="px-3 py-1 rounded-full bg-[#1A1815] border border-[#2B2724] text-[#C4BDAF] hover:border-[#D97736] hover:text-[#D97736] whitespace-nowrap transition-colors"
          >
            🍴 Personalize 11-Course Repertoire
          </button>
          <button
            type="button"
            onClick={() => handleSendMessage("What natural orange wines and non-alcoholic Vedic rasas pair with the Wagyu Cheek Rendang?")}
            className="px-3 py-1 rounded-full bg-[#1A1815] border border-[#2B2724] text-[#C4BDAF] hover:border-[#D97736] hover:text-[#D97736] whitespace-nowrap transition-colors"
          >
            🍷 Wine &amp; Toddy Pairings
          </button>
          <button
            type="button"
            onClick={() => handleSendMessage("What is the arrival schedule, dress code, and kansa tableware philosophy?")}
            className="px-3 py-1 rounded-full bg-[#1A1815] border border-[#2B2724] text-[#C4BDAF] hover:border-[#D97736] hover:text-[#D97736] whitespace-nowrap transition-colors"
          >
            ⚡ Fast Booking &amp; Dress Code
          </button>
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="p-3 sm:p-4 bg-[#161412] border-t border-[#23201D] flex items-center gap-2"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={`Ask our sommelier or spice route navigator (${userProfile.name ? `tailored for ${userProfile.name}` : 'curated for you'})...`}
            className="flex-1 px-4 py-2.5 rounded-full bg-[#1E1B18] border border-[#332E2A] text-xs sm:text-sm text-white placeholder:text-[#615A50] focus:outline-none focus:border-[#D97736]"
          />
          <button
            type="submit"
            disabled={isLoading || !inputValue.trim()}
            className="p-2.5 sm:px-5 sm:py-2.5 rounded-full bg-[#D97736] text-white hover:bg-[#c46425] disabled:opacity-40 transition-colors flex items-center justify-center cursor-pointer shadow-md"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
