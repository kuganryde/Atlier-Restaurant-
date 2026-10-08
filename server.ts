import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

app.use(express.json());

// Initialize Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface ChatMessage {
  role: 'user' | 'model' | 'assistant';
  content: string;
}

interface UserProfile {
  name?: string;
  occasion?: string;
  dietary?: string;
  preferences?: string;
  origin?: string;
}

interface LatLng {
  latitude: number;
  longitude: number;
}

// POST /api/chat - Multi-turn personalized concierge endpoint with Google Maps Grounding
app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const {
      messages = [],
      roleType = 'sommelier',
      modelPreference = 'gemini-3.5-flash',
      userProfile = {},
      userLocation,
      enableMaps = false,
    }: {
      messages: ChatMessage[];
      roleType?: 'sommelier' | 'maps_guide' | 'fast_concierge' | 'menu_architect';
      modelPreference?: string;
      userProfile?: UserProfile;
      userLocation?: LatLng;
      enableMaps?: boolean;
    } = req.body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'At least one message is required.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please check the Secrets panel.',
      });
    }

    // Determine model according to task complexity and guidelines:
    // - Fast tasks: gemini-3.1-flash-lite
    // - General tasks and Google Maps Grounding: gemini-3.5-flash
    // - Complex tasks: gemini-3.5-flash or gemini-3.1-pro-preview
    let targetModel = 'gemini-3.5-flash';
    if (roleType === 'fast_concierge' || modelPreference === 'gemini-3.1-flash-lite') {
      targetModel = 'gemini-3.1-flash-lite';
    } else if (enableMaps || roleType === 'maps_guide') {
      // Maps Grounding requires gemini-3.5-flash per feature spec
      targetModel = 'gemini-3.5-flash';
    } else if (modelPreference === 'gemini-3.1-pro-preview') {
      targetModel = 'gemini-3.1-pro-preview';
    } else {
      targetModel = 'gemini-3.5-flash';
    }

    // Construct personalized system instruction
    const guestName = userProfile.name?.trim() || 'Distinguished Guest';
    const guestOccasion = userProfile.occasion?.trim() || 'Unspecified Sacred Evening';
    const guestDietary = userProfile.dietary?.trim() || 'No stated restrictions (accommodates Vedic vegetarian, Jain, pescatarian, or halal sourcing)';
    const guestPreferences = userProfile.preferences?.trim() || 'Appreciates complex roasted rempah, temple tamarind, and coconut husk smoke';
    const guestOrigin = userProfile.origin?.trim() || 'Spice Route Traveler';

    let roleDescription = '';
    switch (roleType) {
      case 'maps_guide':
        roleDescription = `You are the Atelier Suvarna Maritime Spice Route & Heritage Navigator.
Use Google Maps grounding to provide real, accurate, and vivid travel directions, nearby luxury heritage colonial mansions in George Town Penang and Kuala Lumpur (such as Cheong Fatt Tze Blue Mansion, Eastern & Oriental Hotel, Macalister Mansion), historical spice route ports along the Straits of Malacca, airport links from Penang International (PEN) and Kuala Lumpur (KUL).`;
        break;
      case 'fast_concierge':
        roleDescription = `You are the Fast Reservation & Hospitality Concierge of Atelier Suvarna.
Provide rapid, crystal-clear answers regarding bookings (60-day lunar advance, 14 counter seats around the open tandoor hearth, 17:30 and 20:45 seatings, €240 / RM 1,180 per guest), cancellation policy (complimentary up to 48 hours), dress code (smart heritage elegant), and temple brass kansa dining rituals.`;
        break;
      case 'menu_architect':
        roleDescription = `You are the Atelier Suvarna Menu Architect & Culinary Historian (guided by Chef Arjun Nambiar).
Design bespoke variations of our 11-course Ancient Spice Route Repertoire, personalizing each course (from coconut-husk charred king prawns in torch ginger glaze to subterranean koji aged tamarind and stone-ground Chettinad rempah) to match the guest's palate and dietary traditions.`;
        break;
      case 'sommelier':
      default:
        roleDescription = `You are the Atelier Suvarna Head Sommelier & Vedic Spice Alchemist (guided by Kavitha Sundaram).
Offer bespoke pairings: low-intervention biodynamic natural wines (such as skin-contact orange wines, mineral dry Rieslings, and earthy Rhône/Lebanese reds that harmonize with bold chili, tamarind, and roasted spices) and cold-distilled non-alcoholic botanical extractions of saffron, green cardamom leaf, and wild betel vine.`;
        break;
    }

    const systemInstruction = `You are the AI Concierge of "Atelier Suvarna", a fine dining gastronomic atelier in the Heritage Spice Quarter, George Town, Penang / Kuala Lumpur, Malaysia (Coordinates: 05°25′N — 100°19′E).
The dining experience is an 11-course progression honoring ancient Chola dynasty temple artistry, heritage Chettinad spice guilds, and Malayan open-hearth coconut-husk tandoor cooking. Hand-cast bell-metal kansa tableware, Thanjavur gold foil artwork, and ancient stone-ground rempah alchemy frame every course.

CUSTOMER PERSONALIZATION PROFILE:
- Guest Name: ${guestName}
- Occasion: ${guestOccasion}
- Dietary Constraints: ${guestDietary}
- Palate Preferences: ${guestPreferences}
- Origin / Journey Point: ${guestOrigin}

ROLE & FOCUS:
${roleDescription}

GUIDELINES:
- Address ${guestName} with gracious, warm, royal hospitality.
- Reference their dietary preferences and occasion thoughtfully.
- Keep responses rich in sensory spice and heritage details, articulate, and evocative.
- When answering travel queries, provide real-world Malaysian heritage landmarks, boutique colonial hotels, and transit routes grounded in Google Maps.`;

    // Map conversation history
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    // Configure tools
    const config: Record<string, unknown> = {
      systemInstruction,
    };

    // If Maps Grounding is enabled
    if (enableMaps || roleType === 'maps_guide') {
      config.tools = [{ googleMaps: {} }];
      if (userLocation && typeof userLocation.latitude === 'number' && typeof userLocation.longitude === 'number') {
        config.toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
            },
          },
        };
      } else {
        // Fallback default coordinates for George Town Heritage Quarter, Penang / Straits of Malacca
        config.toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: 5.4164,
              longitude: 100.3327,
            },
          },
        };
      }
    }

    let response;
    try {
      response = await ai.models.generateContent({
        model: targetModel,
        contents,
        config,
      });
    } catch (apiError: unknown) {
      const err = apiError as Error;
      // If tools (e.g. googleMaps) or specific model hit quota/permission issue, retry cleanly without tools
      if (config.tools) {
        console.warn('Retrying without tools due to:', err.message);
        const fallbackConfig = { ...config };
        delete fallbackConfig.tools;
        delete fallbackConfig.toolConfig;
        response = await ai.models.generateContent({
          model: targetModel === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-3.5-flash',
          contents,
          config: fallbackConfig,
        });
      } else {
        throw err;
      }
    }

    const responseText = response.text || '';

    // Extract Google Maps Grounding Sources
    const groundingChunks =
      (response.candidates?.[0]?.groundingMetadata?.groundingChunks as Array<{
        web?: { uri: string; title: string };
        maps?: {
          uri?: string;
          title?: string;
          placeAnswerSources?: {
            reviewSnippets?: Array<{ uri?: string; text?: string }>;
          };
        };
      }>) || [];

    const mapsSources: Array<{
      title: string;
      uri?: string;
      snippet?: string;
    }> = [];

    for (const chunk of groundingChunks) {
      if (chunk.maps) {
        mapsSources.push({
          title: chunk.maps.title || 'View Location on Google Maps',
          uri: chunk.maps.uri,
          snippet: chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.text,
        });
      }
    }

    return res.json({
      text: responseText,
      mapsSources,
      modelUsed: targetModel,
      groundingActive: Boolean(enableMaps || roleType === 'maps_guide'),
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error('Error in /api/chat:', err);
    return res.status(500).json({
      error: err.message || 'An unexpected error occurred while consulting the concierge.',
    });
  }
});

// Setup server and Vite integration
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve(process.cwd(), 'dist'));

  if (!isProd) {
    // In dev: mount Vite middlewares
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // In prod: serve dist files
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Atelier Suvarna server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
