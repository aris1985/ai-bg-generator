// =============================================================================
// AI Background Generator — SINGLE FILE (Gemini Canvas + Standalone APK/BYOK)
// =============================================================================
// Default Canvas mode (IS_STANDALONE_BYOK = false, no user API key):
//   - const apiKey = "";
//   - Text/Vision: gemini-3-flash-preview
//   - Image:       gemini-3.1-flash-image
//   - URL pattern: ?key=${apiKey}
// Personal API key / Standalone BYOK mode (Model & API modal / APK):
//   - Header: x-goog-api-key
//   - Otomatis aktif saat berjalan di Capacitor Android/iOS, atau ubah
//     FORCE_STANDALONE_BYOK = true untuk build web standalone tanpa Canvas.
//   - Di APK: gunakan Android Secure Storage, Filesystem+Share & Browser plugin
//     jika terpasang (fallback otomatis ke Web API di browser biasa).
// =============================================================================

import React, { useState, useEffect, useRef, useCallback, useMemo, useReducer, memo } from 'react';
import {
  Copy, Check, Sparkles, Loader2, Wand2, Zap,
  Download, Trash2, X, Image as ImageIcon,
  AlertTriangle, ChevronDown, ChevronUp, ImagePlus,
  ZoomIn, RefreshCw, Palette, Film, Video, Pencil,
  Maximize2, Layers, ShieldCheck, Eye, Globe, ExternalLink, Sliders, Clock,
  Bookmark, Plus, Send, RotateCcw, Key, Settings, Tag, Upload, Camera
} from 'lucide-react';


// ===========================================================================
// CONFIG — Runtime mode (Canvas vs Standalone BYOK / APK) & models
// ===========================================================================
const FORCE_STANDALONE_BYOK = false; // <-- Ubah ke true saat build web standalone / APK tanpa Canvas

const isCapacitorNative = () => {
  if (typeof window === "undefined") return false;
  const cap = (window as any).Capacitor;
  return !!(
    cap?.isNativePlatform?.() ||
    cap?.platform === "android" ||
    cap?.platform === "ios"
  );
};

const IS_STANDALONE_BYOK =
  FORCE_STANDALONE_BYOK ||
  isCapacitorNative() ||
  (typeof window !== "undefined" && (window as any).__STANDALONE_BYOK__ === true);

const DEFAULT_IMAGE_MODEL = "gemini-3.1-flash-image";
const STANDALONE_DEFAULT_IMAGE_MODEL = "gemini-3.1-flash-image";
const DEFAULT_TEXT_MODEL = "gemini-3-flash-preview";
const FREE_TIER_TEXT_MODEL = "gemini-helium";
const PAID_TIER_IMAGE_MODEL = "gemini-nano-banana-3";
const FLOW_URL = "https://flow.google.com";
const apiKey = "";

const CUSTOM_TEXT_MODELS = [
  { value: "gemini-helium", label: "Gemini Helium (Terbaru • Free & Paid Tier)" },
  { value: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Free & Paid Tier)" },
  { value: "gemini-4-neon", label: "Gemini 4 Neon (Frontier Cepat • Paid API)" },
  { value: "gemini-4-carbon", label: "Gemini 4 Carbon (Flagship Reasoning • Paid API)" },
  { value: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Stabil • Free Tier)" },
  { value: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Super Cepat • Free Tier)" },
  { value: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview (Default)" },
];

const CUSTOM_IMAGE_MODELS = [
  { value: "canvas-default", label: "Default Canvas — gemini-3.1-flash-image (Gratis / Tanpa Key)" },
  { value: "gemini-nano-banana-3", label: "Nano Banana 3 — gemini-nano-banana-3 (Terbaru • Khusus Key Berbayar/Paid Tier)" },
  { value: "gemini-nano-banana-2.1", label: "Nano Banana 2.1 — gemini-nano-banana-2.1 (Paid API)" },
  { value: "gemini-3-pro-image", label: "Nano Banana Pro — gemini-3-pro-image (Studio 4K • Paid API)" },
  { value: "gemini-3.1-flash-image", label: "Gemini 3.1 Flash Image (Paid API)" },
  { value: "gemini-3.1-flash-lite-image", label: "Gemini 3.1 Flash-Lite Image (Ultra-Low Latency • Paid API)" },
];

const AVAILABLE_IMAGE_MODELS = IS_STANDALONE_BYOK
  ? CUSTOM_IMAGE_MODELS.filter((m) => m.value !== "canvas-default")
  : CUSTOM_IMAGE_MODELS;

const BASE_PROMPT = "CRITICAL INSTRUCTION for Inpainting: Replace the solid {MASK_COLOR}-masked area. Treat only the LARGEST contiguous solid {MASK_COLOR} region as the mask to replace; ignore small similarly-colored objects (logos, stickers, small props) that are clearly part of the foreground subject. YOU MUST RE-TEXTURE and TRANSFORM the materials of any existing foreground structures (pillars, beams, roofs, desks, frames) so their material, tone, and craftsmanship consistently match the target style described below - this may mean converting rustic wood/bamboo into sleek metal, smooth plastic, concrete, or glass for futuristic/modern/medical themes, OR refining and enriching existing wood, stone, brass, or organic textures for rustic, traditional, or vintage themes. DO NOT keep the original mismatched textures. Maintain the core shape and identity of monitors, gear, and other foreground objects, but aggressively adapt their architectural materials, ambient lighting, and reflections to match. Do NOT alter the face, body, pose, skin tone, clothing, or identity of any person in the unmasked area - only adjust ambient lighting and color grading on them to match the new environment. Avoid text artifacts, watermarks, logos, distorted proportions, mutated anatomy, or duplicated objects. Transform the {MASK_COLOR} area into:";
const OUTPAINT_PROMPT = "CRITICAL INSTRUCTION for Seamless Outpainting & Scene Continuation: Replace ONLY the solid pure {MASK_COLOR}-masked area ({MASK_HEX}) while treating the unmasked photograph as a real physical section of the SAME single room. STRICT 100% PIXEL LOCK ON UNMASKED AREA: You MUST NOT alter, re-texture, recolor, add objects into, or modify ANY pixel inside the unmasked photograph—keep the person, face, clothing, chair, desk, laptops, microphones, bottles, red audio interface/props, and existing wall/panel surfaces inside the unmasked region 100% intact and untouched. ANTI-SPLIT-SCREEN / ANTI-BORDER RULE: NEVER treat the boundary between the unmasked photo and the {MASK_COLOR} area as a split-screen divider, picture frame, ledge, or separate room; the boundary line MUST vanish completely by continuing the exact surfaces (white wall, vertical fluted wood slats, monitor bezel) straight across the boundary without any horizontal seam, step, or shadow line. Avoid text artifacts, watermarks, distorted proportions, mutated anatomy, or duplicated objects. Seamlessly extend the existing room into the {MASK_COLOR} area as:";
const VIRTUAL_BG_PROMPT = "CRITICAL INSTRUCTION for Full Virtual Background Generation: The provided image is a solid {MASK_COLOR} blank canvas representing the desired output frame size. Generate a complete, empty, realistic background environment filling 100% of the canvas with NO leftover {MASK_COLOR} fill. DO NOT invent a random person, chair blocking the center, or foreground subject unless explicitly requested in the prompt or supplied via a Character ingredient. Design the space cleanly as a ready-to-use virtual backdrop depicting:";

const MASK_HEX_MAP: Record<string, { hex: string; rgb: number[] }> = {
  red: { hex: "#FF0000", rgb: [255, 0, 0] },
  green: { hex: "#00FF00", rgb: [0, 255, 0] },
  blue: { hex: "#0000FF", rgb: [0, 0, 255] },
  yellow: { hex: "#FFFF00", rgb: [255, 255, 0] },
};

const STOREFRONT_KEYWORDS = ["coffee shop", "retail store", "convenience store", "outdoor cafe", "street food", "barbershop", "salon", "boutique"];
const MASK_MIN_RATIO = 0.005;
const FULL_VIRTUAL_BG_RATIO = 0.98;
const MAX_UPLOAD_MB = 15;
const MAX_INGREDIENTS = 3;
const MAX_ITEM_REFS = 3;
const API_TIMEOUT_MS = 120000;
const GENERATION_CONCURRENCY = 3;
const getGenerationConcurrency = () =>
  IS_STANDALONE_BYOK || isCapacitorNative() ? 2 : GENERATION_CONCURRENCY;

const ANNOTATION_COLORS = ["#38bdf8", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#fb7185"];


// ===========================================================================
// TYPES
// ===========================================================================
type IngredientRole = "style" | "character" | "logo" | "outfit" | "prop";
type EditMode = "edit" | "style" | "remove";

interface OrientationAnalysis {
  width: number;
  height: number;
  orientation: string;
  targetOrientation: string;
  mismatch: boolean;
}

interface IngredientItem {
  id: string;
  url: string;
  base64: string;
  tag: string;
  role: IngredientRole;
  excludeText: string;
  stylePriority: "reference" | "dropdown";
  analysis: OrientationAnalysis | null;
  isAnalyzing: boolean;
}

interface BoxRect {
  x: number; // 0..100 %
  y: number; // 0..100 %
  w: number; // 0..100 %
  h: number; // 0..100 %
}

interface DetectedObject {
  id: string;
  label: string;
  box: BoxRect;
}

interface ItemRefImage {
  id: string;
  tag: string;
  base64: string;
}

interface EditAnnotation {
  id: string;
  box: BoxRect;
  label: string;
  mode: EditMode;
  text: string;
  itemRefs: ItemRefImage[];
}

interface ImageAnalysisResult {
  maskRatio: number;
  anchorBox: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    pixelBox: { minX: number; maxX: number; minY: number; maxY: number; w: number; h: number };
  } | null;
  edgeTouch: string[];
  activeMaskEdges: string[];
  highMaskRatio: boolean;
  cornerAnchored: boolean;
  floatingBox: boolean;
  splitFrame: boolean;
  isOutpaintCandidate: boolean;
  isFullVirtualBg: boolean;
}

interface OptionEntry {
  value: string;
  labelEn: string;
  labelId: string;
  groupEn?: string;
  groupId?: string;
}

interface ResolvedImageRef {
  num: number;
  tag: string;
  role: string;
  excludeText: string;
  base64: string;
  scope: "main" | "item";
  boxNum?: number;
}


// ===========================================================================
// DATA — opsi terkurasi (satu sumber value, label ID/EN, dukungan optgroup)
// ===========================================================================
const OPTION_GROUPS: Record<string, OptionEntry[]> = {
  maskColor: [
    { value: "red", labelEn: "🔴 Red", labelId: "🔴 Merah" },
    { value: "green", labelEn: "🟢 Green", labelId: "🟢 Hijau" },
    { value: "blue", labelEn: "🔵 Blue", labelId: "🔵 Biru" },
    { value: "yellow", labelEn: "🟡 Yellow", labelId: "🟡 Kuning" },
  ],
  cameraDirection: [
    { value: "auto", labelEn: "Auto (Match Original Photo)", labelId: "Otomatis (Ikuti Foto)" },
    { value: "front_facing", labelEn: "Front-Facing / Straight-On (Webcam)", labelId: "Front-Facing / Kamera Depan (Webcam)" },
  ],
  ingredientRole: [
    { value: "style", labelEn: "Style / Background", labelId: "Gaya / Latar" },
    { value: "character", labelEn: "Character / Subject", labelId: "Karakter / Subjek" },
    { value: "logo", labelEn: "Logo / Branding", labelId: "Logo / Brand" },
    { value: "outfit", labelEn: "Outfit / Clothing", labelId: "Pakaian / Outfit" },
    { value: "prop", labelEn: "Prop / Object", labelId: "Properti / Objek" },
  ],
  tipeRuangan: [
    { value: "", labelEn: "Freestyle", labelId: "Gaya Bebas (Freestyle)" },

    // Kreator & Studio
    { value: "modern home office setup", labelEn: "Home Office", labelId: "Ruang Kerja / Home Office", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },
    { value: "gaming room setup", labelEn: "Gaming Room", labelId: "Ruang Gaming / Gaming Room", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },
    { value: "podcast or streaming studio", labelEn: "Podcast / Streaming Studio", labelId: "Studio Podcast / Streaming", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },
    { value: "live selling boutique studio, neatly arranged clothing racks and display shelves", labelEn: "Live Selling / Boutique Studio", labelId: "Studio Live Selling / Butik", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },
    { value: "professional music production studio", labelEn: "Professional Music Studio", labelId: "Studio Musik Profesional", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },
    { value: "messy creative art studio", labelEn: "Art Studio", labelId: "Studio Seni / Art Studio", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },
    { value: "modern talkshow stage or cozy classroom interior", labelEn: "Talkshow Stage / Classroom", labelId: "Panggung Talkshow / Ruang Kelas", groupEn: "Creator & Studio", groupId: "Kreator & Studio" },

    // Interior Rumah
    { value: "living room", labelEn: "Living Room", labelId: "Ruang Tamu / Living Room", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "cozy bedroom", labelEn: "Bedroom", labelId: "Kamar Tidur", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "luxury hotel suite penthouse interior", labelEn: "Luxury Hotel / Penthouse", labelId: "Kamar Hotel Mewah / Penthouse", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "warm dining room", labelEn: "Dining Room", labelId: "Ruang Makan", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "modern kitchen interior", labelEn: "Kitchen", labelId: "Dapur Minimalis", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "grand library", labelEn: "Grand Library", labelId: "Perpustakaan Megah", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "balcony overlooking a nice landscape", labelEn: "Balcony / Terrace", labelId: "Balkon / Teras", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "rooftop apartment with city skyline view", labelEn: "Rooftop City View", labelId: "Rooftop Pemandangan Kota", groupEn: "Home Interior", groupId: "Interior Rumah" },
    { value: "luxury garage with sports cars", labelEn: "Supercar Garage", labelId: "Garasi Supercar", groupEn: "Home Interior", groupId: "Interior Rumah" },

    // Komersial & Publik
    { value: "cozy indie coffee shop interior", labelEn: "Cafe / Coffee Shop", labelId: "Kafe / Coffee Shop", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "cozy outdoor cafe patio or modern street food stall", labelEn: "Outdoor Cafe / Modern Stall", labelId: "Teras Kafe / Warung Modern", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "modern minimalist barbershop or beauty salon interior", labelEn: "Barbershop / Aesthetic Salon", labelId: "Barbershop / Salon Estetik", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "modern retail store counter", labelEn: "Retail Store", labelId: "Toko Ritel Modern", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "local convenience store aisle", labelEn: "Convenience Store", labelId: "Minimarket / Toko Kelontong", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "large industrial warehouse", labelEn: "Warehouse", labelId: "Gudang Industri / Warehouse", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "dark empty movie theater cinema room", labelEn: "Empty Cinema", labelId: "Ruang Bioskop Kosong", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "underground subway train station", labelEn: "Subway Station", labelId: "Stasiun Kereta Bawah Tanah", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },
    { value: "urban city street alleyway", labelEn: "City Alley", labelId: "Lorong Jalanan Kota", groupEn: "Commercial & Public", groupId: "Komersial & Publik" },

    // Alam, Transportasi & Fantasi
    { value: "beautiful nature landscape", labelEn: "Nature / Landscape", labelId: "Pemandangan Alam", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "dense tropical jungle rainforest", labelEn: "Tropical Rainforest", labelId: "Hutan Hujan Tropis", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "inside an executive train cabin moving through a landscape", labelEn: "Inside a Train", labelId: "Dalam Kabin Kereta Eksekutif", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "inside a cozy campervan or car interior overlooking scenery", labelEn: "Car Cabin / Campervan", labelId: "Kabin Mobil / Campervan", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "high-tech sci-fi laboratory", labelEn: "Sci-Fi Laboratory", labelId: "Laboratorium Sci-Fi", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "spaceship bridge or cabin", labelEn: "Spaceship Bridge", labelId: "Anjungan Kapal Luar Angkasa", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "underground cyberpunk hacker bunker", labelEn: "Cybernetic Bunker", labelId: "Bunker Cyberpunk / Hacker", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "ancient castle ruins interior", labelEn: "Ancient Castle Ruins", labelId: "Reruntuhan Kastil Kuno", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
    { value: "underwater base looking out at coral and fishes", labelEn: "Underwater Base", labelId: "Markas Bawah Laut", groupEn: "Nature, Transport & Fantasy", groupId: "Alam, Transportasi & Fantasi" },
  ],
  gayaDesain: [
    { value: "", labelEn: "Freestyle", labelId: "Gaya Bebas (Freestyle)" },

    // Fotografi & Realistis
    { value: "ultra-realistic cinematic photography, highly detailed, photorealistic", labelEn: "Cinematic Photography", labelId: "Fotografi Sinematik (Sangat Realistis)", groupEn: "Photography & Realistic", groupId: "Fotografi & Realistis" },

    // Arsitektur & Interior
    { value: "modern minimalist style", labelEn: "Modern Minimalist (Clean & Neutral)", labelId: "Minimalis Modern (Bersih & Netral)", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "scandinavian interior design, bright airy white walls, light oak wood, cozy textiles", labelEn: "Scandinavian / Nordic", labelId: "Scandinavian / Nordic", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "japandi style, blend of japanese zen and scandinavian minimalism, light wood", labelEn: "Japandi (Light Wood & Zen)", labelId: "Japandi (Kayu Terang & Zen)", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "biophilic design, integrated with nature, lots of indoor plants", labelEn: "Biophilic (Lush Indoor Plants)", labelId: "Biophilic (Banyak Tanaman)", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "modern tropical Indonesian architecture, natural stone, teak wood, warm ambient lighting, open-air feel", labelEn: "Modern Tropical (Indonesia/Bali)", labelId: "Modern Tropis (Khas Indonesia/Bali)", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "tropical resort style, natural stone, wood carvings, lush plants", labelEn: "Tropical Resort", labelId: "Resor Tropis", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "industrial loft style, exposed brick and metal", labelEn: "Industrial / Loft", labelId: "Industrial / Loft", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "mid-century modern interior design, tropical retro vibe", labelEn: "Mid-Century Modern", labelId: "Mid-Century Modern", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "rustic vintage style, weathered wood", labelEn: "Rustic / Vintage", labelId: "Rustic / Vintage", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "bohemian ethnic style, rich textiles, wooden ornaments", labelEn: "Bohemian / Ethnic", labelId: "Bohemian / Etnik", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },
    { value: "classic traditional architectural style, carved wood", labelEn: "Classic Traditional", labelId: "Klasik Tradisional", groupEn: "Architecture & Interior", groupId: "Arsitektur & Interior" },

    // Tematik & Era
    { value: "art deco luxury interior, geometric gold patterns, velvet, emerald and black tones", labelEn: "Art Deco (Geometric Luxury)", labelId: "Art Deco (Mewah Geometris)", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "luxurious baroque renaissance style, gold accents, marble", labelEn: "Luxurious Baroque", labelId: "Barok Mewah", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "dark academia style, moody, scholarly, rich wood tones, vintage academic", labelEn: "Dark Academia", labelId: "Dark Academia", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "dark fantasy gothic architecture, moody, dramatic, stone and iron", labelEn: "Gothic / Dark Fantasy", labelId: "Gotik / Fantasi Gelap", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "steampunk victorian aesthetic, brass, copper, gears", labelEn: "Steampunk / Victorian", labelId: "Steampunk / Victoria", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "retro 80s synthwave vaporwave aesthetic, neon grid", labelEn: "Retro 80s Synthwave", labelId: "Retro 80s Synthwave", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "nostalgic 1990s Y2K aesthetic, vintage electronics, pastel and chrome accents, cozy analog vibe", labelEn: "Retro 90s / Y2K", labelId: "Retro 90-an / Y2K", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "cyberpunk futuristic style, neon lights", labelEn: "Cyberpunk / Futuristic", labelId: "Cyberpunk / Futuristik", groupEn: "Thematic & Era", groupId: "Tematik & Era" },
    { value: "surrealist pop art dreamscape, floating elements, vibrant bold colors, mind-bending", labelEn: "Surrealist / Pop Art", labelId: "Surealis / Pop Art", groupEn: "Thematic & Era", groupId: "Tematik & Era" },

    // Ilustrasi & 3D
    { value: "high quality 3D animation style, Pixar Disney style, cute stylized 3D render", labelEn: "3D Cartoon (Pixar/Disney)", labelId: "Kartun 3D (Pixar/Disney)", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "2D anime style background art, highly detailed Makoto Shinkai style", labelEn: "2D Anime Style", labelId: "Gaya Anime 2D", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "high quality donghua style, chinese 3D animation, xianxia aesthetic", labelEn: "Donghua (3D Xianxia)", labelId: "Donghua (3D Xianxia)", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "cel-shaded 3D render, toon shading, clean outlines", labelEn: "Cel-Shaded / Toon", labelId: "Cel-Shaded / Toon", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "bold comic book illustration style, ink outlines, halftone shading", labelEn: "Comic / Graphic Novel", labelId: "Komik / Novel Grafis", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "beautiful watercolor painting style, translucent colors", labelEn: "Watercolor", labelId: "Lukisan Cat Air (Watercolor)", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "16-bit pixel art style, retro arcade background", labelEn: "Pixel Art (16-bit Retro)", labelId: "Pixel Art (Retro 16-bit)", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
    { value: "tilt-shift diorama miniature style, macro photography, looks like a tiny toy model", labelEn: "Diorama (Miniature)", labelId: "Diorama (Miniatur)", groupEn: "Illustration & 3D", groupId: "Ilustrasi & 3D" },
  ],
  pencahayaan: [
    { value: "", labelEn: "Auto (Adapts to scene)", labelId: "Otomatis (Menyesuaikan adegan)" },
    { value: "bright sunny tropical daylight, clear lighting", labelEn: "Bright Sunny Daylight", labelId: "Siang Hari Cerah" },
    { value: "golden hour tropical sunlight, warm cinematic shadows", labelEn: "Golden Hour (Sunset)", labelId: "Golden Hour (Matahari Terbenam)" },
    { value: "cloudy overcast daylight, soft diffuse lighting", labelEn: "Cloudy / Overcast", labelId: "Mendung / Berawan" },
    { value: "heavy tropical rain storm lighting, moody and wet", labelEn: "Heavy Rain / Storm", labelId: "Hujan Deras / Badai" },
    { value: "cold winter snow lighting, pale blue hues", labelEn: "Snow / Winter", labelId: "Salju / Musim Dingin" },
    { value: "cinematic night lighting, vibrant neon pink and cyan glow", labelEn: "Neon Night (Cyberpunk)", labelId: "Malam Neon (Cyberpunk)" },
    { value: "nighttime Jakarta city street lights glowing warmly", labelEn: "Night City Lights", labelId: "Lampu Jalanan Kota Malam" },
    { value: "cool pale moonlight shining through", labelEn: "Moonlight", labelId: "Cahaya Bulan (Moonlight)" },
    { value: "soft natural daylight coming from a large window", labelEn: "Natural Window Light", labelId: "Cahaya Jendela Alami" },
    { value: "dark moody lighting, low-key, dramatic rim light", labelEn: "Dark Studio (Moody)", labelId: "Studio Gelap (Moody)" },
    { value: "cozy warm interior lighting, tungsten bulbs", labelEn: "Cozy Warm Room Lighting", labelId: "Lampu Ruangan Hangat" },
    { value: "flickering warm firelight or candlelight", labelEn: "Fire / Candlelight", labelId: "Cahaya Api / Lilin" },
  ],
  aspectRatio: [
    { value: "9:16", labelEn: "9:16 — Portrait (TikTok / Shorts)", labelId: "9:16 — Potret (TikTok / Shorts)" },
    { value: "3:4", labelEn: "3:4 — Portrait Feed (Instagram)", labelId: "3:4 — Potret (Feed Instagram)" },
    { value: "16:9", labelEn: "16:9 — Landscape (Widescreen)", labelId: "16:9 — Lanskap (Layar Lebar)" },
    { value: "1:1", labelEn: "1:1 — Square (Instagram)", labelId: "1:1 — Persegi (Instagram)" },
    { value: "4:3", labelEn: "4:3 — Classic Monitor", labelId: "4:3 — Monitor Klasik" },
    { value: "auto", labelEn: "Auto (Match Original Image)", labelId: "Otomatis (Ikuti Gambar Asli)" },
  ],
};

function getOptions(lang = "id") {
  const pick = (e: OptionEntry) => ({
    value: e.value,
    label: lang === "en" ? e.labelEn : e.labelId,
    group: lang === "en" ? e.groupEn : e.groupId,
  });
  return Object.fromEntries(
    Object.entries(OPTION_GROUPS).map(([k, v]) => [k, v.map(pick)])
  ) as Record<string, { value: string; label: string; group?: string }[]>;
}


// ===========================================================================
// I18N — satu tabel kunci {en, id}
// ===========================================================================
const UI_STRINGS: Record<string, { en: string; id: string }> = {
  subtitle: { en: "Automated Inpainting, Webcam Outpainting & Dynamic Ingredients", id: "Inpainting Otomatis, Outpainting Kamera Depan & Bahan Gambar Dinamis" },
  tabBg: { en: "BG Generator", id: "Generator BG" },
  tabVb: { en: "Video Prompt Builder", id: "Peracik Prompt Video" },
  openFlowBtn: { en: "Google Flow (Popup)", id: "Google Flow (Jendela Mini)" },
  openFlowBtnMobile: { en: "Open Google Flow", id: "Buka Google Flow" },
  copyAndOpenFlow: { en: "Copy & Launch Flow", id: "Salin & Buka Jendela Flow" },
  flowDockTitle: { en: "Google Flow Companion Dock", id: "Panel Pendamping Google Flow" },
  flowDockSub: { en: "Browser security (X-Frame-Options) prevents embedding Google login pages inside an iframe. Launch Flow as a Side-by-Side Floating Window so you can drag images & paste prompts without switching tabs!", id: "Keamanan standar Google (X-Frame-Options) melarang halaman login Google dimuat di dalam iframe. Gunakan tombol di bawah untuk membuka Google Flow sebagai Jendela Mengambang (Side-by-Side) di samping layar tanpa berpindah tab!" },
  launchFloatingFlow: { en: "Launch Floating Flow Window", id: "Buka Jendela Mengambang (Side-by-Side)" },
  openNewTabFlow: { en: "Open in Normal Tab", id: "Buka di Tab Biasa" },
  flowWindowActive: { en: "Floating Window Active — Refocus & Copy", id: "Jendela Flow Aktif — Fokuskan" },
  step1Title: { en: "Design Configuration", id: "Konfigurasi Desain" },
  refImageTitle: { en: "Reference Image", id: "Gambar Referensi" },
  uploadMaskedPhoto: { en: "Upload Masked Photo", id: "Unggah Foto Bermask Warna" },
  uploadMaskedSub: { en: "AI will replace the", id: "AI akan mengganti area bermask warna" },
  uploadMaskedSub2: { en: "masked area", id: "" },
  analyzingMask: { en: "Analyzing", id: "Menganalisis mask" },
  areaLabel: { en: "Area", id: "Area" },
  floatingBoxBadge: { en: "Floating 4-Sided Box", id: "Kotak Mengambang 4 Sisi" },
  splitFrameBadge: { en: "Split-Frame Crop (Mask:", id: "Potongan Split-Frame (Mask:" },
  fullVirtualBgBadge: { en: "Full Virtual BG (100% Mask)", id: "BG Virtual Penuh (100% Mask)" },
  maskBarelyDetectable: { en: "mask is barely detectable.", id: "nyaris tidak terdeteksi." },
  maskActive: { en: "mask & elevation lock active!", id: "aktif & pengunci elevasi siap!" },
  fullVirtualBgActive: { en: "Solid blank mask detected — will generate a full virtual background from scratch!", id: "Kanvas solid terdeteksi — akan membuat background virtual penuh dari nol!" },
  failedAnalyze: { en: "Failed to analyze this image.", id: "Gagal menganalisis gambar ini." },
  bgModeLabel: { en: "Background Generation Mode", id: "Mode Pembuatan Background" },
  autoDetectedOutpaint: { en: "Auto-detected Outpaint", id: "Otomatis Terdeteksi Outpaint" },
  modeInpaintTitle: { en: "Replace & Re-Texture", id: "Ganti & Ubah Tekstur (Inpaint)" },
  modeInpaintDesc: { en: "Adapts desk/pillars to match new theme. Best for cleanly masked subjects.", id: "Menyesuaikan meja/pilar dengan tema baru. Cocok untuk subjek yang dimask rapi." },
  modeOutpaintTitle: { en: "Webcam / Crop Outpaint", id: "Outpaint Kamera Depan / Crop" },
  modeOutpaintDesc: { en: "100% locks original camera region & extends walls/ceiling seamlessly.", id: "Mengunci 100% area kamera asli & memperluas dinding/plafon secara mulus." },
  boundaryStyleLabel: { en: "Boundary Expansion Style (Prevents Cut-Off Box Look)", id: "Gaya Perluasan Batas (Mencegah Efek Kotak Terpotong)" },
  enclosedWallBtn: { en: "Enclosed / Continuous Wall", id: "Dinding Menyatu / Tertutup" },
  openRoomBtn: { en: "Open Room / Window View", id: "Ruang Terbuka / Jendela" },
  lockPixelsTitle: { en: "100% Original Pixel Lock (Composite Safe-Core):", id: "Kunci Piksel Asli 100% (Composite Safe-Core):" },
  lockPixelsDesc: { en: "Restores exact original pixels for the person, chair logo, and desk so AI can never add fake mics or distort text", id: "Mengembalikan piksel asli untuk subjek, logo kursi, dan meja agar AI tidak menambah mikrofon palsu atau merusak teks" },
  featherScaleLabel: { en: "Edge Feathering Smoothness", id: "Kelembutan Transisi Tepi (Feathering)" },
  edgeBridgingTitle: { en: "Active-Edge Continuation & Elevation Lock:", id: "Penyambungan Tepi Aktif & Pengunci Elevasi:" },
  edgeBridgingDesc: { en: "Continues cropped walls/wood slats upward and prevents duplicate desks/chairs in the upper wall", id: "Meneruskan dinding/kisi kayu yang terpotong ke atas dan mencegah duplikasi meja/kursi di dinding atas" },
  scanningBoundary: { en: "Scanning active boundary seam with AI Vision...", id: "Memindai batas tepi aktif dengan AI Vision..." },
  blueprintReady: { en: "AI Boundary Blueprint Ready", id: "Blueprint Batas AI Siap" },
  scannerIdle: { en: "Boundary scanner idle", id: "Pemindai batas siaga" },
  hide: { en: "Hide", id: "Tutup" },
  viewEdit: { en: "View / Edit", id: "Lihat / Edit" },
  styleRefTitle: { en: "Ingredients / Extra Images", id: "Ingredients / Bahan Tambahan" },
  optional: { en: "(max 3)", id: "(maks 3)" },
  uploadStyleRef: { en: "Upload Ingredients (Style, Logo, Character...)", id: "Unggah Bahan (Gaya, Logo, Karakter...)" },
  addIngredientBtn: { en: "Add another image", id: "Tambah gambar lagi" },
  maxIngredientsReached: { en: "Maximum of 3 ingredient images reached (to protect daily quota).", id: "Batas maksimal 3 gambar bahan tercapai (agar kuota harian tetap hemat)." },
  uploadStyleRefSub: { en: "Upload up to 3 reference images and call them with @tag (e.g. @ref1, @logo) inside descriptions.", id: "Unggah hingga 3 gambar tambahan dan panggil dengan @tag (misal @ref1, @logo) di kolom deskripsi." },
  styleRefActive: { en: "Style reference active.", id: "Referensi gaya aktif." },
  analyzingOrientation: { en: "Analyzing orientation...", id: "Menganalisis orientasi..." },
  orientationMismatch1: { en: "Reference orientation (", id: "Orientasi referensi (" },
  orientationMismatch2: { en: ") differs from target (", id: ") berbeda dari target (" },
  orientationMismatch3: { en: "). Reference perspective will be ignored.", id: "). Perspektif referensi akan diabaikan." },
  stylePriorityLabel: { en: "Style Priority (if dropdowns below are used)", id: "Prioritas Gaya (jika menu dropdown di bawah diisi)" },
  styleRefPrimary: { en: "Style Ref. Primary", id: "Utamakan Gambar Ref." },
  dropdownPrimary: { en: "Dropdown Primary", id: "Utamakan Dropdown" },
  excludeElementsLabel: { en: "Elements to exclude (optional)", id: "Elemen yang dikecualikan (opsional)" },
  excludePlaceholder: { en: "E.g., person in photo, specific logos...", id: "Misal: orang di dalam foto, logo tertentu..." },
  styleRefNoteRef: { en: "Style Reference is primary — the options below are supplementary keywords.", id: "Referensi Gaya menjadi acuan utama — pilihan di bawah ini hanya kata kunci pelengkap." },
  styleRefNoteDrop: { en: "The options below will be prioritized over the active Style Reference.", id: "Pilihan di bawah ini akan diutamakan di atas Referensi Gaya yang aktif." },
  ingredientRoleLabel: { en: "Role", id: "Peran" },
  ingredientTagLabel: { en: "@Tag", id: "@Tag" },
  roomTypeLabel: { en: "Room Type", id: "Jenis Ruangan" },
  designStyleLabel: { en: "Design Style", id: "Gaya Desain" },
  lightingMoodLabel: { en: "Lighting Mood", id: "Suasana Pencahayaan" },
  cameraDirectionLabel: { en: "Camera Direction", id: "Arah Kamera" },
  storefrontBrandLabel: { en: "Auto-brand storefront/shop sign with Custom Name", id: "Otomatis pasang nama kustom di papan toko/warung/kafe" },
  brandNameInputLabel: { en: "Custom Sign / Brand Name (Optional)", id: "Nama Brand / Plakat / Neon Kustom (Opsional)" },
  brandNamePlaceholder: { en: "E.g., Your Channel, Studio, or Shop Name...", id: "Ketik nama channel, studio, atau toko Anda..." },
  brandStyleNeon: { en: "+ Neon Sign", id: "+ Lampu Neon" },
  brandStylePlaca: { en: "+ 3D Wall Plaque", id: "+ Plakat Dinding 3D" },
  brandStyleWood: { en: "+ Wooden Sign", id: "+ Papan Kayu Estetik" },
  customObjectsLabel: { en: "CUSTOM OBJECTS & IDEAS", id: "OBJEK & IDE KUSTOM" },
  customIdeaPlaceholder: { en: "Describe extra objects, decor, or scene vibes. Type @ to tag an ingredient image (e.g. @ref1)...", id: "Tulis objek tambahan, dekorasi, atau suasana. Ketik @ untuk memanggil gambar bahan (misal @ref1)..." },
  enhancing: { en: "Enhancing...", id: "Menyempurnakan..." },
  enhanced: { en: "Enhanced!", id: "Disempurnakan!" },
  enhanceBtn: { en: "Enhance with AI", id: "Sempurnakan dgn AI" },
  morphDeskLabel: { en: "Drastically morph desk/table structure to match background theme", id: "Ubah drastis bentuk meja/furnitur agar menyatu dengan tema latar baru" },
  morphDisabledNote1: { en: "Foreground desk morphing is disabled in", id: "Perubahan bentuk meja dinonaktifkan pada mode" },
  morphDisabledNote2: { en: "Webcam Outpaint", id: "Webcam Outpaint" },
  morphDisabledNote3: { en: "mode so your original camera frame stays 100% locked.", id: "agar area kamera asli Anda tetap terkunci 100%." },
  enhanceFailedLabel: { en: "Enhance Failed:", id: "Gagal Enhance:" },
  videoSettingsLabel: { en: "Video Prompt Settings", id: "Pengaturan Prompt Video" },
  bgLoopingBtn: { en: "Background / Looping", id: "Background / Looping" },
  giftTriggerBtn: { en: "Gift Trigger", id: "Trigger Gift" },
  dynamicCameraLabel: { en: "Dynamic Camera: Use rapid 2x zoom-in focusing on character/object during trigger", id: "Kamera Dinamis: Gunakan efek zoom-in cepat 2x ke arah karakter/objek saat trigger" },
  seamlessLoopLabel: { en: "Enforce Seamless Loop format", id: "Wajibkan format Seamless Loop (berulang mulus)" },
  videoCustomPlaceholder: { en: "Custom video animation (Separate lines with Enter for multiple scenes...)", id: "Animasi video kustom (Pisahkan baris dengan Enter untuk membuat beberapa adegan...)" },
  outputCountLabel: { en: "Output Variations Count", id: "Jumlah Variasi Output" },
  imagesUnit: { en: "Images", id: "Gambar" },
  outputRatioLabel: { en: "Output Aspect Ratio", id: "Rasio Aspek Output" },
  ratioWarning1: { en: "Original image ratio is", id: "Rasio gambar asli adalah" },
  ratioWarning2: { en: "Forcing output to", id: "Memaksa output ke" },
  ratioWarning3: { en: "may crop or shift the image.", id: "dapat memotong atau menggeser gambar." },
  forceRealismTitle: { en: "Force Realism (Character Re-render)", id: "Paksa Jadi Nyata (Re-render Karakter)" },
  forceRealismDesc: { en: "Allows AI to transform animated/fictional characters into highly detailed real-life humans. Disables Original Pixel Lock.", id: "Izinkan AI mengubah karakter animasi/fiksi menjadi manusia nyata secara total. (Akan mengabaikan Kunci Piksel Asli)" },
  step2Title: { en: "Generate Background", id: "Buat Background" },
  resetBtn: { en: "Reset", id: "Reset" },
  generatingImg: { en: "Generating Image", id: "Membuat Gambar" },
  ofLabel: { en: "of", id: "dari" },
  regeneratingImg: { en: "Regenerating Image", id: "Membuat Ulang Gambar" },
  generateBtnPrefix: { en: "Generate", id: "Buat" },
  generateBtnSuffix: { en: "Background Variations", id: "Variasi Background" },
  cancelBtn: { en: "Cancel Process", id: "Batalkan Proses" },
  maskLowWarning1: { en: "Mask area", id: "Area mask warna" },
  maskLowWarning2: { en: "is barely detectable", id: "nyaris tidak terdeteksi" },
  maskLowWarning3: { en: "Ensure the area to replace is fully colored.", id: "Pastikan area yang ingin diganti telah diwarnai penuh." },
  regeneratingStatus: { en: "Regenerating...", id: "Membuat Ulang..." },
  renderingStatus: { en: "Rendering...", id: "Merender..." },
  editedBadge: { en: "Edited", id: "Diedit" },
  variationLabel: { en: "Variation", id: "Variasi" },
  promptDetailsTitle: { en: "AI Prompt Details", id: "Detail Prompt AI" },
  styleSourceLabel: { en: "Style source:", id: "Sumber gaya:" },
  styleSourceRef: { en: "Style Reference (primary) → dropdown (secondary)", id: "Referensi Gaya (utama) → dropdown (pendukung)" },
  styleSourceDrop: { en: "Dropdown (primary) → Style Reference (secondary)", id: "Dropdown (utama) → Referensi Gaya (pendukung)" },
  excludedElementsInfo: { en: "Excluded elements:", id: "Elemen dikecualikan:" },
  autoExcludeInfo: { en: "auto (main subject of ref photo)", id: "otomatis (subjek utama foto referensi)" },
  videoPromptDetailsTitle: { en: "Video Prompt Details", id: "Detail Prompt Video" },
  scenesUnit: { en: "Scenes", id: "Adegan" },
  promptsReadyExport: { en: "Prompts ready for export.", id: "Prompt siap diekspor." },
  downloadAllTxt: { en: "Download All (.txt)", id: "Unduh Semua (.txt)" },
  sceneLabel: { en: "Scene", id: "Adegan" },
  vbStep1Title: { en: "Video Scenario Input", id: "Input Skenario Video" },
  finalMasterImg: { en: "Final / Master Image", id: "Gambar Akhir / Master" },
  uploadFinalImg: { en: "Upload Final Image", id: "Unggah Gambar Final" },
  editImgBtn: { en: "Edit Image", id: "Edit Gambar" },
  animScenarioLabel: { en: "Animation Scenario", id: "Skenario Animasi" },
  vbPlaceholder: { en: "E.g.:\n1. Heavy rain outside the window\n2. Coffee smoke rising slowly", id: "Contoh:\n1. Hujan deras di luar jendela\n2. Asap kopi mengepul perlahan" },
  craftingVideoPrompts: { en: "Crafting Video Prompts...", id: "Meracik Prompt Video..." },
  generateVideoPromptsBtn: { en: "Generate Video Prompts", id: "Buat Prompt Video" },
  vbStep2Title: { en: "Video Prompt Results", id: "Hasil Prompt Video" },
  analyzingCrafting: { en: "Analyzing & Crafting Prompts...", id: "Menganalisis & Meracik Prompt..." },
  successGenerated: { en: "Successfully Generated!", id: "Berhasil Dibuat!" },
  copyPromptsSub: { en: "Copy the prompts below or open directly in Google Flow.", id: "Salin prompt di bawah ini atau buka langsung di Google Flow." },
  noResultsYet: { en: "No results yet", id: "Belum ada hasil" },
  editModalTitle: { en: "Edit / Highlight Area (Flow Style)", id: "Edit / Highlight Area (Ala Flow)" },
  cancelModalBtn: { en: "Cancel", id: "Batal" },
  processingBtn: { en: "Processing...", id: "Memproses..." },
  applyEditBtn: { en: "Apply Edit", id: "Terapkan Edit" },
  saveFullResBtn: { en: "Save Full Resolution", id: "Simpan Resolusi Penuh" },
  holdCompareBtn: { en: "Hold: View Original", id: "Tahan: Lihat Foto Asli" },
  fileTooLarge: { en: "File too large", id: "Ukuran file terlalu besar" },
  historyBtn: { en: "Prompt History", id: "Riwayat Prompt" },
  historyTitle: { en: "Generation History", id: "Riwayat Generasi" },
  historyEmpty: { en: "No history yet.", id: "Belum ada riwayat." },
  clearHistoryBtn: { en: "Clear All", id: "Hapus Semua" },
  restoreConfigBtn: { en: "Restore Settings", id: "Muat Pengaturan" },
  sendToVbBtn: { en: "Send to Video Builder", id: "Kirim ke Video Builder" },
  presetsLabel: { en: "Saved Presets", id: "Preset Tersimpan" },
  savePresetBtn: { en: "Save Preset", id: "Simpan Preset" },
  presetPlaceholder: { en: "Preset name (e.g. Cyberpunk Studio)...", id: "Nama preset (misal: Studio Cyberpunk)..." },
  noPresets: { en: "No saved presets yet.", id: "Belum ada preset tersimpan." },
  pasteHint: { en: "or press Ctrl+V / drag & drop anywhere", id: "atau tekan Ctrl+V / tarik & lepas gambar" },
  apiSettingsBtn: { en: "Model & API", id: "Model & API" },
  apiDefaultBadge: { en: "Default", id: "Default" },
  apiCustomBadge: { en: "Custom Key", id: "API Key Aktif" },
  apiStandaloneBadge: { en: "Key Required", id: "Wajib API Key" },
  apiModalTitle: { en: "API Key & Model Settings (Optional)", id: "Pengaturan API Key & Model (Opsional)" },
  apiModalTitleStandalone: { en: "Gemini API Key & Model (BYOK)", id: "Gemini API Key & Model (BYOK)" },
  apiModalSub: { en: "Leave the API Key empty to run directly with default Canvas models. Enter a personal Gemini API Key to unlock newer Free Tier text/vision models or Paid image models.", id: "Biarkan API Key kosong agar langsung berjalan dengan model bawaan tanpa key. Masukkan Gemini API Key pribadi untuk memakai model Free Tier terbaru (teks/vision) atau model gambar berbayar." },
  apiModalSubStandalone: { en: "Enter your personal Gemini API Key from Google AI Studio. Text/Vision models can use Free Tier, while Image Generation requires Paid Billing enabled on your key.", id: "Masukkan Gemini API Key pribadi dari Google AI Studio. Model Teks/Vision bisa memakai Free Tier, sedangkan Generate Gambar wajib akun dengan Billing aktif (Paid Tier)." },
  apiKeyLabel: { en: "Personal Gemini API Key (Optional)", id: "Gemini API Key Pribadi (Opsional)" },
  apiKeyLabelStandalone: { en: "Personal Gemini API Key (Required)", id: "Gemini API Key Pribadi (Wajib)" },
  apiKeyPlaceholder: { en: "AIzaSy... (leave empty for Default mode)", id: "AIzaSy... (kosongkan untuk mode Default)" },
  apiKeyPlaceholderStandalone: { en: "Paste your AIzaSy... key here", id: "Tempel API Key AIzaSy... Anda di sini" },
  apiTextModelLabel: { en: "Text & Vision Model (Enhance, Scan, Video Prompt)", id: "Model Teks & Vision (Enhance, Scan, Prompt Video)" },
  apiImageModelLabel: { en: "Image Generation Model", id: "Model Pembuatan Gambar" },
  apiFreeTierHint: { en: "Free Tier Note: Text/Vision models (Gemini Helium / 3.8 Flash) work on the Gemini API Free Tier. Image generation via personal API key requires a Paid billing account, so keep 'Default Canvas' selected for images if you are on the Free Tier.", id: "Catatan Free Tier: Model Teks/Vision (Gemini Helium / 3.8 Flash) bisa dipakai gratis dengan API Key Free Tier. Namun pembuatan gambar via API key memerlukan akun Paid/Billing, jadi biarkan pilihan 'Default Canvas' untuk gambar jika memakai Free Tier." },
  apiFreeTierHintStandalone: { en: "Free Tier Note: Text/Vision models (Gemini Helium / 3.8 Flash) work on the Gemini API Free Tier. Image generation in APK/standalone requires a Paid Billing account at Google AI Studio.", id: "Catatan Free Tier: Model Teks/Vision (Gemini Helium / 3.8 Flash) bisa dipakai gratis dengan API Key Free Tier. Namun pembuatan gambar di APK/standalone wajib akun dengan Billing aktif (Paid Tier) di Google AI Studio." },
  apiActiveStatusLabel: { en: "Active Runtime Configuration", id: "Konfigurasi Aktif Saat Ini" },
  apiResetDefaultBtn: { en: "Reset to Default (No Key)", id: "Reset ke Default (Tanpa Key)" },
  apiResetDefaultBtnStandalone: { en: "Clear API Key", id: "Hapus API Key" },
  apiSaveBtn: { en: "Save & Close", id: "Simpan & Tutup" },
  apiGetKeyLink: { en: "Get free API key at Google AI Studio", id: "Buat API key gratis di Google AI Studio" },
  apiRememberKeyLabel: { en: "Remember this key on this device (stored in browser local storage)", id: "Ingat key ini di perangkat ini (tersimpan di local storage browser)" },
  apiRememberKeyLabelApk: { en: "Remember this key on this device (Android Secure Storage / local fallback)", id: "Ingat key ini di perangkat ini (Android Secure Storage / fallback lokal)" },
  apiStorageSecure: { en: "Storage backend: Android Secure Storage (encrypted via Keystore).", id: "Media simpan: Android Secure Storage (terenkripsi Keystore)." },
  apiStorageLocal: { en: "Storage backend: Browser local storage (not encrypted).", id: "Media simpan: Local storage browser (tidak terenkripsi)." },
  apiTestBtn: { en: "Test API Key", id: "Tes API Key" },
  apiTestingBtn: { en: "Testing...", id: "Menguji..." },
  apiTestEmpty: { en: "Enter an API key first before testing.", id: "Masukkan API Key terlebih dahulu sebelum menguji." },
  apiTestSuccess: { en: "API key is valid and text model responded! Reminder: image generation requires Paid Billing enabled on this key.", id: "API Key valid dan model teks merespons! Catatan: generate gambar tetap butuh Billing aktif (Paid Tier) pada key ini." },
  apiMissingKeyGate: { en: "Please enter your personal Gemini API Key first to use AI features in standalone/APK mode.", id: "Masukkan Gemini API Key pribadi Anda terlebih dahulu untuk memakai fitur AI di mode APK/standalone." },
  apiStandaloneBannerTitle: { en: "Standalone / APK Mode (Bring Your Own Key)", id: "Mode APK / Standalone (BYOK — Pakai Key Pribadi)" },
  apiStandaloneBannerDesc: { en: "Default Canvas mode is disabled outside Gemini Canvas. Enter your personal Gemini API Key from Google AI Studio. Text/Vision can use Free Tier; Image generation requires Paid Billing.", id: "Mode Default Canvas tidak aktif di luar Gemini Canvas. Masukkan Gemini API Key pribadi dari Google AI Studio. Teks/Vision bisa memakai Free Tier; Generate Gambar wajib Billing aktif (Paid Tier)." },
  apiOpenSetupBtn: { en: "Set API Key", id: "Atur API Key" },
};

function getText(lang = "id") {
  return Object.fromEntries(
    Object.entries(UI_STRINGS).map(([k, v]) => [k, v[lang as keyof typeof v] ?? v.en])
  ) as Record<string, string>;
}


// ===========================================================================
// LIB — sanitasi input & @tag helpers
// ===========================================================================
const MAX_BRAND_LENGTH = 80;
const MAX_IDEA_LENGTH = 500;
const MAX_TAG_LENGTH = 24;

function sanitizePromptText(text: string, maxLength = MAX_IDEA_LENGTH) {
  if (typeof text !== "string") return "";
  return text
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .replace(/"/g, '\\"');
}

function sanitizeBrandName(text: string) {
  return sanitizePromptText(text, MAX_BRAND_LENGTH);
}

function sanitizeCustomIdea(text: string) {
  return sanitizePromptText(text, MAX_IDEA_LENGTH);
}

function sanitizeTagValue(raw: string) {
  const cleaned = String(raw || "")
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, MAX_TAG_LENGTH);
  return cleaned;
}

function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getNextIngredientTag(existing: { tag: string }[], prefix = "ref") {
  const used = new Set(existing.map((i) => (i.tag || "").toLowerCase()));
  let idx = 1;
  while (used.has(`${prefix}${idx}`)) idx++;
  return `${prefix}${idx}`;
}

function getRolePromptLabel(role: string) {
  switch (role) {
    case "character": return "CHARACTER / SUBJECT REFERENCE";
    case "logo": return "LOGO / BRANDING REFERENCE";
    case "outfit": return "OUTFIT / CLOTHING REFERENCE";
    case "prop": return "PROP / OBJECT REFERENCE";
    default: return "STYLE & ENVIRONMENT REFERENCE";
  }
}

function getRoleShortLabel(role: string, lang = "id") {
  const found = OPTION_GROUPS.ingredientRole.find((o) => o.value === role);
  if (!found) return role;
  return lang === "en" ? found.labelEn : found.labelId;
}

function replaceTagsWithImageNumbers(text: string, tagToNum: Record<string, number>) {
  if (!text) return "";
  const tags = Object.keys(tagToNum).sort((a, b) => b.length - a.length);
  let out = text;
  for (const lowerTag of tags) {
    const imgNum = tagToNum[lowerTag];
    const rx = new RegExp(`(^|[^a-zA-Z0-9_])@${escapeRegExp(lowerTag)}(?![a-zA-Z0-9_-])`, "gi");
    out = out.replace(rx, `$1[IMAGE ${imgNum}]`);
  }
  return out;
}

function findReferencedMainIngredients(texts: string[], mainIngredients: IngredientItem[]) {
  const combined = texts.join(" \n ");
  return (mainIngredients || []).filter((ing) => {
    const clean = sanitizeTagValue(ing.tag);
    if (!clean) return false;
    const rx = new RegExp(`(^|[^a-zA-Z0-9_])@${escapeRegExp(clean)}(?![a-zA-Z0-9_-])`, "i");
    return rx.test(combined);
  });
}

function wantsLiteralText(rawIdea: string) {
  return /\b(tulisan|bertuliskan|teks|text|sign|neon|logo|plakat|papan nama|huruf|banner|kaligrafi|quote)\b|["'“”]/i.test(
    rawIdea || ""
  );
}


// ===========================================================================
// LIB — Capacitor Plugin Bridge & Secure API Key Storage (Zero direct imports)
// ===========================================================================
const API_CONFIG_KEY = "ai_bg_api_config:v1";
const SECURE_API_KEY_SLOT = "ai_bg_personal_gemini_api_key_v1";
const LOCAL_API_KEY_FALLBACK_SLOT = `${API_CONFIG_KEY}:key`;

function getCapPlugin(name: string): any {
  if (typeof window === "undefined") return null;
  return (window as any).Capacitor?.Plugins?.[name] || null;
}

function hasSecureStoragePlugin(): boolean {
  return isCapacitorNative() && !!getCapPlugin("SecureStoragePlugin")?.set;
}

async function saveApiKeySecurely(key: string): Promise<"secure" | "local"> {
  const clean = (key || "").trim();
  if (!clean) {
    await removeApiKeySecurely();
    return hasSecureStoragePlugin() ? "secure" : "local";
  }
  const plugin = getCapPlugin("SecureStoragePlugin");
  if (isCapacitorNative() && plugin?.set) {
    try {
      await plugin.set({ key: SECURE_API_KEY_SLOT, value: clean });
      try { localStorage.removeItem(LOCAL_API_KEY_FALLBACK_SLOT); } catch { /* ignore */ }
      return "secure";
    } catch (e) {
      console.warn("SecureStorage set fallback:", e);
    }
  }
  try { localStorage.setItem(LOCAL_API_KEY_FALLBACK_SLOT, clean); } catch { /* ignore */ }
  return "local";
}

async function loadApiKeySecurely(): Promise<{ key: string; backend: "secure" | "local" }> {
  const plugin = getCapPlugin("SecureStoragePlugin");
  if (isCapacitorNative() && plugin?.get) {
    try {
      const res = await plugin.get({ key: SECURE_API_KEY_SLOT });
      if (typeof res?.value === "string" && res.value) {
        return { key: res.value, backend: "secure" };
      }
    } catch {
      // Key does not exist yet
    }
    return { key: "", backend: "secure" };
  }
  try {
    return { key: localStorage.getItem(LOCAL_API_KEY_FALLBACK_SLOT) || "", backend: "local" };
  } catch {
    return { key: "", backend: "local" };
  }
}

async function removeApiKeySecurely(): Promise<void> {
  const plugin = getCapPlugin("SecureStoragePlugin");
  if (isCapacitorNative() && plugin?.remove) {
    try { await plugin.remove({ key: SECURE_API_KEY_SLOT }); } catch { /* ignore */ }
  }
  try { localStorage.removeItem(LOCAL_API_KEY_FALLBACK_SLOT); } catch { /* ignore */ }
}


// ===========================================================================
// LIB — API client (timeout + abort + retry + parse aman + tes API key)
// ===========================================================================
interface ApiRuntimeConfig {
  customApiKey: string;
  customTextModel: string;
  customImageModel: string;
  rememberApiKey?: boolean;
}

const defaultApiConfig: ApiRuntimeConfig = {
  customApiKey: "",
  customTextModel: FREE_TIER_TEXT_MODEL,
  customImageModel: IS_STANDALONE_BYOK ? STANDALONE_DEFAULT_IMAGE_MODEL : "canvas-default",
  rememberApiKey: IS_STANDALONE_BYOK,
};

let activeApiConfig: ApiRuntimeConfig = { ...defaultApiConfig };

function setActiveApiConfig(cfg: ApiRuntimeConfig) {
  activeApiConfig = { ...cfg };
}

function getEffectiveTextConfig(cfg: ApiRuntimeConfig = activeApiConfig) {
  const userKey = (cfg.customApiKey || "").trim();
  if (!userKey) {
    if (IS_STANDALONE_BYOK) {
      return {
        model: cfg.customTextModel || FREE_TIER_TEXT_MODEL,
        key: "",
        isCustom: true,
        isMissingKey: true,
      };
    }
    return { model: DEFAULT_TEXT_MODEL, key: apiKey, isCustom: false, isMissingKey: false };
  }
  return {
    model: cfg.customTextModel || FREE_TIER_TEXT_MODEL,
    key: userKey,
    isCustom: true,
    isMissingKey: false,
  };
}

function getEffectiveImageConfig(cfg: ApiRuntimeConfig = activeApiConfig) {
  const userKey = (cfg.customApiKey || "").trim();
  if (!userKey) {
    if (IS_STANDALONE_BYOK) {
      const m = cfg.customImageModel && cfg.customImageModel !== "canvas-default"
        ? cfg.customImageModel
        : STANDALONE_DEFAULT_IMAGE_MODEL;
      return { model: m, key: "", isCustom: true, isMissingKey: true };
    }
    return { model: DEFAULT_IMAGE_MODEL, key: apiKey, isCustom: false, isMissingKey: false };
  }
  if (!IS_STANDALONE_BYOK && cfg.customImageModel === "canvas-default") {
    return { model: DEFAULT_IMAGE_MODEL, key: apiKey, isCustom: false, isMissingKey: false };
  }
  const chosen = cfg.customImageModel && cfg.customImageModel !== "canvas-default"
    ? cfg.customImageModel
    : (IS_STANDALONE_BYOK ? STANDALONE_DEFAULT_IMAGE_MODEL : PAID_TIER_IMAGE_MODEL);
  return { model: chosen, key: userKey, isCustom: true, isMissingKey: false };
}

function snapshotApiConfig(): ApiRuntimeConfig {
  return { ...activeApiConfig };
}

function createMissingApiKeyError() {
  return Object.assign(
    new Error("Gemini API Key pribadi belum diisi. Buka menu Model & API untuk memasukkan API Key dari Google AI Studio."),
    { name: "MissingApiKeyError" }
  );
}

// Mode default Canvas WAJIB pola ?key=${apiKey}. Mode custom key / APK: header x-goog-api-key.
function buildModelRequest(kind: "text" | "image", cfg: ApiRuntimeConfig = activeApiConfig) {
  const eff = kind === "image" ? getEffectiveImageConfig(cfg) : getEffectiveTextConfig(cfg);
  if (eff.isMissingKey) {
    throw createMissingApiKeyError();
  }
  const base = `https://generativelanguage.googleapis.com/v1beta/models/${eff.model}:generateContent`;
  if (!eff.isCustom) {
    return { url: `${base}?key=${apiKey}`, headers: {} as Record<string, string>, model: eff.model, isCustom: false };
  }
  return {
    url: base,
    headers: { "x-goog-api-key": eff.key } as Record<string, string>,
    model: eff.model,
    isCustom: true,
  };
}

const MINIMAL_THINKING_MODELS = ["gemini-helium", "gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
function withThinkingLevel(payload: any, model: string, level?: string) {
  if (!level) return payload;
  const effective = level === "minimal" && !MINIMAL_THINKING_MODELS.includes(model) ? "low" : level;
  return {
    ...payload,
    generationConfig: {
      ...(payload.generationConfig || {}),
      thinkingConfig: { thinkingLevel: effective },
    },
  };
}

function parseJsonSafe(text: string): { ok: boolean; value?: any; error?: string } {
  if (!text) return { ok: false, error: "Empty API response." };
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return { ok: true, value: JSON.parse(stripped) };
  } catch (e: any) {
    return { ok: false, error: `Invalid JSON from API: ${e?.message || "parse error"}` };
  }
}

function extractErrorMessage(errorObj: any) {
  try {
    if (typeof errorObj === "string") {
      const parsed = JSON.parse(errorObj);
      return parsed?.error?.message || parsed?.message || errorObj;
    }
    return errorObj?.message || String(errorObj);
  } catch {
    return String(errorObj).slice(0, 200);
  }
}

function abortableSleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parseRetryAfterMs(res: Response) {
  const raw = res.headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const when = Date.parse(raw);
  return Number.isNaN(when) ? null : Math.max(0, when - Date.now());
}

function combineSignals(sigA: AbortSignal | null | undefined, sigB: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  if (!sigA) return { signal: sigB, cleanup: () => {} };
  if (typeof AbortSignal !== "undefined" && typeof (AbortSignal as any).any === "function") {
    return { signal: (AbortSignal as any).any([sigA, sigB]), cleanup: () => {} };
  }
  const merged = new AbortController();
  const forwardA = () => merged.abort();
  const forwardB = () => merged.abort();
  if (sigA.aborted || sigB.aborted) {
    merged.abort();
  } else {
    sigA.addEventListener("abort", forwardA, { once: true });
    sigB.addEventListener("abort", forwardB, { once: true });
  }
  return {
    signal: merged.signal,
    cleanup: () => {
      sigA.removeEventListener("abort", forwardA);
      sigB.removeEventListener("abort", forwardB);
    },
  };
}

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  { maxRetries = 3, timeoutMs = API_TIMEOUT_MS }: { maxRetries?: number; timeoutMs?: number } = {}
) {
  let lastError: any;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const timeoutController = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, timeoutMs);
    const { signal, cleanup } = combineSignals(options.signal, timeoutController.signal);
    try {
      const res = await fetch(url, { ...options, signal });
      clearTimeout(timer);
      cleanup();
      if ((res.status === 429 || res.status === 503) && attempt < maxRetries - 1) {
        const retryAfter = parseRetryAfterMs(res);
        if (retryAfter !== null && retryAfter > 60000) return res;
        const base = retryAfter ?? Math.pow(2, attempt) * 2000;
        const delay = base + Math.random() * 500;
        console.warn(`Rate limited (${res.status}), retrying in ${Math.round(delay)}ms... (attempt ${attempt + 1}/${maxRetries})`);
        await abortableSleep(delay, options.signal || undefined);
        continue;
      }
      return res;
    } catch (err: any) {
      clearTimeout(timer);
      cleanup();
      if (options.signal?.aborted) {
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      }
      if (timedOut) {
        throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s. Coba lagi, atau kurangi jumlah variasi.`);
      }
      if (err?.name === "AbortError") throw err;
      lastError = err;
      if (attempt < maxRetries - 1) {
        await abortableSleep(Math.pow(2, attempt) * 1000 + Math.random() * 500, options.signal || undefined);
      }
    }
  }
  throw lastError;
}

function formatApiError(status: number, errText: string, model: string, isCustom: boolean) {
  const raw = extractErrorMessage(errText);
  if (isCustom && status === 400 && /API_KEY_INVALID|API key not valid/i.test(`${raw} ${errText}`)) {
    return `API Key tidak valid. Periksa kembali Gemini API Key dari Google AI Studio. (400: ${raw})`;
  }
  const isImageModel = (model.includes("image") || model.includes("nano-banana"));
  const paidHint =
    isCustom &&
    isImageModel &&
    (status === 403 || status === 429 || (status === 400 && /limit:\s*0|free tier|billing|paid|quota/i.test(`${raw} ${errText}`))) &&
    /limit:\s*0|free tier|billing|paid|permission|quota/i.test(`${raw} ${errText}`);
  if (paidHint) {
    if (IS_STANDALONE_BYOK) {
      return `${model} membutuhkan API Key dengan Billing aktif (Paid Tier) di Google AI Studio. Free Tier hanya mendukung model Teks/Vision. Aktifkan billing atau ganti ke key Paid Tier. (${status}: ${raw})`;
    }
    return `${model} membutuhkan API key berbayar (paid tier) dan tidak tersedia di free tier. Ganti model gambar ke "Default Canvas" atau aktifkan billing di Google AI Studio. (${status}: ${raw})`;
  }
  return `${status} - ${raw}`;
}

async function testGeminiApiKey(
  rawKey: string,
  textModel: string,
  signal?: AbortSignal
): Promise<{ ok: boolean; status?: number; model: string; error?: string }> {
  const key = (rawKey || "").trim();
  const model = textModel || FREE_TIER_TEXT_MODEL;
  if (!key) return { ok: false, model, error: "API Key kosong." };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const payload = withThinkingLevel(
    {
      contents: [{ role: "user", parts: [{ text: "Reply OK" }] }],
      generationConfig: { maxOutputTokens: 32 },
    },
    model,
    "minimal"
  );
  const res = await fetchWithRetry(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(payload),
      signal,
    },
    { maxRetries: 1, timeoutMs: 20000 }
  );
  if (!res.ok) {
    const errText = await res.text();
    const raw = extractErrorMessage(errText);
    if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(`${raw} ${errText}`)) {
      return { ok: false, status: res.status, model, error: `API Key tidak valid (400). Periksa kembali key dari Google AI Studio.` };
    }
    if (res.status === 403) {
      return { ok: false, status: res.status, model, error: `Akses ditolak (403). Pastikan API Key aktif dan tidak dibatasi domain/referrer. (${raw})` };
    }
    if (res.status === 404) {
      return { ok: false, status: res.status, model, error: `Model "${model}" tidak tersedia untuk key ini (404). Coba pilih model teks lain.` };
    }
    if (res.status === 429) {
      return { ok: false, status: res.status, model, error: `Kuota / rate limit tercapai (429): ${raw}` };
    }
    return { ok: false, status: res.status, model, error: `${res.status} - ${raw}` };
  }
  return { ok: true, status: res.status, model };
}

function parseImageResponse(result: any): { ok: boolean; dataUrl?: string; error?: string } {
  const candidate = result?.candidates?.[0];
  const part = candidate?.content?.parts?.find((p: any) => p.inlineData);
  if (part) {
    return { ok: true, dataUrl: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}` };
  }
  const blockReason = result?.promptFeedback?.blockReason;
  if (blockReason) return { ok: false, error: `API blocked the prompt. Reason: ${blockReason}` };
  const textMsg = candidate?.content?.parts?.find((p: any) => p.text)?.text;
  if (textMsg) return { ok: false, error: `API returned text: ${textMsg}` };
  if (candidate?.finishReason) {
    return { ok: false, error: `API halted generation. Reason: ${candidate.finishReason}` };
  }
  return { ok: false, error: "API did not return image data. Check image/prompt safety." };
}

async function generateImage(
  payload: any,
  { signal, config, body }: { signal?: AbortSignal; config?: ApiRuntimeConfig; body?: string } = {}
): Promise<string> {
  const req = buildModelRequest("image", config);
  const response = await fetchWithRetry(
    req.url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...req.headers },
      body: body ?? JSON.stringify(payload),
      signal,
    },
    { maxRetries: 1 }
  );
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(formatApiError(response.status, errText, req.model, req.isCustom));
  }
  const parsed = parseJsonSafe(await response.text());
  if (!parsed.ok) throw new Error(parsed.error || "Invalid JSON response.");
  const img = parseImageResponse(parsed.value);
  if (!img.ok || !img.dataUrl) throw new Error(img.error || "No image returned.");
  return img.dataUrl;
}

async function generateText(
  payload: any,
  { signal, config, thinkingLevel }: { signal?: AbortSignal; config?: ApiRuntimeConfig; thinkingLevel?: string } = {}
): Promise<any> {
  const req = buildModelRequest("text", config);
  const finalPayload = withThinkingLevel(payload, req.model, thinkingLevel);
  const response = await fetchWithRetry(req.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...req.headers },
    body: JSON.stringify(finalPayload),
    signal,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(formatApiError(response.status, errText, req.model, req.isCustom));
  }
  const parsed = parseJsonSafe(await response.text());
  if (!parsed.ok) throw new Error(parsed.error || "Invalid JSON response.");
  return parsed.value;
}


// ===========================================================================
// LIB — prompt builder (fungsi murni)
// ===========================================================================
function isStorefrontRoom(roomType: string) {
  return STOREFRONT_KEYWORDS.some((k) => (roomType || "").toLowerCase().includes(k));
}

function buildPrompt({
  form,
  imageAnalysis = null,
  boundaryContext = "",
  foregroundInventory = "",
  ingredients = [],
}: {
  form: any;
  imageAnalysis?: ImageAnalysisResult | null;
  boundaryContext?: string;
  foregroundInventory?: string;
  ingredients?: IngredientItem[];
}) {
  const isFullVirtualBg = !!imageAnalysis?.isFullVirtualBg;
  const isOutpaint = !isFullVirtualBg && form.bgMode === "outpaint";
  const maskHex = MASK_HEX_MAP[form.maskColor]?.hex || "#FF0000";

  let activeBasePrompt = isFullVirtualBg
    ? VIRTUAL_BG_PROMPT.replace(/{MASK_COLOR}/g, form.maskColor)
    : (isOutpaint ? OUTPAINT_PROMPT : BASE_PROMPT)
        .replace(/{MASK_COLOR}/g, form.maskColor)
        .replace(/{MASK_HEX}/g, maskHex);

  if (!isFullVirtualBg && form.forceRealism) {
    const realismInstruction =
      "CRITICAL: You MUST COMPLETELY RE-RENDER the unmasked subject. Convert any anime, cartoon, or 3D character into a highly detailed, hyper-realistic, LIVE-ACTION HUMAN with real skin pores, realistic hair, and photographic materials. Do NOT keep the animated look. ";
    if (isOutpaint) {
      activeBasePrompt = activeBasePrompt.replace(
        "You MUST NOT alter, re-texture, recolor, add objects into, or modify ANY pixel inside the unmasked photograph—keep the person, face, clothing, chair, desk, laptops, microphones, bottles, red audio interface/props, and existing wall/panel surfaces inside the unmasked region 100% intact and untouched.",
        "You MUST RE-RENDER the unmasked region! Convert the cartoon/anime person into a hyper-realistic REAL HUMAN. Upgrade all unmasked objects to look like real-life photographic props. Do NOT keep the original animated aesthetics."
      );
      activeBasePrompt = realismInstruction + activeBasePrompt;
    } else {
      activeBasePrompt = activeBasePrompt.replace(
        "Do NOT alter the face, body, pose, skin tone, clothing, or identity of any person in the unmasked area - only adjust ambient lighting and color grading on them to match the new environment.",
        "You MUST RE-RENDER the unmasked region! Convert the cartoon/anime person into a hyper-realistic REAL HUMAN."
      );
      activeBasePrompt = realismInstruction + activeBasePrompt;
    }
  }

  const activeEdges = imageAnalysis?.activeMaskEdges || ["top", "bottom", "left", "right"];
  const isTopOnlyOrBottomAnchored =
    isOutpaint && activeEdges.includes("top") && !activeEdges.includes("bottom");

  const styleIngredient = (ingredients || []).find((i) => i.role === "style") || null;

  const roomDescription: string[] = [];
  if (form.tipeRuangan) {
    const roomTerm = isTopOnlyOrBottomAnchored
      ? `the upper wall and ceiling architecture of a ${form.tipeRuangan.replace(/\s*setup$/i, "")}`
      : `a ${form.tipeRuangan}`;
    roomDescription.push(`${roomTerm}${form.gayaDesain ? `, styled in ${form.gayaDesain}` : ""}`);
  } else if (form.gayaDesain) {
    roomDescription.push(
      isTopOnlyOrBottomAnchored
        ? `the upper wall and ceiling architecture styled in ${form.gayaDesain}`
        : `an environment styled in ${form.gayaDesain}`
    );
  }

  const hasDropdownDescription = roomDescription.length > 0;
  const rawDescription = hasDropdownDescription
    ? roomDescription.join(", ")
    : isFullVirtualBg
      ? "a clean, well-composed, realistic empty interior or studio room suitable as a virtual webcam backdrop"
      : isTopOnlyOrBottomAnchored
        ? "the natural upper-wall and ceiling continuation of the exact room shown in the lower unmasked photo"
        : isOutpaint
          ? "a natural, cohesive architectural extension of the existing room shown inside the unmasked camera frame"
          : "a tastefully designed, contextually appropriate environment that complements the existing foreground";

  let contextDescription: string;
  if (styleIngredient && hasDropdownDescription) {
    const activePriority = styleIngredient.stylePriority || "reference";
    contextDescription =
      activePriority === "dropdown"
        ? `${rawDescription} (the Style Reference image, if provided separately, should only inform secondary mood/color/texture cues — it must NOT override this description)`
        : `an environment whose architecture, materials, and mood primarily follow the separate Style Reference image, using "${rawDescription}" only as a fallback keyword set if that reference image is ambiguous or missing detail`;
  } else {
    contextDescription = rawDescription;
  }

  const isStylized = ["anime", "pixel", "cel-shaded", "donghua", "watercolor", "pixar", "3d animation", "toon", "comic book"].some(
    (keyword) => (form.gayaDesain || "").toLowerCase().includes(keyword)
  );

  let finalPrompt = isStylized
    ? "A high-quality, highly detailed masterpiece directive. "
    : "An ultra-realistic, cinematic photography directive, 8k resolution, highly detailed, photorealistic. ";

  finalPrompt += activeBasePrompt + " " + contextDescription + ".";

  if (form.pencahayaan) {
    finalPrompt += ` Illuminated by ${form.pencahayaan}.`;
  } else if (isOutpaint) {
    finalPrompt += ` Strictly match the existing indoor lighting direction, neutral-warm color temperature, and shadow falloff visible inside the unmasked camera frame.`;
  }

  finalPrompt +=
    " Flawless edge blending, matching exact color temperature and lighting direction. Keep the background sharply detailed and in focus so the new environment is clearly visible, with only a natural, subtle falloff at the very back of the scene.";

  if (form.cameraDirection === "front_facing") {
    finalPrompt += `\n\n[CAMERA DIRECTION & PERSPECTIVE — FRONT-FACING WEBCAM]: Front-facing straight-on camera perspective directly facing the back wall. Align the back wall parallel to the camera lens with symmetrical one-point perspective centered behind the frame/subject. Match the natural mild wide-angle lens distortion and moderate depth of field of a front-facing webcam—keep the background naturally sharp and realistic, not overly blurred like a telephoto DSLR.`;
  }

  const cleanBrand = sanitizeBrandName(form.customBrandName || "");
  if (isStorefrontRoom(form.tipeRuangan) && form.useStorefrontBrand && cleanBrand) {
    finalPrompt += `\n\n[STOREFRONT BRANDING INSTRUCTION]: If any shop sign, cafe board, minimarket fascia, or store name plaque is visible in the generated background, it MUST display ONLY the exact name "${cleanBrand}" cleanly and legibly.`;
  }

  if (isTopOnlyOrBottomAnchored) {
    const dynamicSubjects = foregroundInventory || "the main subjects and existing furniture";
    finalPrompt += `\n\n[CRITICAL UPPER-ELEVATION SPATIAL LOCK — NO DUPLICATE ROOM OR FURNITURE]:
1. SINGLE UNIFIED ROOM: The unmasked bottom section (${100 - Math.round(imageAnalysis?.anchorBox?.top || 60)}% of the canvas) ALREADY contains the lower half of the room: ${dynamicSubjects}.
2. UPPER WALL & CEILING ONLY: The ${form.maskColor}-masked upper area (${Math.round(imageAnalysis?.anchorBox?.top || 60)}% of the canvas) is strictly the UPPER WALL and HIGH CEILING directly ABOVE the unmasked area.
3. STRICT ANTI-DUPLICATION BAN: You MUST NEVER draw a second floor, NEVER draw another desk or table, and NEVER duplicate these items in the upper area: ${dynamicSubjects}!
4. VERTICAL SURFACE CONTINUITY: Continue any vertical elements straight upward across the seam without any horizontal divider, ledge, or shadow break.`;
  }

  if (isOutpaint && form.edgeBridging) {
    const edgeRules: string[] = [];
    if (activeEdges.includes("top")) {
      if (form.outpaintWallPolicy === "enclosed") {
        edgeRules.push(`- TOP BOUNDARY CONTINUATION: Seamlessly extend any vertical wall panels and the back wall straight upward from the exact pixel coordinates where they are cut off. Complete the top edge of any cropped monitor or cabinet at the seam, and transition the upper wall into a realistic architectural ceiling with recessed lighting or upper wall decor.`);
      } else {
        edgeRules.push(`- TOP BOUNDARY CONTINUATION: Complete the top edge of any cropped monitor, partition, or wall panel at the top seam before opening the upper space.`);
      }
    }
    if (activeEdges.includes("bottom")) {
      edgeRules.push(`- BOTTOM FOREGROUND EXTENSION: Extend the cropped desk surface, deskmat pattern, and lower chair structure naturally downward to the bottom of the frame.`);
    }
    if (activeEdges.includes("left") || activeEdges.includes("right")) {
      const sides = [activeEdges.includes("left") ? "LEFT" : null, activeEdges.includes("right") ? "RIGHT" : null]
        .filter(Boolean)
        .join(" & ");
      edgeRules.push(`- ${sides} SIDE COMPLETION: Logically finish any cropped furniture, shelves, chair armrests, or partitions along the ${sides.toLowerCase()} boundary and connect them to the floor and walls.`);
    }
    edgeRules.push(`- COLORED FOREGROUND PROP PROTECTION: Any small ${form.maskColor}-colored objects located on the desk inside the unmasked photo are real physical props—keep them 100% intact and NEVER duplicate them in the background.`);
    finalPrompt += `\n\n[MANDATORY ACTIVE-EDGE STRUCTURAL CONTINUATION (${activeEdges.map((e) => e.toUpperCase()).join(", ")})]:\n${edgeRules.join("\n")}`;
    if (boundaryContext.trim()) {
      finalPrompt += `\n\n[SPECIFIC BOUNDARY BLUEPRINT FROM REFERENCE PHOTO]:\n${boundaryContext.trim()}`;
    }
  }

  if (!isFullVirtualBg && !isOutpaint && form.ubahStrukturMeja) {
    finalPrompt += `\n\n[CRITICAL FURNITURE OVERRIDE]: You are explicitly required to COMPLETELY REDESIGN and MORPH the physical structure, shape, and style of the main desk/table/furniture. Do not preserve its original boring form; aggressively adapt its architecture to match the new environment perfectly.`;
  }

  const tagToNum: Record<string, number> = {};
  (ingredients || []).forEach((ing, idx) => {
    const cleanTag = sanitizeTagValue(ing.tag);
    if (cleanTag) tagToNum[cleanTag.toLowerCase()] = idx + 2;
  });

  const rawCustomIdea = form.ideCustom.trim();
  const customIdeaSource = sanitizeCustomIdea(form.ideCustomEnglish || form.ideCustom || "");
  if (customIdeaSource) {
    const resolvedIdea = Object.keys(tagToNum).length > 0
      ? replaceTagsWithImageNumbers(customIdeaSource, tagToNum)
      : customIdeaSource;
    if (wantsLiteralText(rawCustomIdea)) {
      finalPrompt += `\n\n[CRITICAL USER REQUEST — SIGNAGE / SCENE ELEMENT]: Prominent visual element to integrate into the generated area: ${resolvedIdea}. (IMPORTANT: Render ONLY the intended name/title text on the sign/logo, and NEVER render descriptive instruction words like "bingkai neon", "neon frame", or "tulisan" as visible text).`;
    } else {
      finalPrompt += `\n\n[CRITICAL USER SCENE THEME & VISUAL CONCEPT]: Design the generated environment, architecture, decor, and atmosphere around this exact visual theme/concept: ${resolvedIdea}. STRICT ANTI-TEXT / ANTI-PLAQUE RULE: This is a visual scene description, NOT text to be written! You MUST NOT write, print, engrave, or render the words of this description as literal text, wall plaques, nameplates, signs, or typography anywhere in the image.`;
    }
    if (Object.keys(tagToNum).length > 0) {
      finalPrompt += `\n[INGREDIENT @TAG RULE]: Reference tags like @ref1 or @logo identify the attached ingredient images by number ([IMAGE 2], [IMAGE 3], etc.). NEVER render literal "@tag" strings as visible text anywhere in the image.`;
    }
  }

  if (!isFullVirtualBg && imageAnalysis?.floatingBox && imageAnalysis.anchorBox) {
    finalPrompt += ` IMPORTANT FLOATING WEBCAM FRAME NOTE: The unmasked content is a floating rectangular camera crop surrounded by ${form.maskColor} mask on all four sides (top: ${Math.round(imageAnalysis.anchorBox.top)}%, bottom: ${Math.round(imageAnalysis.anchorBox.bottom)}%, left: ${Math.round(imageAnalysis.anchorBox.left)}%, right: ${Math.round(imageAnalysis.anchorBox.right)}%). Align the 3D perspective vanishing point, camera tilt, and room geometry strictly with the interior of the unmasked box, extending the scene outward in all 4 directions without any visible rectangular border or seam.`;
  } else if (!isFullVirtualBg && imageAnalysis?.splitFrame) {
    finalPrompt += ` IMPORTANT SPLIT-FRAME CAMERA CROP NOTE: The unmasked camera frame is anchored to the ${imageAnalysis.edgeTouch.join(", ")} edge(s) and bordered by the ${form.maskColor} mask on the ${imageAnalysis.activeMaskEdges.join(", ")} side(s) (${Math.round(imageAnalysis.maskRatio * 100)}% of canvas). Extend the scene ONLY across the ${imageAnalysis.activeMaskEdges.join(" and ")} boundary while keeping a single continuous 3D camera perspective with zero horizontal split-screen seam.`;
  } else if (!isFullVirtualBg && imageAnalysis?.cornerAnchored) {
    finalPrompt += ` IMPORTANT COMPOSITION NOTE: The original unmasked subject touches the frame edge on the ${imageAnalysis.edgeTouch.join(" and ")} side(s). Establish one clear, consistent perspective vanishing point and concentrate natural blending on the sides that have ${form.maskColor} buffer.`;
  }

  if (!isFullVirtualBg && imageAnalysis?.highMaskRatio) {
    finalPrompt += ` Since roughly ${Math.round(imageAnalysis.maskRatio * 100)}% of the frame is generated area, strictly maintain a single consistent light source, color temperature, and material palette across the entire space.`;
  }

  if (form.forceRealism) {
    finalPrompt += `\n\n[CRITICAL LIVE-ACTION OVERRIDE]: The requested style is hyper-realistic LIVE ACTION. Even if the original reference contains cartoon, anime, 3D, or stylized elements, you MUST render the newly generated environment, objects, and characters with absolute photographic realism, real human physical attributes, real-world textures, and physical lighting. Reject illustrated or cel-shaded aesthetics entirely.`;
  }

  return finalPrompt.trim();
}

function resolveEditReferences(
  instruction: string,
  annotations: EditAnnotation[],
  mainIngredients: IngredientItem[],
  hasGuide: boolean
): { imageRefs: ResolvedImageRef[]; mainTagToNum: Record<string, number> } {
  const texts = [instruction || "", ...(annotations || []).map((a) => a.text || "")];
  const referencedMain = findReferencedMainIngredients(texts, mainIngredients);

  const imageRefs: ResolvedImageRef[] = [];
  const mainTagToNum: Record<string, number> = {};
  let nextNum = hasGuide ? 3 : 2;

  for (const ing of referencedMain) {
    const cleanTag = sanitizeTagValue(ing.tag);
    if (!cleanTag) continue;
    mainTagToNum[cleanTag.toLowerCase()] = nextNum;
    imageRefs.push({
      num: nextNum,
      tag: cleanTag,
      role: ing.role,
      excludeText: ing.excludeText || "",
      base64: ing.base64,
      scope: "main",
    });
    nextNum++;
  }

  (annotations || []).forEach((ann, idx) => {
    (ann.itemRefs || []).forEach((ref) => {
      if (!ref.base64) return;
      imageRefs.push({
        num: nextNum,
        tag: sanitizeTagValue(ref.tag) || `item${nextNum}`,
        role: "prop",
        excludeText: "",
        base64: ref.base64,
        scope: "item",
        boxNum: idx + 1,
      });
      nextNum++;
    });
  });

  return { imageRefs, mainTagToNum };
}

function buildEditPrompt({
  instruction,
  annotations = [],
  hasGuide = false,
  imageRefs = [],
  mainTagToNum = {},
}: {
  instruction: string;
  annotations?: EditAnnotation[];
  hasGuide?: boolean;
  imageRefs?: ResolvedImageRef[];
  mainTagToNum?: Record<string, number>;
}) {
  const cleanGlobal = sanitizeCustomIdea(replaceTagsWithImageNumbers(instruction || "", mainTagToNum));
  const lines: string[] = [];

  lines.push("CRITICAL INSTRUCTION: Edit [IMAGE 1] precisely as specified below while keeping all non-targeted areas, lighting, composition, and identity intact.");

  if (hasGuide && annotations.length > 0) {
    lines.push("LOCATION GUIDE: [IMAGE 2] shows numbered colored bounding boxes indicating the EXACT region(s) to edit. Those colored boxes, borders, labels, and numbers are ONLY location markers—NEVER draw any box, border, label, or number in the final output image!");
  }

  if (annotations.length > 0) {
    lines.push("\nTARGETED REGION EDITS:");
    annotations.forEach((ann, idx) => {
      const boxNum = idx + 1;
      const color = ANNOTATION_COLORS[idx % ANNOTATION_COLORS.length];
      const cx = Math.round(ann.box.x + ann.box.w / 2);
      const cy = Math.round(ann.box.y + ann.box.h / 2);
      const coords = `x:${Math.round(ann.box.x)}%–${Math.round(ann.box.x + ann.box.w)}%, y:${Math.round(ann.box.y)}%–${Math.round(ann.box.y + ann.box.h)}% (center ${cx}%, ${cy}%)`;
      const targetName = ann.label?.trim() ? `TARGET: "${sanitizePromptText(ann.label, 60)}"` : "TARGET AREA";
      const modeVerb =
        ann.mode === "remove"
          ? "REMOVE COMPLETELY and seamlessly fill with the natural surrounding background"
          : ann.mode === "style"
            ? "RESTYLE / RECOLOR ONLY"
            : "EDIT / MODIFY / REPLACE";

      const itemRefNums = imageRefs.filter((r) => r.scope === "item" && r.boxNum === boxNum).map((r) => `[IMAGE ${r.num}]`);
      const resolvedText = sanitizeCustomIdea(replaceTagsWithImageNumbers(ann.text || "", mainTagToNum));
      const parts: string[] = [`- BOX #${boxNum} (${color}, ${coords}) — ${targetName} — ACTION: ${modeVerb}.`];
      if (resolvedText) parts.push(`Instruction: ${resolvedText}.`);
      if (itemRefNums.length > 0) {
        parts.push(`Use attached item reference image(s) ${itemRefNums.join(", ")} directly inside this target area, blending perspective, lighting, and shadows naturally.`);
      }
      lines.push(parts.join(" "));
    });
  }

  if (cleanGlobal) {
    lines.push(`\nGLOBAL EDIT INSTRUCTION: ${cleanGlobal}`);
  }

  if (imageRefs.length > 0) {
    lines.push("\nREFERENCE IMAGE RULES:");
    imageRefs.forEach((ref) => {
      const scopeNote = ref.scope === "item" ? ` (specifically attached to BOX #${ref.boxNum})` : ` (tag @${ref.tag})`;
      const roleNote = ref.scope === "item" ? "OBJECT / ITEM REPLACEMENT OR INTEGRATION" : getRolePromptLabel(ref.role);
      const exNote = ref.excludeText.trim() ? ` Exclude: ${sanitizeCustomIdea(ref.excludeText)}.` : "";
      lines.push(`- [IMAGE ${ref.num}]${scopeNote}: ${roleNote}.${exNote}`);
    });
    lines.push("NEVER render literal '@tag' strings (such as @ref1, @logo) as visible text in the image.");
  }

  lines.push("\nMANDATORY QUALITY RULES: Maintain ultra-high resolution, photorealistic textures, natural lighting integration, and sharp focus. Do NOT degrade image quality, blur micro-details, or introduce watermarks/text artifacts.");
  return lines.join("\n").trim();
}

function buildImagePayload({
  promptText,
  baseImg,
  isEditMode = false,
  editGuideImg = null,
  ingredients = [],
  editImageRefs = [],
  finalAspectRatio,
  maskColor = "red",
}: {
  promptText: string;
  baseImg: string;
  isEditMode?: boolean;
  editGuideImg?: string | null;
  ingredients?: IngredientItem[];
  editImageRefs?: ResolvedImageRef[];
  finalAspectRatio: string;
  maskColor?: string;
}) {
  const { mime, b64Data } = splitDataUrl(baseImg);
  const parts: any[] = [];

  if (isEditMode) {
    parts.push({ text: promptText });
    parts.push({ text: "\n--- [IMAGE 1] BASE IMAGE TO EDIT ---" });
    parts.push({ inlineData: { mimeType: mime, data: b64Data } });
    if (editGuideImg) {
      const g = splitDataUrl(editGuideImg);
      parts.push({ text: "\n--- [IMAGE 2] EDIT LOCATION GUIDE (COLORED BOXES ONLY — DO NOT DRAW BOXES IN OUTPUT) ---" });
      parts.push({ inlineData: { mimeType: g.mime, data: g.b64Data } });
    }
    (editImageRefs || []).forEach((ref) => {
      const r = splitDataUrl(ref.base64);
      const label = ref.scope === "item"
        ? `\n--- [IMAGE ${ref.num}] ITEM REFERENCE FOR BOX #${ref.boxNum} ---`
        : `\n--- [IMAGE ${ref.num}] ${getRolePromptLabel(ref.role)} (@${ref.tag}) ---`;
      parts.push({ text: label });
      parts.push({ inlineData: { mimeType: r.mime, data: r.b64Data } });
    });
  } else if (ingredients && ingredients.length > 0) {
    const ingRules = ingredients.map((ing, idx) => {
      const imgNum = idx + 2;
      const roleTitle = getRolePromptLabel(ing.role);
      const tagHint = sanitizeTagValue(ing.tag) ? ` (@${sanitizeTagValue(ing.tag)})` : "";
      let desc = `[IMAGE ${imgNum}]${tagHint} — ${roleTitle}: `;
      if (ing.role === "style") {
        const framingNote = ing.analysis?.mismatch
          ? `Orientation (${ing.analysis.orientation}) differs from output (${ing.analysis.targetOrientation}) — DO NOT copy camera crop/layout; only reinterpret its style to fit [IMAGE 1].`
          : "DO NOT copy exact camera angle/layout; only borrow architecture, materials, palette, and lighting mood.";
        const priorityNote = ing.stylePriority === "dropdown"
          ? "Written description wins on conflict."
          : "This image wins for architecture, palette, and mood on conflict.";
        desc += `${framingNote} ${priorityNote}`;
      } else if (ing.role === "character") {
        desc += "Integrate or reference this character's face, hair, and visual identity consistently as requested, matching [IMAGE 1] lighting and perspective.";
      } else if (ing.role === "logo") {
        desc += "Incorporate this exact logo/branding cleanly onto signage, walls, apparel, or surfaces matching perspective and lighting. Keep shapes/letters faithful.";
      } else if (ing.role === "outfit") {
        desc += "Apply this clothing/outfit design, fabric, pattern, and colors cleanly where requested, matching body pose and lighting.";
      } else {
        desc += "Place/integrate this object/prop naturally into the generated area with matching perspective, scale, and lighting shadows.";
      }
      if (ing.excludeText?.trim()) {
        desc += ` SPECIFIC EXCLUSION: completely ignore ${sanitizeCustomIdea(ing.excludeText)} from [IMAGE ${imgNum}].`;
      } else if (ing.role === "style") {
        desc += ` GENERAL EXCLUSION: ignore any main foreground subject/person/desk inside [IMAGE ${imgNum}].`;
      }
      return desc;
    });

    parts.push({
      text: `${promptText}\n\n[CRITICAL MULTI-IMAGE INGREDIENTS INSTRUCTION]\n[IMAGE 1] is the BASE canvas/masked image that dictates STRICT camera POV, geometry, and unmasked region lock. Replace/fill the ${maskColor}-masked area using the ingredients below:\n${ingRules.join("\n")}\n\nNEVER write literal "@tag" words into the generated image.`,
    });
    parts.push({ text: "\n--- [IMAGE 1] BASE MASKED IMAGE (PRESERVE THIS POV & GEOMETRY) ---" });
    parts.push({ inlineData: { mimeType: mime, data: b64Data } });

    ingredients.forEach((ing, idx) => {
      const imgNum = idx + 2;
      const d = splitDataUrl(ing.base64);
      parts.push({ text: `\n--- [IMAGE ${imgNum}] ${getRolePromptLabel(ing.role)}${ing.tag ? ` (@${sanitizeTagValue(ing.tag)})` : ""} ---` });
      parts.push({ inlineData: { mimeType: d.mime, data: d.b64Data } });
    });
  } else {
    parts.push({ text: promptText });
    parts.push({ text: "\n--- [IMAGE 1] BASE MASKED IMAGE (PRESERVE THIS POV & GEOMETRY) ---" });
    parts.push({ inlineData: { mimeType: mime, data: b64Data } });
  }

  return {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: { aspectRatio: finalAspectRatio },
    },
  };
}


// ===========================================================================
// LIB — deteksi mask
// ===========================================================================
function isColorMask(r: number, g: number, b: number, color: string) {
  if (color === "red") return r > 135 && g < 110 && b < 110;
  if (color === "green") return g > 135 && r < 120 && b < 120;
  if (color === "blue") return b > 135 && r < 120 && g < 150;
  if (color === "yellow") return r > 135 && g > 135 && b < 110;
  return false;
}

function determineBestAspectRatio(w: number, h: number) {
  const ratio = w / h;
  if (ratio > 1.4) return "16:9";
  if (ratio > 1.15) return "4:3";
  if (ratio < 0.7) return "9:16";
  if (ratio < 0.85) return "3:4";
  return "1:1";
}

function getAspectClass(ratio: string) {
  switch (ratio) {
    case "16:9": return "aspect-video";
    case "1:1": return "aspect-square";
    case "4:3": return "aspect-[4/3]";
    case "3:4": return "aspect-[3/4]";
    default: return "aspect-[9/16]";
  }
}

function getOrientation(w: number, h: number) {
  if (w > h * 1.15) return "landscape";
  if (h > w * 1.15) return "portrait";
  return "square";
}

function aspectRatioToOrientation(ratioStr: string) {
  if (ratioStr === "auto") return "auto";
  const [a, b] = String(ratioStr).split(":").map(Number);
  if (!a || !b) return "square";
  if (a > b * 1.15) return "landscape";
  if (b > a * 1.15) return "portrait";
  return "square";
}

function analyzeMaskPixels(data: Uint8ClampedArray, w: number, h: number, color: string): ImageAnalysisResult {
  const rowMaskCounts = new Int32Array(h);
  let totalMaskCount = 0;
  for (let y = 0; y < h; y++) {
    let rowCount = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (isColorMask(data[i], data[i + 1], data[i + 2], color)) rowCount++;
    }
    rowMaskCounts[y] = rowCount;
    totalMaskCount += rowCount;
  }
  const totalPixels = w * h;
  const maskRatio = totalPixels > 0 ? totalMaskCount / totalPixels : 0;
  const isFullVirtualBg = maskRatio >= FULL_VIRTUAL_BG_RATIO;

  const ROW_MASK_THRESHOLD = 0.85;
  let photoMinY = 0;
  while (photoMinY < h && rowMaskCounts[photoMinY] / w > ROW_MASK_THRESHOLD) photoMinY++;
  let photoMaxY = h - 1;
  while (photoMaxY > photoMinY && rowMaskCounts[photoMaxY] / w > ROW_MASK_THRESHOLD) photoMaxY--;

  const bandHeight = Math.max(1, photoMaxY - photoMinY + 1);
  const colMaskCountsInBand = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let colCount = 0;
    for (let y = photoMinY; y <= photoMaxY; y++) {
      const i = (y * w + x) * 4;
      if (isColorMask(data[i], data[i + 1], data[i + 2], color)) colCount++;
    }
    colMaskCountsInBand[x] = colCount;
  }
  const COL_MASK_THRESHOLD = 0.85;
  let photoMinX = 0;
  while (photoMinX < w && colMaskCountsInBand[photoMinX] / bandHeight > COL_MASK_THRESHOLD) photoMinX++;
  let photoMaxX = w - 1;
  while (photoMaxX > photoMinX && colMaskCountsInBand[photoMaxX] / bandHeight > COL_MASK_THRESHOLD) photoMaxX--;

  const hasRealContent = !isFullVirtualBg && photoMaxX > photoMinX && photoMaxY > photoMinY;
  let anchorBox: ImageAnalysisResult["anchorBox"] = null;
  const edgeTouch: string[] = [];
  const activeMaskEdges: string[] = [];
  if (hasRealContent) {
    anchorBox = {
      left: (photoMinX / w) * 100,
      right: ((w - 1 - photoMaxX) / w) * 100,
      top: (photoMinY / h) * 100,
      bottom: ((h - 1 - photoMaxY) / h) * 100,
      pixelBox: { minX: photoMinX, maxX: photoMaxX, minY: photoMinY, maxY: photoMaxY, w, h },
    };
    const EDGE_MARGIN = 3.5;
    if (anchorBox.left <= EDGE_MARGIN) edgeTouch.push("left"); else activeMaskEdges.push("left");
    if (anchorBox.right <= EDGE_MARGIN) edgeTouch.push("right"); else activeMaskEdges.push("right");
    if (anchorBox.top <= EDGE_MARGIN) edgeTouch.push("top"); else activeMaskEdges.push("top");
    if (anchorBox.bottom <= EDGE_MARGIN) edgeTouch.push("bottom"); else activeMaskEdges.push("bottom");
  }
  const isFloatingBox = hasRealContent && activeMaskEdges.length === 4 && maskRatio > 0.2;
  const isSplitFrame = hasRealContent && activeMaskEdges.length >= 1 && activeMaskEdges.length <= 3 && maskRatio > 0.18;
  return {
    maskRatio,
    anchorBox,
    edgeTouch,
    activeMaskEdges,
    highMaskRatio: maskRatio > 0.6,
    cornerAnchored: edgeTouch.length >= 2,
    floatingBox: isFloatingBox,
    splitFrame: isSplitFrame,
    isOutpaintCandidate: isFloatingBox || isSplitFrame,
    isFullVirtualBg,
  };
}


// ===========================================================================
// LIB — composite pixel-lock (canvas) & edit guide overlay
// ===========================================================================
function computeSafeBox({ cw, ch, anchorBox, activeEdges, featherScale = 100 }: any) {
  const boxTop = (anchorBox.top / 100) * ch;
  const boxBottom = ch - (anchorBox.bottom / 100) * ch;
  const boxLeft = (anchorBox.left / 100) * cw;
  const boxRight = cw - (anchorBox.right / 100) * cw;
  const scaleFactor = (featherScale || 100) / 100;
  const SEAM_INSET = Math.round(Math.max(cw, ch) * 0.012 * scaleFactor);
  const FEATHER_WIDTH = Math.max(4, Math.round(Math.max(cw, ch) * 0.022 * scaleFactor));
  return {
    safeTop: activeEdges.includes("top") ? boxTop + SEAM_INSET : 0,
    safeBottom: activeEdges.includes("bottom") ? boxBottom - SEAM_INSET : ch,
    safeLeft: activeEdges.includes("left") ? boxLeft + SEAM_INSET : 0,
    safeRight: activeEdges.includes("right") ? boxRight - SEAM_INSET : cw,
    FEATHER_WIDTH,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function downscaleDataUrlForAnalysis(dataUrl: string, maxDim = 768, quality = 0.85): Promise<string> {
  try {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    if (scale >= 1 && dataUrl.startsWith("data:image/jpeg")) return dataUrl;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    return dataUrl;
  }
}

async function cropBoxFromDataUrl(dataUrl: string, box: BoxRect, maxDim = 512): Promise<string> {
  const img = await loadImage(dataUrl);
  const sx = Math.max(0, Math.floor((box.x / 100) * img.width));
  const sy = Math.max(0, Math.floor((box.y / 100) * img.height));
  const sw = Math.max(8, Math.min(img.width - sx, Math.ceil((box.w / 100) * img.width)));
  const sh = Math.max(8, Math.min(img.height - sy, Math.ceil((box.h / 100) * img.height)));
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(sw * scale));
  canvas.height = Math.max(8, Math.round(sh * scale));
  canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function renderEditGuideOverlay(baseDataUrl: string, annotations: EditAnnotation[]): Promise<string | null> {
  if (!annotations || annotations.length === 0) return null;
  try {
    const img = await loadImage(baseDataUrl);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const strokeW = Math.max(3, Math.round(Math.max(canvas.width, canvas.height) * 0.0045));
    const fontSize = Math.max(16, Math.round(Math.max(canvas.width, canvas.height) * 0.028));

    annotations.forEach((ann, idx) => {
      const color = ANNOTATION_COLORS[idx % ANNOTATION_COLORS.length];
      const rx = (ann.box.x / 100) * canvas.width;
      const ry = (ann.box.y / 100) * canvas.height;
      const rw = (ann.box.w / 100) * canvas.width;
      const rh = (ann.box.h / 100) * canvas.height;

      ctx.save();
      ctx.fillStyle = `${color}26`;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeW;
      ctx.strokeRect(rx, ry, rw, rh);

      const badgeText = `#${idx + 1}`;
      ctx.font = `bold ${fontSize}px sans-serif`;
      const tw = ctx.measureText(badgeText).width;
      const padX = Math.round(fontSize * 0.45);
      const bh = Math.round(fontSize * 1.35);
      const bw = tw + padX * 2;
      const by = ry - bh >= 0 ? ry - bh : ry;
      ctx.fillStyle = color;
      ctx.fillRect(rx, by, bw, bh);
      ctx.fillStyle = "#0a0c10";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, rx + padX, by + bh / 2);
      ctx.restore();
    });

    return canvas.toDataURL("image/jpeg", 0.9);
  } catch (err) {
    console.warn("Edit guide overlay failed:", err);
    return null;
  }
}

async function compositeOriginalCoreOntoGenerated(generatedDataUrl: string, ctx: any) {
  const { rawOriginalDataUrl, form, imageAnalysis } = ctx;
  if (
    !rawOriginalDataUrl ||
    imageAnalysis?.isFullVirtualBg ||
    form.bgMode !== "outpaint" ||
    !form.lockOriginalPixels ||
    form.forceRealism ||
    !imageAnalysis?.anchorBox?.pixelBox
  ) {
    return generatedDataUrl;
  }
  try {
    const [genImg, origImg] = await Promise.all([
      loadImage(generatedDataUrl),
      loadImage(rawOriginalDataUrl),
    ]);
    const cw = genImg.width;
    const ch = genImg.height;
    const activeEdges = imageAnalysis.activeMaskEdges || [];
    const { safeTop, safeBottom, safeLeft, safeRight, FEATHER_WIDTH } = computeSafeBox({
      cw, ch, anchorBox: imageAnalysis.anchorBox, activeEdges, featherScale: form.featherScale,
    });

    const main = document.createElement("canvas");
    main.width = cw; main.height = ch;
    const mctx = main.getContext("2d")!;
    mctx.drawImage(genImg, 0, 0, cw, ch);

    const layer = document.createElement("canvas");
    layer.width = cw; layer.height = ch;
    const lctx = layer.getContext("2d")!;
    lctx.drawImage(origImg, 0, 0, cw, ch);

    const imgData = lctx.getImageData(0, 0, cw, ch);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (isColorMask(d[i], d[i + 1], d[i + 2], form.maskColor)) d[i + 3] = 0;
    }
    lctx.putImageData(imgData, 0, 0);

    const mask = document.createElement("canvas");
    mask.width = cw; mask.height = ch;
    const xctx = mask.getContext("2d")!;
    xctx.fillStyle = "#fff";
    xctx.fillRect(safeLeft, safeTop, safeRight - safeLeft, safeBottom - safeTop);

    if (activeEdges.includes("top")) {
      const g = xctx.createLinearGradient(0, safeTop, 0, safeTop + FEATHER_WIDTH);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      xctx.globalCompositeOperation = "destination-out";
      xctx.fillStyle = g; xctx.fillRect(safeLeft, safeTop, safeRight - safeLeft, FEATHER_WIDTH);
      xctx.globalCompositeOperation = "source-over";
    }
    if (activeEdges.includes("bottom")) {
      const g = xctx.createLinearGradient(0, safeBottom - FEATHER_WIDTH, 0, safeBottom);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
      xctx.globalCompositeOperation = "destination-out";
      xctx.fillStyle = g; xctx.fillRect(safeLeft, safeBottom - FEATHER_WIDTH, safeRight - safeLeft, FEATHER_WIDTH);
      xctx.globalCompositeOperation = "source-over";
    }
    if (activeEdges.includes("left")) {
      const g = xctx.createLinearGradient(safeLeft, 0, safeLeft + FEATHER_WIDTH, 0);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      xctx.globalCompositeOperation = "destination-out";
      xctx.fillStyle = g; xctx.fillRect(safeLeft, safeTop, FEATHER_WIDTH, safeBottom - safeTop);
      xctx.globalCompositeOperation = "source-over";
    }
    if (activeEdges.includes("right")) {
      const g = xctx.createLinearGradient(safeRight - FEATHER_WIDTH, 0, safeRight, 0);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
      xctx.globalCompositeOperation = "destination-out";
      xctx.fillStyle = g; xctx.fillRect(safeRight - FEATHER_WIDTH, safeTop, FEATHER_WIDTH, safeBottom - safeTop);
      xctx.globalCompositeOperation = "source-over";
    }
    lctx.globalCompositeOperation = "destination-in";
    lctx.drawImage(mask, 0, 0);
    lctx.globalCompositeOperation = "source-over";

    mctx.drawImage(layer, 0, 0);
    return main.toDataURL("image/png");
  } catch (err) {
    console.warn("Composite restoration fallback:", err);
    return generatedDataUrl;
  }
}


// ===========================================================================
// LIB — geometry helpers (smart object selection)
// ===========================================================================
function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function boxIoU(a: BoxRect, b: BoxRect) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

function findBestDetectedLabel(box: BoxRect, detected: DetectedObject[]): string | null {
  let bestLabel: string | null = null;
  let bestScore = 0;
  for (const obj of detected) {
    const score = boxIoU(box, obj.box);
    if (score > bestScore && score >= 0.42) {
      bestScore = score;
      bestLabel = obj.label;
    }
  }
  return bestLabel;
}

function findDetectedAtPoint(px: number, py: number, detected: DetectedObject[]): DetectedObject | null {
  const hits = detected.filter(
    (obj) => px >= obj.box.x && px <= obj.box.x + obj.box.w && py >= obj.box.y && py <= obj.box.y + obj.box.h
  );
  if (hits.length === 0) return null;
  hits.sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h);
  return hits[0];
}


// ===========================================================================
// LIB — gambar / clipboard / download (Web + Capacitor Filesystem & Share)
// ===========================================================================
const isFileSizeOk = (file: File, maxMB = MAX_UPLOAD_MB) => file.size <= maxMB * 1024 * 1024;
const formatMB = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

function compressImageFile(file: File, maxDim = 1536, quality = 0.9, onRatio?: (r: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        if (onRatio) onRatio(determineBestAspectRatio(img.width, img.height));
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(e.target?.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(file);
  });
}

function splitDataUrl(dataUrl: string) {
  const parts = String(dataUrl || "").split(",");
  const mimeMatch = parts[0]?.match(/data:([^;]+)/i);
  return { mime: mimeMatch ? mimeMatch[1] : "image/jpeg", b64Data: parts[1] || "" };
}

async function downloadDataUrl(imageUrl: string, filename: string) {
  if (!imageUrl) return;
  let ext = "png";
  if (imageUrl.startsWith("data:image/jpeg")) ext = "jpg";
  else if (imageUrl.startsWith("data:image/webp")) ext = "webp";
  const safeName = `${filename.replace(/[^a-zA-Z0-9_-]/g, "_")}.${ext}`;

  // Jalur APK Capacitor: tulis ke Cache lalu buka Share Sheet (bisa Simpan ke Galeri / Files)
  if (isCapacitorNative()) {
    const fs = getCapPlugin("Filesystem");
    const share = getCapPlugin("Share");
    if (fs?.writeFile && share?.share) {
      try {
        const { b64Data } = splitDataUrl(imageUrl);
        const written = await fs.writeFile({
          path: safeName,
          data: b64Data,
          directory: "CACHE",
        });
        let uri = written?.uri;
        if (!uri && fs.getUri) {
          const got = await fs.getUri({ path: safeName, directory: "CACHE" });
          uri = got?.uri;
        }
        if (uri) {
          await share.share({
            title: filename,
            url: uri,
            dialogTitle: safeName,
          });
          return;
        }
      } catch (err) {
        console.warn("Capacitor native image save/share fallback:", err);
      }
    }
  }

  const a = document.createElement("a");
  a.href = imageUrl;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function downloadPromptsTxt(promptsList: any[], prefix = "Video_Prompts") {
  if (!promptsList || promptsList.length === 0) return;
  let content = "AI Video Generation Prompts\nGenerated by AI Background Generator\n========================================\n\n";
  promptsList.forEach((vp, index) => {
    content += `[ SCENE ${index + 1} : ${vp.scene} ]\n${vp.prompt}\n\n`;
  });
  const safeName = `${prefix.replace(/[^a-zA-Z0-9_-]/g, "_")}_${new Date().toISOString().slice(0, 10)}.txt`;

  if (isCapacitorNative()) {
    const fs = getCapPlugin("Filesystem");
    const share = getCapPlugin("Share");
    if (fs?.writeFile && share?.share) {
      try {
        const written = await fs.writeFile({
          path: safeName,
          data: content,
          directory: "CACHE",
          encoding: "utf8",
        });
        let uri = written?.uri;
        if (!uri && fs.getUri) {
          const got = await fs.getUri({ path: safeName, directory: "CACHE" });
          uri = got?.uri;
        }
        if (uri) {
          await share.share({
            title: prefix,
            url: uri,
            dialogTitle: safeName,
          });
          return;
        }
      } catch (err) {
        console.warn("Capacitor native txt save/share fallback:", err);
      }
    }
  }

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function copyTextToClipboard(text: string, onSuccess?: () => void) {
  if (!text) return;
  const fallbackCopy = (str: string) => {
    const textArea = document.createElement("textarea");
    textArea.value = str;
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.position = "fixed";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      if (document.execCommand("copy")) onSuccess?.();
    } catch { /* ignore */ }
    document.body.removeChild(textArea);
  };
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      onSuccess?.();
    } else {
      fallbackCopy(text);
    }
  } catch {
    fallbackCopy(text);
  }
}


// ===========================================================================
// LIB — storage aman berversion
// ===========================================================================
const HISTORY_KEY = "ai_bg_prompt_history:v1";
const PRESETS_KEY = "ai_bg_saved_presets:v1";
const HISTORY_LIMIT = 30;
const PRESETS_LIMIT = 15;

function safeLoad(key: string, fallback: any) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    console.warn(`storage: failed to parse ${key}`, e);
    return fallback;
  }
}

function safeSave(key: string, value: any) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.warn(`storage: failed to save ${key} (quota?)`, e);
    return false;
  }
}

function safeRemove(key: string) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

function loadHistory() {
  const v = safeLoad(HISTORY_KEY, []);
  if (Array.isArray(v) && v.length === 0) {
    const legacy = safeLoad("ai_bg_prompt_history", null);
    if (Array.isArray(legacy) && legacy.length > 0) {
      safeSave(HISTORY_KEY, legacy.slice(0, HISTORY_LIMIT));
      return legacy.slice(0, HISTORY_LIMIT);
    }
  }
  return Array.isArray(v) ? v : [];
}

function loadPresets() {
  const v = safeLoad(PRESETS_KEY, []);
  if (Array.isArray(v) && v.length === 0) {
    const legacy = safeLoad("ai_bg_saved_presets", null);
    if (Array.isArray(legacy) && legacy.length > 0) {
      safeSave(PRESETS_KEY, legacy.slice(0, PRESETS_LIMIT));
      return legacy.slice(0, PRESETS_LIMIT);
    }
  }
  return Array.isArray(v) ? v : [];
}

function prependHistory(entry: any, prev: any[]) {
  const updated = [entry, ...prev].slice(0, HISTORY_LIMIT);
  safeSave(HISTORY_KEY, updated);
  return updated;
}

function prependPreset(preset: any, prev: any[]) {
  const updated = [preset, ...prev].slice(0, PRESETS_LIMIT);
  safeSave(PRESETS_KEY, updated);
  return updated;
}


// ===========================================================================
// STATE — form reducer
// ===========================================================================
const initialForm = {
  maskColor: "red",
  cameraDirection: "auto",
  bgMode: "inpaint",
  edgeBridging: true,
  outpaintWallPolicy: "enclosed",
  lockOriginalPixels: true,
  featherScale: 100,
  useStorefrontBrand: true,
  customBrandName: "",
  tipeRuangan: "",
  gayaDesain: "",
  pencahayaan: "",
  aspectRatio: "auto",
  ideCustom: "",
  ideCustomEnglish: "",
  ubahStrukturMeja: false,
  forceRealism: false,
  videoCustomIdea: "",
  seamlessLoop: false,
  videoPurpose: "background",
  giftZoomEffect: false,
};

function formReducer(state: any, action: any) {
  switch (action.type) {
    case "SET":
      if (action.field === "ideCustom") {
        return { ...state, ideCustom: action.value, ideCustomEnglish: "" };
      }
      return { ...state, [action.field]: action.value };
    case "SET_ENHANCED_IDEA":
      return { ...state, ideCustomEnglish: action.value };
    case "LOAD":
      return { ...state, ...action.form };
    case "RESET":
      return { ...initialForm };
    default:
      return state;
  }
}


// ===========================================================================
// HOOKS — Flow popup window / Capacitor Browser
// ===========================================================================
function useFlowWindow() {
  const [showFlowDock, setShowFlowDock] = useState(false);
  const [activeFlowPrompt, setActiveFlowPrompt] = useState("");
  const [isFlowWindowOpen, setIsFlowWindowOpen] = useState(false);
  const flowPopupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const launchFlowCompanionWindow = useCallback((promptToCopy = "") => {
    if (promptToCopy) {
      setActiveFlowPrompt(promptToCopy);
      copyTextToClipboard(promptToCopy);
    }

    // Jalur APK Capacitor: buka di Chrome Custom Tab / browser eksternal
    if (isCapacitorNative()) {
      const browser = getCapPlugin("Browser");
      if (browser?.open) {
        browser.open({ url: FLOW_URL }).catch(() => {
          window.open(FLOW_URL, "_blank", "noopener,noreferrer");
        });
        return;
      }
      window.open(FLOW_URL, "_blank", "noopener,noreferrer");
      return;
    }

    const width = Math.min(1080, Math.round(window.screen.availWidth * 0.52));
    const height = Math.min(920, Math.round(window.screen.availHeight * 0.92));
    const left = Math.max(0, window.screen.availWidth - width - 16);
    const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));

    if (flowPopupRef.current && !flowPopupRef.current.closed) {
      flowPopupRef.current.focus();
      setIsFlowWindowOpen(true);
      return;
    }
    const popup = window.open(
      FLOW_URL,
      "GoogleFlowCompanionWindow",
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=yes,status=no,resizable=yes,scrollbars=yes`
    );
    if (popup) {
      flowPopupRef.current = popup;
      setIsFlowWindowOpen(true);
      popup.focus();
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(() => {
        if (flowPopupRef.current && flowPopupRef.current.closed) {
          setIsFlowWindowOpen(false);
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
        }
      }, 1500);
    } else {
      setShowFlowDock(true);
    }
  }, []);

  useEffect(
    () => () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (flowPopupRef.current && !flowPopupRef.current.closed) flowPopupRef.current.close();
    },
    []
  );

  return {
    showFlowDock, setShowFlowDock,
    activeFlowPrompt, setActiveFlowPrompt,
    isFlowWindowOpen, launchFlowCompanionWindow,
  };
}


// ===========================================================================
// HOOKS — reference image, boundary scan & multi-upload ingredients
// ===========================================================================
function useReferenceImage({ form, dispatch, t, setGenerationError, setOriginalAspectRatioExternal }: any) {
  const [refImage, setRefImage] = useState<string | null>(null);
  const [base64Image, setBase64Image] = useState<string | null>(null);
  const [rawOriginalDataUrl, setRawOriginalDataUrl] = useState<string | null>(null);
  const [originalAspectRatio, setOriginalAspectRatio] = useState<string | null>(null);
  const [finalAspectRatio, setFinalAspectRatio] = useState("9:16");
  const [imageAnalysis, setImageAnalysis] = useState<ImageAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [boundaryContext, setBoundaryContext] = useState("");
  const [foregroundInventory, setForegroundInventory] = useState("");
  const [isScanningBoundary, setIsScanningBoundary] = useState(false);
  const [showBoundaryBlueprint, setShowBoundaryBlueprint] = useState(false);
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);

  const refImageUrlRef = useRef<string | null>(null);
  const ingredientsRef = useRef<IngredientItem[]>([]);
  const lastScannedRef = useRef<string | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const analysisTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { refImageUrlRef.current = refImage; }, [refImage]);
  useEffect(() => { ingredientsRef.current = ingredients; }, [ingredients]);

  useEffect(() => {
    return () => {
      if (refImageUrlRef.current) URL.revokeObjectURL(refImageUrlRef.current);
      ingredientsRef.current.forEach((item) => {
        if (item.url) URL.revokeObjectURL(item.url);
      });
      if (scanAbortRef.current) scanAbortRef.current.abort();
      if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
    };
  }, []);

  const runBoundaryVisionScan = useCallback(async (imgB64: string, maskColor: string, activeEdges = ["top", "bottom", "left", "right"], signal?: AbortSignal) => {
    if (!imgB64 || activeEdges.length === 0) return;
    const cfg = snapshotApiConfig();
    if (getEffectiveTextConfig(cfg).isMissingKey) return;
    setIsScanningBoundary(true);
    try {
      const { mime, b64Data } = splitDataUrl(imgB64);
      const edgePrompts: string[] = [];
      if (activeEdges.includes("top")) edgePrompts.push(`- TOP SEAM: Identify truncated wall surfaces or objects along this horizontal line (e.g., top bezel of black monitor, vertical fluted wood panels) and state how each must continue upward.`);
      if (activeEdges.includes("bottom")) edgePrompts.push(`- BOTTOM SEAM: Identify cropped foreground desk/mat/chair base elements and state how they finish cleanly.`);
      if (activeEdges.includes("left")) edgePrompts.push(`- LEFT SEAM: Identify cropped left-side shelves, desk edges, or chair parts and state how they finish cleanly.`);
      if (activeEdges.includes("right")) edgePrompts.push(`- RIGHT SEAM: Identify cropped right-side partitions, walls, or chair parts and state how they finish cleanly.`);
      const result = await generateText(
        {
          contents: [{
            role: "user",
            parts: [
              { text: `Analyze the unmasked photograph inside this ${maskColor}-masked image. \n\nTASK 1: FOREGROUND INVENTORY\nProvide a simple, concise comma-separated list of the main foreground objects visible INSIDE the unmasked area (e.g., "a person, a black monitor, a wooden desk, a coffee cup"). Do not describe the background.\n\nTASK 2: ACTIVE BOUNDARY SEAMS (${activeEdges.map((e) => e.toUpperCase()).join(", ")})\nWrite a concise architectural continuation blueprint instructing an image outpainting model how to seamlessly continue the existing surfaces across the active edges:\n${edgePrompts.join("\n")}\n- LIGHTING & WALL COLOR: Note the exact wall color, wood tone, and indoor lighting temperature.\n\nReturn JSON with "inventory" (comma-separated list) and "blueprint" (continuation instructions).` },
              { inlineData: { mimeType: mime, data: b64Data } },
            ],
          }],
          generationConfig: {
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                inventory: { type: "STRING", description: "Comma-separated list of main foreground objects inside the unmasked area" },
                blueprint: { type: "STRING", description: "Architectural continuation blueprint for the active boundary seams" },
              },
              required: ["inventory", "blueprint"],
            },
          },
        },
        { signal, config: cfg, thinkingLevel: "low" }
      );
      const parts = result.candidates?.[0]?.content?.parts || [];
      const text = ([...parts].reverse().find((pt: any) => pt.text && !pt.thought) || parts.find((pt: any) => pt.text))?.text?.trim();
      if (text) {
        const parsed = parseJsonSafe(text);
        if (parsed.ok && parsed.value && typeof parsed.value === "object") {
          if (parsed.value.inventory) setForegroundInventory(String(parsed.value.inventory).trim());
          if (parsed.value.blueprint) setBoundaryContext(String(parsed.value.blueprint).trim());
        } else {
          const inventoryMatch = text.match(/INVENTORY:\s*(.*)/i);
          const blueprintMatch = text.match(/BLUEPRINT:\s*([\s\S]*)/i);
          if (inventoryMatch) setForegroundInventory(inventoryMatch[1].trim());
          if (blueprintMatch) setBoundaryContext(blueprintMatch[1].trim());
          else setBoundaryContext(text);
        }
      }
    } catch (err: any) {
      if (err?.name !== "AbortError" && err?.name !== "MissingApiKeyError") {
        console.warn("Boundary Vision Scan Error:", err);
      }
    } finally {
      setIsScanningBoundary(false);
    }
  }, []);

  const processAndAnalyzeReferenceImage = useCallback((sourceDataUrl: string, color: string, autoSwitchMode = false, { scan = false } = {}) => {
    if (!sourceDataUrl) return;
    setIsAnalyzing(true);
    const img = new Image();
    img.onload = () => {
      setTimeout(() => {
        try {
          const detectedRatio = determineBestAspectRatio(img.width, img.height);
          setOriginalAspectRatio(detectedRatio);
          setOriginalAspectRatioExternal?.(detectedRatio);
          const maxDim = 1536;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(img, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const analysis = analyzeMaskPixels(imgData.data, w, h, color);
          setBase64Image(canvas.toDataURL("image/jpeg", 0.92));
          setImageAnalysis(analysis);
          if (autoSwitchMode) {
            if (analysis.isFullVirtualBg) {
              dispatch({ type: "LOAD", form: { bgMode: "inpaint" } });
            } else if (analysis.isOutpaintCandidate) {
              dispatch({ type: "LOAD", form: { bgMode: "outpaint", edgeBridging: true, outpaintWallPolicy: "enclosed", lockOriginalPixels: true } });
            }
          }
          if (scan && analysis.isOutpaintCandidate) {
            const scanKey = `${sourceDataUrl.slice(0, 64)}_${color}_${analysis.activeMaskEdges.join("-")}`;
            if (lastScannedRef.current !== scanKey) {
              lastScannedRef.current = scanKey;
              const scanScale = Math.min(1, 768 / Math.max(w, h));
              const scanCanvas = document.createElement("canvas");
              scanCanvas.width = Math.max(1, Math.round(w * scanScale));
              scanCanvas.height = Math.max(1, Math.round(h * scanScale));
              scanCanvas.getContext("2d")!.drawImage(canvas, 0, 0, scanCanvas.width, scanCanvas.height);
              const previewJpeg = scanCanvas.toDataURL("image/jpeg", 0.85);
              if (scanAbortRef.current) scanAbortRef.current.abort();
              scanAbortRef.current = new AbortController();
              runBoundaryVisionScan(previewJpeg, color, analysis.activeMaskEdges, scanAbortRef.current.signal);
            }
          }
        } catch (err) {
          console.error("Reference analysis error:", err);
          setImageAnalysis(null);
        } finally {
          setIsAnalyzing(false);
        }
      }, 15);
    };
    img.onerror = () => { setIsAnalyzing(false); setImageAnalysis(null); };
    img.src = sourceDataUrl;
  }, [runBoundaryVisionScan, dispatch, setOriginalAspectRatioExternal]);

  useEffect(() => {
    if (!rawOriginalDataUrl) return;
    if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
    analysisTimerRef.current = setTimeout(() => {
      processAndAnalyzeReferenceImage(rawOriginalDataUrl, form.maskColor, false, { scan: false });
    }, 300);
    return () => {
      if (analysisTimerRef.current) clearTimeout(analysisTimerRef.current);
    };
  }, [form.maskColor, rawOriginalDataUrl, processAndAnalyzeReferenceImage]);

  useEffect(() => {
    if (form.aspectRatio === "auto" && originalAspectRatio) setFinalAspectRatio(originalAspectRatio);
    else if (form.aspectRatio !== "auto") setFinalAspectRatio(form.aspectRatio);
  }, [form.aspectRatio, originalAspectRatio]);

  const analyzeIngredientOrientation = useCallback((id: string, imageUrl: string, targetAspectRatio: string) => {
    const img = new Image();
    img.onload = () => {
      const orientation = getOrientation(img.width, img.height);
      const targetOrientation = aspectRatioToOrientation(targetAspectRatio);
      const analysis: OrientationAnalysis = {
        width: img.width,
        height: img.height,
        orientation,
        targetOrientation: targetOrientation === "auto" ? orientation : targetOrientation,
        mismatch: orientation !== "square" && targetOrientation !== "square" && targetOrientation !== "auto" && orientation !== targetOrientation,
      };
      setIngredients((prev) => prev.map((item) => (item.id === id ? { ...item, analysis, isAnalyzing: false } : item)));
    };
    img.onerror = () => {
      setIngredients((prev) => prev.map((item) => (item.id === id ? { ...item, analysis: null, isAnalyzing: false } : item)));
    };
    img.src = imageUrl;
  }, []);

  useEffect(() => {
    setIngredients((prev) => {
      if (prev.length === 0) return prev;
      const targetOrientation = aspectRatioToOrientation(finalAspectRatio);
      return prev.map((item) => {
        if (!item.analysis) return item;
        const resolvedTarget = targetOrientation === "auto" ? item.analysis.orientation : targetOrientation;
        const mismatch = item.analysis.orientation !== "square" && resolvedTarget !== "square" && item.analysis.orientation !== resolvedTarget;
        if (item.analysis.targetOrientation === resolvedTarget && item.analysis.mismatch === mismatch) return item;
        return { ...item, analysis: { ...item.analysis, targetOrientation: resolvedTarget, mismatch } };
      });
    });
  }, [finalAspectRatio]);

  const processIngredientFiles = useCallback(async (fileList: File[]) => {
    const files = fileList.filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    const remaining = MAX_INGREDIENTS - ingredientsRef.current.length;
    if (remaining <= 0) {
      setGenerationError(t.maxIngredientsReached);
      return;
    }
    const selected = files.slice(0, remaining);
    if (files.length > remaining) {
      setGenerationError(`${t.maxIngredientsReached} (${selected.length}/${files.length})`);
    } else {
      setGenerationError("");
    }
    for (const file of selected) {
      if (!isFileSizeOk(file)) {
        setGenerationError(`${t.fileTooLarge} (${formatMB(file.size)}MB). Max 15MB.`);
        continue;
      }
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const url = URL.createObjectURL(file);
      let base64 = "";
      try {
        base64 = await compressImageFile(file, 1536, 0.92);
      } catch {
        base64 = await fileToDataUrl(file);
      }
      let added = false;
      setIngredients((prev) => {
        if (prev.length >= MAX_INGREDIENTS) {
          URL.revokeObjectURL(url);
          return prev;
        }
        added = true;
        return [
          ...prev,
          {
            id,
            url,
            base64,
            tag: getNextIngredientTag(prev),
            role: prev.length === 0 ? "style" : "prop",
            excludeText: "",
            stylePriority: "reference",
            analysis: null,
            isAnalyzing: true,
          },
        ];
      });
      if (added) analyzeIngredientOrientation(id, url, finalAspectRatio);
    }
  }, [analyzeIngredientOrientation, finalAspectRatio, t.fileTooLarge, t.maxIngredientsReached, setGenerationError]);

  const handleIngredientUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = Array.from(input.files || []);
    await processIngredientFiles(files);
    input.value = "";
  }, [processIngredientFiles]);

  const updateIngredient = useCallback((id: string, patch: Partial<IngredientItem>) => {
    setIngredients((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const ensureUniqueIngredientTag = useCallback((id: string) => {
    setIngredients((prev) => {
      const target = prev.find((i) => i.id === id);
      if (!target) return prev;
      const others = prev.filter((i) => i.id !== id);
      const used = new Set(others.map((i) => i.tag.toLowerCase()));
      let cleaned = sanitizeTagValue(target.tag);
      if (!cleaned) cleaned = getNextIngredientTag(others);
      if (used.has(cleaned.toLowerCase())) {
        let suffix = 2;
        while (used.has(`${cleaned}${suffix}`.toLowerCase())) suffix++;
        cleaned = `${cleaned}${suffix}`;
      }
      if (cleaned === target.tag) return prev;
      return prev.map((item) => (item.id === id ? { ...item, tag: cleaned } : item));
    });
  }, []);

  const removeIngredient = useCallback((id: string) => {
    setIngredients((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found?.url) URL.revokeObjectURL(found.url);
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const clearIngredients = useCallback(() => {
    setIngredients((prev) => {
      prev.forEach((i) => { if (i.url) URL.revokeObjectURL(i.url); });
      return [];
    });
  }, []);

  const processReferenceFile = useCallback((file: File) => {
    if (!file || !file.type.startsWith("image/")) return;
    if (!isFileSizeOk(file)) {
      setGenerationError(`${t.fileTooLarge} (${formatMB(file.size)}MB). Max 15MB.`);
      return;
    }
    setGenerationError("");
    setBoundaryContext("");
    setForegroundInventory("");
    lastScannedRef.current = null;
    if (refImageUrlRef.current) URL.revokeObjectURL(refImageUrlRef.current);
    const url = URL.createObjectURL(file);
    setRefImage(url);
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || "");
      setRawOriginalDataUrl(dataUrl);
      processAndAnalyzeReferenceImage(dataUrl, form.maskColor, true, { scan: true });
    };
    reader.readAsDataURL(file);
  }, [form.maskColor, processAndAnalyzeReferenceImage, t.fileTooLarge, setGenerationError]);

  const clearRefImage = useCallback(() => {
    if (refImageUrlRef.current) URL.revokeObjectURL(refImageUrlRef.current);
    setRefImage(null); setBase64Image(null); setRawOriginalDataUrl(null);
    setImageAnalysis(null); setBoundaryContext(""); setForegroundInventory("");
    lastScannedRef.current = null; setIsAnalyzing(false); setGenerationError("");
    if (scanAbortRef.current) scanAbortRef.current.abort();
  }, [setGenerationError]);

  return {
    refImage, base64Image, rawOriginalDataUrl, originalAspectRatio, setOriginalAspectRatio, finalAspectRatio,
    imageAnalysis, isAnalyzing, boundaryContext, setBoundaryContext,
    foregroundInventory, isScanningBoundary, showBoundaryBlueprint, setShowBoundaryBlueprint,
    ingredients, processIngredientFiles, handleIngredientUpload, updateIngredient,
    ensureUniqueIngredientTag, removeIngredient, clearIngredients,
    processReferenceFile, clearRefImage,
  };
}


// ===========================================================================
// HOOKS — video prompts
// ===========================================================================
function useVideoPrompts({ initialPurpose = "background", initialIdea = "", initialLoop = false, initialZoom = false, onMissingApiKey }: any = {}) {
  const [prompts, setPrompts] = useState<{ scene: string; prompt: string }[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [purpose, setPurpose] = useState(initialPurpose);
  const [idea, setIdea] = useState(initialIdea);
  const [seamlessLoop, setSeamlessLoop] = useState(initialLoop);
  const [giftZoomEffect, setGiftZoomEffect] = useState(initialZoom);
  const abortRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  const requestVideoPromptsFromAI = useCallback(async ({ imageUrl, rawIdeas, purpose: p, zoomEffect, isLoop, signal, config }: any) => {
    const analysisImage = await downscaleDataUrlForAnalysis(imageUrl, 768, 0.85);
    const { mime, b64Data } = splitDataUrl(analysisImage);
    const userScenes = String(rawIdeas || "").split("\n").map((s) => s.trim()).filter(Boolean);
    let sceneInstructions = "Generate 1 video prompt with natural ambient motion suitable for this environment.";
    if (userScenes.length > 0) {
      sceneInstructions = `Generate a separate video prompt for EACH of these ${userScenes.length} requested actions/scenes (ensure to adapt the action naturally without breaking the main rules):\n${userScenes.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
    }
    const isGift = p === "gift_trigger";
    const isZoom = isGift && zoomEffect;
    const cameraRule = isZoom
      ? `1. MANDATORY PREFIX: Every single prompt you generate MUST begin exactly with this phrase: "Dynamic camera, very rapid 2x speed zoom-in on the main subject, single continuous shot, no camera cuts, " followed by the rest of the scene description.\n2. CAMERA MOVEMENT: The camera MUST perform a dramatic, highly accelerated, and very fast zoom-in (at least 2x normal speed, DO NOT use a static camera) to emphasize the gift trigger or character action.`
      : `1. MANDATORY PREFIX: Every single prompt you generate MUST begin exactly with this phrase: "Locked static camera, single continuous shot, no camera cuts, " followed by the rest of the scene description.\n2. CAMERA STABILITY: No panning, zooming, or tilting.`;
    const loopRule = isLoop
      ? "3. **LOOP:** The video must be a 'seamless loop'. All motion must be continuous and rhythmic so the end perfectly connects to the beginning."
      : "3. **MOVEMENT:** Ensure fluid, natural motion. The video does NOT need to be a seamless loop, allow elements to move freely across the frame without forcing a rhythmic repetition.";

    const sceneCount = Math.max(1, userScenes.length);
    const effModel = getEffectiveTextConfig(config).model;
    const result = await generateText({
      contents: [{
        role: "user",
        parts: [
          { text: `System Rules:\nYou are an expert AI Video Prompt Engineer. Your task is to analyze the provided image and create a detailed text-to-video prompt that turns this static scene into a high-quality video.\nCRITICAL VIDEO RULES:\n${cameraRule}\n${loopRule}\n4. CONDITIONAL ANTI-STATUE & NO-HALLUCINATION RULE: First, carefully inspect if any living character (human, animal, ghost, or figure) is ACTUALLY visible in the image OR explicitly requested in the user's scene instructions. IF NO PERSON/CHARACTER IS VISIBLE AT THE DESK OR IN THE ROOM, DO NOT INVENT OR HALLUCINATE ONE (many images are empty streamer background setups with an empty desk/monitor—never add "a man at the desk" or any person unless they are clearly visible in the photo or requested by the user!). However, IF a character IS visibly present or requested by the user, NEVER describe them as "static", "frozen", or "still"—give them natural movements appropriate to the scene.\n5. AVOID NEGATIVE MOTION KEYWORDS: DO NOT use words like "static poses", "motionless", or "remain completely static" in your output prompt. Everything should feel alive through environmental or character motion.\n6. DIALOGUE PRESERVATION: If the user's request includes specific spoken dialogue (e.g., in quotes), you MUST include that exact dialogue explicitly in your final prompt text.\n\nNow, analyze this image and create video generation prompt(s) based on these requests:\n\n${sceneInstructions}` },
          { inlineData: { mimeType: mime, data: b64Data } },
        ],
      }],
      generationConfig: {
        ...(effModel.startsWith("gemini-3") ? { temperature: 0.7 } : {}),
        maxOutputTokens: Math.min(8192, 1024 + sceneCount * 512),
        responseMimeType: "application/json",
        responseSchema: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              scene: { type: "STRING", description: "A very short 3-6 word title for the scene." },
              prompt: { type: "STRING", description: "The final, concise text-to-video prompt in English (max 60 words) starting strictly with the mandatory prefix." },
            },
            required: ["scene", "prompt"],
          },
        },
      },
    }, { signal, config, thinkingLevel: "low" });
    const parts = result.candidates?.[0]?.content?.parts || [];
    const textPart = [...parts].reverse().find((p: any) => p.text && !p.thought) || parts.find((p: any) => p.text);
    const generatedJson = textPart?.text?.trim();
    if (!generatedJson) throw new Error("API returned an empty prompt.");
    const parsed = parseJsonSafe(generatedJson);
    if (!parsed.ok) throw new Error(parsed.error || "Invalid JSON.");
    if (!Array.isArray(parsed.value)) throw new Error("Invalid video prompt array structure.");
    return parsed.value.map((item: any) => ({
      scene: String(item?.scene || "Scene").slice(0, 80).trim(),
      prompt: String(item?.prompt || "").trim(),
    }));
  }, []);

  const generate = useCallback(async (imageUrl: string, overrides: any = {}) => {
    if (!imageUrl) return null;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setPrompts([]);
    setError("");
    try {
      const parsedPrompts = await requestVideoPromptsFromAI({
        imageUrl,
        rawIdeas: overrides.rawIdeas ?? idea,
        purpose: overrides.purpose ?? purpose,
        zoomEffect: overrides.zoomEffect ?? giftZoomEffect,
        isLoop: overrides.isLoop ?? seamlessLoop,
        signal: controller.signal,
        config: snapshotApiConfig(),
      });
      setPrompts(parsedPrompts);
      return parsedPrompts;
    } catch (err: any) {
      if (err?.name === "AbortError") { setError("Process cancelled."); return null; }
      if (err?.name === "MissingApiKeyError") {
        setError(err.message);
        onMissingApiKey?.();
        return null;
      }
      console.error("Video Prompt Generation Error:", err);
      setError(`Failed to generate video prompt: ${err?.message || err}`);
      return null;
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  }, [idea, purpose, giftZoomEffect, seamlessLoop, requestVideoPromptsFromAI, onMissingApiKey]);

  return {
    prompts, setPrompts, isGenerating, error, setError, copiedIndex, setCopiedIndex,
    purpose, setPurpose, idea, setIdea, seamlessLoop, setSeamlessLoop,
    giftZoomEffect, setGiftZoomEffect, generate, cancel,
  };
}


// ===========================================================================
// HOOKS — image generation (paralel) & edit
// ===========================================================================
async function runWithConcurrency(
  items: any[],
  limit: number,
  worker: (item: any, idx: number) => Promise<any>,
  onResult?: (idx: number, result: any) => void
) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++;
      try { results[idx] = { ok: true, value: await worker(items[idx], idx) }; }
      catch (e) { results[idx] = { ok: false, error: e }; }
      onResult?.(idx, results[idx]);
    }
  });
  await Promise.allSettled(runners);
  return results;
}

function useImageGeneration({ form, prompt, base64Image, rawOriginalDataUrl, imageAnalysis, ingredients, finalAspectRatio, onHistory, onMissingApiKey }: any) {
  const [rawGeneratedImages, setRawGeneratedImages] = useState<(string | null)[]>([]);
  const [generatedImages, setGeneratedImages] = useState<(string | null)[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationError, setGenerationError] = useState("");
  const [regeneratingIndex, setRegeneratingIndex] = useState<number | null>(null);
  const [editedIndices, setEditedIndices] = useState<Set<number>>(new Set<number>());
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isEnhanced, setIsEnhanced] = useState(false);
  const [enhanceFailed, setEnhanceFailed] = useState<string | null>(null);
  const [isApplyingEdit, setIsApplyingEdit] = useState(false);

  const generateAbortRef = useRef<AbortController | null>(null);
  const regenerateAbortRef = useRef<AbortController | null>(null);
  const editAbortRef = useRef<AbortController | null>(null);
  const enhanceAbortRef = useRef<AbortController | null>(null);

  const payloadFor = useCallback((
    promptText: string,
    baseImg: string,
    isEditMode = false,
    editGuideImg: string | null = null,
    editImageRefs: ResolvedImageRef[] = []
  ) =>
    buildImagePayload({
      promptText,
      baseImg,
      isEditMode,
      editGuideImg,
      ingredients: isEditMode ? [] : (ingredients || []),
      editImageRefs: isEditMode ? editImageRefs : [],
      finalAspectRatio,
      maskColor: form.maskColor,
    }), [ingredients, form.maskColor, finalAspectRatio]);

  const cancelGenerate = useCallback(() => generateAbortRef.current?.abort(), []);
  const cancelRegenerate = useCallback(() => regenerateAbortRef.current?.abort(), []);
  const cancelEdit = useCallback(() => editAbortRef.current?.abort(), []);
  const cancelEnhance = useCallback(() => enhanceAbortRef.current?.abort(), []);

  const generateImages = useCallback(async (imageCount: number) => {
    if (!base64Image) return;
    const configSnapshot = snapshotApiConfig();
    if (getEffectiveImageConfig(configSnapshot).isMissingKey) {
      setGenerationError(createMissingApiKeyError().message);
      onMissingApiKey?.();
      return;
    }
    const abortController = new AbortController();
    generateAbortRef.current = abortController;
    const compositeSnapshot = { rawOriginalDataUrl, form: { ...form }, imageAnalysis };
    setIsGenerating(true);
    setEditedIndices(new Set());
    setRawGeneratedImages(new Array(imageCount).fill(null));
    setGeneratedImages(new Array(imageCount).fill(null));
    setGenerationProgress(0);
    setGenerationError("");
    const promptSnapshot = prompt;
    const payload = payloadFor(promptSnapshot, base64Image, false);
    const payloadBody = JSON.stringify(payload);
    const newCompositedImages: (string | null)[] = new Array(imageCount).fill(null);
    const failedSlots: { index: number; message: string }[] = [];
    let completed = 0;
    let done = 0;
    try {
      await runWithConcurrency(
        Array.from({ length: imageCount }, (_, i) => i),
        getGenerationConcurrency(),
        async () => {
          if (abortController.signal.aborted) throw Object.assign(new Error("Aborted"), { name: "AbortError" });
          const rawUrl = await generateImage(payload, { signal: abortController.signal, config: configSnapshot, body: payloadBody });
          const finalImgUrl = await compositeOriginalCoreOntoGenerated(rawUrl, compositeSnapshot);
          return { rawUrl, finalImgUrl };
        },
        (idx, r) => {
          completed++;
          setGenerationProgress(completed);
          if (r?.ok) {
            done++;
            newCompositedImages[idx] = r.value.finalImgUrl;
            setRawGeneratedImages((prev) => { const next = [...prev]; next[idx] = r.value.rawUrl; return next; });
            setGeneratedImages((prev) => { const next = [...prev]; next[idx] = r.value.finalImgUrl; return next; });
          } else if (r && r.error?.name !== "AbortError") {
            failedSlots.push({ index: idx, message: r.error?.message || "Failed without details." });
          }
        }
      );
      if (abortController.signal.aborted) {
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      }
      if (done > 0) {
        onHistory?.((prev: any[]) => prependHistory({
          id: Date.now(), timestamp: new Date().toLocaleString(),
          prompt: promptSnapshot, mode: imageAnalysis?.isFullVirtualBg ? "virtual-bg" : form.bgMode, savedForm: { ...form },
        }, prev));
      }
      if (done === 0 && failedSlots.length > 0) {
        throw new Error(`All attempts failed — ${failedSlots.map((f) => `Image ${f.index + 1}: ${f.message}`).join(" | ")}`);
      }
      if (failedSlots.length > 0) {
        setGenerationError(`${done} of ${imageCount} images generated successfully. Failed: ${failedSlots.map((f) => `Image ${f.index + 1} (${f.message})`).join(", ")}`);
      }
    } catch (error: any) {
      if (error?.name === "AbortError") {
        const kept = newCompositedImages.filter(Boolean).length;
        setGenerationError(`Process cancelled.${kept > 0 ? ` ${kept} images were generated before cancellation.` : ""}`);
      } else if (error?.name === "MissingApiKeyError") {
        setGenerationError(error.message);
        onMissingApiKey?.();
      } else {
        console.error("Generation Error:", error);
        setGenerationError(error?.message || "Failed to generate image.");
      }
    } finally {
      setIsGenerating(false);
      generateAbortRef.current = null;
    }
  }, [base64Image, prompt, payloadFor, form, rawOriginalDataUrl, imageAnalysis, onHistory, onMissingApiKey]);

  const regenerateSingleImage = useCallback(async (index: number) => {
    if (!base64Image) return;
    const configSnapshot = snapshotApiConfig();
    if (getEffectiveImageConfig(configSnapshot).isMissingKey) {
      setGenerationError(createMissingApiKeyError().message);
      onMissingApiKey?.();
      return;
    }
    const controller = new AbortController();
    regenerateAbortRef.current = controller;
    const compositeSnapshot = { rawOriginalDataUrl, form: { ...form }, imageAnalysis };
    setRegeneratingIndex(index);
    setGenerationError("");
    try {
      const payload = payloadFor(prompt, base64Image, false);
      const rawUrl = await generateImage(payload, { signal: controller.signal, config: configSnapshot });
      const finalImgUrl = await compositeOriginalCoreOntoGenerated(rawUrl, compositeSnapshot);
      setEditedIndices((prev) => { const next = new Set(prev); next.delete(index); return next; });
      setRawGeneratedImages((prev) => { const next = [...prev]; next[index] = rawUrl; return next; });
      setGeneratedImages((prev) => { const next = [...prev]; next[index] = finalImgUrl; return next; });
    } catch (error: any) {
      if (error?.name === "AbortError") {
        setGenerationError(`Regeneration of image ${index + 1} cancelled.`);
      } else if (error?.name === "MissingApiKeyError") {
        setGenerationError(error.message);
        onMissingApiKey?.();
      } else {
        console.error("Regeneration Error:", error);
        setGenerationError(`Failed to regenerate image ${index + 1}: ${error?.message || error}`);
      }
    } finally {
      setRegeneratingIndex(null);
      regenerateAbortRef.current = null;
    }
  }, [base64Image, prompt, payloadFor, form, rawOriginalDataUrl, imageAnalysis, onMissingApiKey]);

  const applyEdit = useCallback(async ({
    instruction,
    annotations = [],
    target,
    generatedImages: imgs,
    vbImage,
    onVbImage,
  }: {
    instruction: string;
    annotations?: EditAnnotation[];
    target: { type: "bg"; index: number } | { type: "vb" };
    generatedImages: (string | null)[];
    vbImage: string | null;
    onVbImage?: (url: string) => void;
  }) => {
    const targetImage = target.type === "bg" ? imgs[target.index] : vbImage;
    if (!targetImage) return false;
    const hasWork = !!instruction.trim() || annotations.length > 0;
    if (!hasWork) return false;
    const configSnapshot = snapshotApiConfig();
    if (getEffectiveImageConfig(configSnapshot).isMissingKey) {
      onMissingApiKey?.();
      return false;
    }

    const controller = new AbortController();
    editAbortRef.current = controller;
    setIsApplyingEdit(true);
    setGenerationError("");
    try {
      const editGuideImg = annotations.length > 0 ? await renderEditGuideOverlay(targetImage, annotations) : null;
      const { imageRefs, mainTagToNum } = resolveEditReferences(instruction, annotations, ingredients || [], !!editGuideImg);
      const editPrompt = buildEditPrompt({
        instruction,
        annotations,
        hasGuide: !!editGuideImg,
        imageRefs,
        mainTagToNum,
      });
      const payload = payloadFor(editPrompt, targetImage, true, editGuideImg, imageRefs);
      const rawImgUrl = await generateImage(payload, { signal: controller.signal, config: configSnapshot });
      if (target.type === "bg") {
        setEditedIndices((prev) => new Set(prev).add(target.index));
        setRawGeneratedImages((prev) => { const next = [...prev]; next[target.index] = rawImgUrl; return next; });
        setGeneratedImages((prev) => { const next = [...prev]; next[target.index] = rawImgUrl; return next; });
      } else {
        onVbImage?.(rawImgUrl);
      }
      return true;
    } catch (error: any) {
      if (error?.name === "AbortError") return false;
      if (error?.name === "MissingApiKeyError") {
        onMissingApiKey?.();
        return false;
      }
      console.error("Edit Error:", error);
      const msg = `Failed to edit image: ${error?.message || error}`;
      if (target.type === "bg") setGenerationError(msg);
      else throw new Error(msg);
      return false;
    } finally {
      setIsApplyingEdit(false);
      editAbortRef.current = null;
    }
  }, [payloadFor, ingredients, onMissingApiKey]);

  const enhanceCustomIdea = useCallback(async (sourceText: string, onEnhanced: (t: string) => void) => {
    if (!sourceText.trim()) return;
    const configSnapshot = snapshotApiConfig();
    if (getEffectiveTextConfig(configSnapshot).isMissingKey) {
      onMissingApiKey?.();
      return;
    }
    const controller = new AbortController();
    enhanceAbortRef.current = controller;
    setIsEnhancing(true);
    setEnhanceFailed(null);
    const activeTags = (ingredients || []).map((i: IngredientItem) => `@${sanitizeTagValue(i.tag)}`).filter((t: string) => t.length > 1);
    const tagInstruction = activeTags.length > 0
      ? `\n5. PRESERVE @TAGS VERBATIM: The user may reference uploaded images using these tags: ${activeTags.join(", ")}. Keep every @tag mentioned in the input EXACTLY as written (do NOT translate, drop, or wrap in quotes).`
      : "";
    try {
      const result = await generateText({
        contents: [{
          role: "user",
          parts: [{ text: `You are an AI Prompt Engineer specializing in architectural inpainting and outpainting. Translate and enhance the following user idea into a precise English visual description for photographic realism.\nCRITICAL RULES:\n1. THEME / SCENE VS. SIGNAGE: If the user is describing a room theme, setting, era, vibe, or physical object (e.g., "DALAM ISTANA PRESIDEN. VIBES INDONESIA TAHUN 90-AN"), describe the ARCHITECTURE, MATERIALS, DECOR, and ATMOSPHERE visually in English—DO NOT put quotation marks in your output and DO NOT suggest any text, plaques, or signs on the wall!\n2. TEXT VS. VISUAL CONTAINER SEPARATION (ONLY IF SIGN/TEXT IS REQUESTED): Only if the user explicitly asks for a sign, neon text, logo, or writing (e.g., "tulisan X dengan bingkai neon"), strictly separate the exact literal text to be displayed from the visual description of the frame/sign (e.g., a glowing neon sign displaying ONLY the exact text "X" inside a rectangular neon border, without rendering descriptive words like "bingkai neon").\n3. NO HALLUCINATED FURNITURE: Do NOT add desks, chairs, monitors, or characters unless explicitly requested in the user input.\n4. Keep the result concise (1-2 sentences, max 45 words). Return ONLY the English description, no intro.${tagInstruction}\n\nUser Input: ${sourceText}` }],
        }],
      }, { signal: controller.signal, config: configSnapshot, thinkingLevel: "minimal" });
      const eParts = result.candidates?.[0]?.content?.parts || [];
      const enhancedText = ([...eParts].reverse().find((pt: any) => pt.text && !pt.thought) || eParts.find((pt: any) => pt.text))?.text?.trim() || "";
      if (enhancedText) { onEnhanced?.(enhancedText); setIsEnhanced(true); }
    } catch (error: any) {
      if (error?.name === "MissingApiKeyError") {
        onMissingApiKey?.();
      } else if (error?.name !== "AbortError") {
        console.warn("Enhance Error Details:", error);
        setEnhanceFailed(extractErrorMessage(error));
      }
    } finally {
      setIsEnhancing(false);
      enhanceAbortRef.current = null;
    }
  }, [ingredients, onMissingApiKey]);

  const clearResults = useCallback(() => {
    setRawGeneratedImages([]); setGeneratedImages([]); setEditedIndices(new Set());
    setGenerationError("");
  }, []);

  return {
    rawGeneratedImages, setRawGeneratedImages, generatedImages, setGeneratedImages,
    isGenerating, generationProgress, generationError, setGenerationError,
    regeneratingIndex, editedIndices, setEditedIndices,
    isEnhancing, isEnhanced, setIsEnhanced, enhanceFailed, setEnhanceFailed,
    isApplyingEdit, generateImages, regenerateSingleImage, applyEdit,
    enhanceCustomIdea, clearResults, cancelGenerate, cancelRegenerate, cancelEdit, cancelEnhance,
  };
}


// ===========================================================================
// HOOKS — presets & history
// ===========================================================================
function usePresetsHistory() {
  const [promptHistory, setPromptHistory] = useState<any[]>(() => loadHistory());
  const [savedPresets, setSavedPresets] = useState<any[]>(() => loadPresets());
  const [presetNameInput, setPresetNameInput] = useState("");
  const [showPresetInput, setShowPresetInput] = useState(false);

  const savePreset = useCallback((form: any) => {
    if (!presetNameInput.trim()) return;
    const newPreset = { id: Date.now(), name: presetNameInput.trim(), form: { ...form } };
    setSavedPresets((prev) => prependPreset(newPreset, prev));
    setPresetNameInput("");
    setShowPresetInput(false);
  }, [presetNameInput]);

  const deletePreset = useCallback((id: number) => {
    setSavedPresets((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      safeSave(PRESETS_KEY, updated);
      return updated;
    });
  }, []);

  const deleteHistoryItem = useCallback((id: number) => {
    setPromptHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      safeSave(HISTORY_KEY, updated);
      return updated;
    });
  }, []);

  const clearAllHistory = useCallback(() => {
    setPromptHistory([]);
    safeRemove(HISTORY_KEY);
  }, []);

  return {
    promptHistory, setPromptHistory, savedPresets, presetNameInput, setPresetNameInput,
    showPresetInput, setShowPresetInput, savePreset, deletePreset, deleteHistoryItem, clearAllHistory,
  };
}


// ===========================================================================
// COMPONENTS — SelectField (mendukung optgroup & disabled)
// ===========================================================================
function SelectFieldInner({ label, value, onChange, options = [], disabled = false }: any) {
  const hasGroups = options.some((opt: any) => !!opt.group);
  const grouped = useMemo(() => {
    if (!hasGroups) return null;
    const ungrouped: any[] = [];
    const groups: { name: string; items: any[] }[] = [];
    const groupMap = new Map<string, any[]>();
    options.forEach((opt: any) => {
      if (!opt.group) {
        ungrouped.push(opt);
      } else {
        if (!groupMap.has(opt.group)) {
          const items: any[] = [];
          groupMap.set(opt.group, items);
          groups.push({ name: opt.group, items });
        }
        groupMap.get(opt.group)!.push(opt);
      }
    });
    return { ungrouped, groups };
  }, [options, hasGroups]);

  return (
    <div className="space-y-2">
      <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1.5">
        {label}
      </label>
      <select
        disabled={disabled}
        className="w-full bg-[#0a0c10] border border-slate-700/60 text-sm rounded-xl p-3.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-all cursor-pointer shadow-inner disabled:opacity-50 disabled:cursor-not-allowed"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {grouped ? (
          <>
            {grouped.ungrouped.map((opt: any, i: number) => (
              <option key={`u_${i}`} value={opt.value}>{opt.label}</option>
            ))}
            {grouped.groups.map((grp) => (
              <optgroup key={grp.name} label={grp.name} className="bg-[#12151e] text-indigo-300 font-bold">
                {grp.items.map((opt: any, i: number) => (
                  <option key={`${grp.name}_${i}`} value={opt.value} className="bg-[#0a0c10] text-slate-200 font-normal">
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </>
        ) : (
          options.map((opt: any, i: number) => (
            <option key={i} value={opt.value}>{opt.label}</option>
          ))
        )}
      </select>
    </div>
  );
}
const SelectField = memo(SelectFieldInner);


// ===========================================================================
// COMPONENTS — TagTextarea (autocomplete @tag untuk Ingredients)
// ===========================================================================
function TagTextarea({
  value,
  onChange,
  placeholder,
  ingredients = [],
  className = "",
  disabled = false,
  onSubmitShortcut,
  dropdownPosition = "below",
  autoFocus = false,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ingredients: { id: string; tag: string; url?: string; base64?: string; role?: string }[];
  className?: string;
  disabled?: boolean;
  onSubmitShortcut?: () => void;
  dropdownPosition?: "above" | "below";
  autoFocus?: boolean;
}) {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const [matchState, setMatchState] = useState<{ start: number; end: number; query: string } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const suggestions = useMemo(() => {
    if (!matchState) return [];
    const q = matchState.query.toLowerCase();
    return ingredients.filter((ing) => sanitizeTagValue(ing.tag).toLowerCase().includes(q));
  }, [matchState, ingredients]);

  const checkMatch = useCallback((text: string, caret: number) => {
    const before = text.slice(0, caret);
    const m = before.match(/(^|\s)@([a-zA-Z0-9_-]*)$/);
    if (m && ingredients.length > 0) {
      const start = before.length - m[2].length - 1;
      setMatchState({ start, end: caret, query: m[2] });
      setActiveIndex(0);
    } else {
      setMatchState(null);
    }
  }, [ingredients.length]);

  const insertSuggestion = useCallback((tag: string) => {
    if (!matchState) return;
    const clean = sanitizeTagValue(tag);
    const before = value.slice(0, matchState.start);
    const after = value.slice(matchState.end);
    const next = `${before}@${clean} ${after}`;
    onChange(next);
    setMatchState(null);
    requestAnimationFrame(() => {
      if (taRef.current) {
        const pos = before.length + clean.length + 2;
        taRef.current.focus();
        taRef.current.setSelectionRange(pos, pos);
      }
    });
  }, [matchState, value, onChange]);

  return (
    <div className="relative w-full">
      <textarea
        ref={taRef}
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        className={className}
        onChange={(e) => {
          onChange(e.target.value);
          checkMatch(e.target.value, e.target.selectionStart ?? e.target.value.length);
        }}
        onClick={(e) => checkMatch(e.currentTarget.value, e.currentTarget.selectionStart ?? 0)}
        onKeyUp={(e) => {
          if (["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key)) return;
          checkMatch(e.currentTarget.value, e.currentTarget.selectionStart ?? 0);
        }}
        onBlur={() => setTimeout(() => setMatchState(null), 150)}
        onKeyDown={(e) => {
          if (matchState && suggestions.length > 0) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((i) => (i + 1) % suggestions.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              insertSuggestion(suggestions[activeIndex].tag);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setMatchState(null);
              return;
            }
          }
          if (onSubmitShortcut && e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSubmitShortcut();
          }
        }}
      />
      {matchState && suggestions.length > 0 && (
        <div
          className={`absolute left-0 right-0 z-50 bg-[#161a24] border border-indigo-500/40 rounded-xl shadow-2xl overflow-hidden py-1 ${
            dropdownPosition === "above" ? "bottom-full mb-1.5" : "top-full mt-1.5"
          }`}
        >
          {suggestions.map((ing, idx) => (
            <button
              key={ing.id}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); insertSuggestion(ing.tag); }}
              className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left text-xs transition-colors ${
                idx === activeIndex ? "bg-indigo-600/35 text-white" : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              {(ing.url || ing.base64) && (
                <img src={ing.url || ing.base64} alt={ing.tag} className="w-6 h-6 rounded object-cover border border-slate-600 shrink-0" />
              )}
              <span className="font-mono font-bold text-indigo-300">@{sanitizeTagValue(ing.tag)}</span>
              {ing.role && <span className="text-[10px] text-slate-400 truncate ml-auto">{ing.role}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


// ===========================================================================
// COMPONENTS — Header
// ===========================================================================
function HeaderInner({ t, lang, activeTab, setLang, setActiveTab, setGenerationError, setVbError, setShowHistoryModal, setShowFlowDock, launchFlowCompanionWindow, isFlowWindowOpen, setShowApiModal, hasCustomApiKey, isStandaloneByok, apiKeyHydrated }: any) {
  const showMissingBanner = isStandaloneByok && apiKeyHydrated && !hasCustomApiKey;
  const nativeCap = isCapacitorNative();

  return (
    <>
      <header className="max-w-7xl mx-auto pt-2 pb-6 flex flex-col items-center justify-center text-center relative z-10">
        <div className="w-full flex justify-end mb-2 sm:mb-0 sm:absolute sm:top-2 sm:right-2 sm:w-auto">
          <div className="inline-flex items-center bg-[#12151e] border border-slate-700/70 rounded-xl p-1 shadow-lg">
            <Globe size={14} className="text-indigo-400 ml-2 mr-1.5" />
            <button
              type="button"
              onClick={() => setLang("id")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                lang === "id" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              🇮🇩 ID
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                lang === "en" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              🇬🇧 EN
            </button>
          </div>
        </div>

        <div className="inline-flex items-center gap-3 mb-1">
          <div className="bg-gradient-to-tr from-indigo-500 to-purple-500 p-2 rounded-xl shadow-lg shadow-indigo-500/20">
            <Wand2 className="text-white" size={20} />
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-purple-400 to-emerald-400 tracking-tight">
            AI Background Generator
          </h1>
        </div>
        <p className="text-slate-500 text-[11px] sm:text-xs md:text-sm font-medium tracking-wide mt-1">
          {t.subtitle}
        </p>
      </header>

      {showMissingBanner && (
        <div className="max-w-4xl mx-auto mb-5 px-4 relative z-10">
          <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 shadow-lg">
            <div className="flex items-start gap-2.5 flex-1 min-w-0">
              <Key size={18} className="text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-amber-200">{t.apiStandaloneBannerTitle}</div>
                <p className="text-[11px] text-amber-100/80 leading-relaxed">{t.apiStandaloneBannerDesc}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-600 flex items-center gap-1.5"
              >
                AI Studio <ExternalLink size={12} />
              </a>
              <button
                type="button"
                onClick={() => setShowApiModal(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
              >
                <Key size={13} /> {t.apiOpenSetupBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto flex flex-wrap justify-center items-center gap-2.5 sm:gap-4 mb-6 relative z-10 px-4">
        <button
          onClick={() => { setActiveTab('bg-generator'); setVbError(""); }}
          className={`px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center gap-2 border shadow-lg ${activeTab === 'bg-generator' ? 'bg-indigo-600/20 text-indigo-400 border-indigo-500/50 shadow-indigo-500/20' : 'bg-[#12151e] text-slate-400 border-slate-700/50 hover:bg-[#161a24]'}`}
        >
          <ImagePlus size={16} /> {t.tabBg}
        </button>
        <button
          onClick={() => { setActiveTab('video-builder'); setGenerationError(""); }}
          className={`px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center gap-2 border shadow-lg ${activeTab === 'video-builder' ? 'bg-pink-600/20 text-pink-400 border-pink-500/50 shadow-pink-500/20' : 'bg-[#12151e] text-slate-400 border-slate-700/50 hover:bg-[#161a24]'}`}
        >
          <Film size={16} /> {t.tabVb}
        </button>
        <button
          onClick={() => setShowHistoryModal(true)}
          className="px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center gap-2 border shadow-lg bg-[#12151e] text-slate-400 border-slate-700/50 hover:bg-[#161a24] hover:text-slate-200"
        >
          <Clock size={16} /> {t.historyBtn}
        </button>
        <button
          type="button"
          onClick={() => setShowApiModal(true)}
          className={`px-3.5 sm:px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center gap-2 border shadow-lg ${
            hasCustomApiKey
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25 shadow-emerald-500/10'
              : isStandaloneByok
                ? 'bg-amber-500/20 text-amber-200 border-amber-500/50 hover:bg-amber-500/30 shadow-amber-500/15 animate-pulse'
                : 'bg-[#12151e] text-slate-400 border-slate-700/50 hover:bg-[#161a24] hover:text-slate-200'
          }`}
        >
          <Key size={15} className={hasCustomApiKey ? "text-emerald-400" : isStandaloneByok ? "text-amber-400" : "text-slate-400"} />
          <span>{t.apiSettingsBtn}</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${
            hasCustomApiKey
              ? 'bg-emerald-500/25 text-emerald-200'
              : isStandaloneByok
                ? 'bg-amber-500/30 text-amber-100'
                : 'bg-slate-800 text-slate-400'
          }`}>
            {hasCustomApiKey ? t.apiCustomBadge : isStandaloneByok ? t.apiStandaloneBadge : t.apiDefaultBadge}
          </span>
        </button>
        <div className="inline-flex items-center rounded-xl border border-emerald-500/40 bg-emerald-600/15 shadow-lg shadow-emerald-500/10 overflow-hidden">
          <button
            type="button"
            onClick={() => launchFlowCompanionWindow()}
            className="px-3.5 sm:px-4 py-2.5 font-bold text-xs sm:text-sm transition-all flex items-center gap-2 text-emerald-300 hover:bg-emerald-600/30"
            title={nativeCap ? t.openFlowBtnMobile : "Buka Google Flow di jendela mengambang samping layar (tanpa pindah tab)"}
          >
            {nativeCap ? <ExternalLink size={14} /> : <Maximize2 size={14} className={isFlowWindowOpen ? "text-emerald-400 animate-pulse" : ""} />}
            {nativeCap ? t.openFlowBtnMobile : (isFlowWindowOpen ? t.flowWindowActive : t.openFlowBtn)}
          </button>
          {!nativeCap && (
            <button
              type="button"
              onClick={() => setShowFlowDock(true)}
              className="px-2.5 py-2.5 border-l border-emerald-500/30 text-emerald-300 hover:bg-emerald-600/30 transition-all"
              title={t.flowDockTitle}
            >
              <Layers size={14} />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
const Header = memo(HeaderInner);


// ===========================================================================
// COMPONENTS — ConfigPanel
// ===========================================================================
function ConfigPanelInner({
  t, lang, currentOptions, form, handleChange,
  refImage, clearRefImage, imageAnalysis, isAnalyzing, processReferenceFile, handleImageUpload,
  isStorefrontRoom,
  ingredients, processIngredientFiles, handleIngredientUpload, updateIngredient,
  ensureUniqueIngredientTag, removeIngredient, clearIngredients,
  boundaryContext, setBoundaryContext, foregroundInventory, isScanningBoundary,
  showBoundaryBlueprint, setShowBoundaryBlueprint,
  savedPresets, showPresetInput, setShowPresetInput, presetNameInput, setPresetNameInput,
  handleSavePreset, handleLoadPreset, handleDeletePreset, handleAddBrandPreset,
  handleEnhanceAI, cancelEnhance, isEnhancing, isEnhanced, enhanceFailed,
  imageCount, setImageCount, isGenerating, regeneratingIndex, originalAspectRatio,
}: any) {
  const styleIngredient = (ingredients || []).find((i: IngredientItem) => i.role === "style") || null;
  const isBusy = isGenerating || regeneratingIndex !== null;

  const insertTagIntoIdea = useCallback((tag: string) => {
    const clean = sanitizeTagValue(tag);
    if (!clean) return;
    const prev = form.ideCustom || "";
    const sep = prev && !prev.endsWith(" ") ? " " : "";
    handleChange("ideCustom", `${prev}${sep}@${clean} `);
  }, [form.ideCustom, handleChange]);

  return (
    <div className="w-full lg:w-[45%] bg-[#12151e] rounded-2xl border border-slate-800/60 flex flex-col overflow-hidden shadow-2xl relative">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-500 opacity-80"></div>
      <div className="p-5 border-b border-slate-800/60 flex items-center gap-3 bg-[#161a24]">
        <div className="w-7 h-7 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-[0_0_10px_rgba(99,102,241,0.2)]">
          <span className="font-bold text-xs">1</span>
        </div>
        <h2 className="text-base font-bold text-white tracking-wide flex-1">{t.step1Title}</h2>
        <button
          type="button"
          onClick={() => setShowPresetInput(!showPresetInput)}
          className="text-[11px] px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 font-bold flex items-center gap-1.5 transition-all"
        >
          <Bookmark size={12} /> {t.savePresetBtn}
        </button>
      </div>

      <div className="p-4 sm:p-6 space-y-6 sm:space-y-7 overflow-y-auto max-h-[82vh] custom-scrollbar bg-[#12151e]">
        {(showPresetInput || savedPresets.length > 0) && (
          <div className="bg-[#0a0c10] p-3.5 rounded-xl border border-slate-800/80 space-y-2.5">
            {showPresetInput && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder={t.presetPlaceholder}
                  className="flex-1 bg-[#12151e] border border-slate-700/70 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus size={14} /> Save
                </button>
              </div>
            )}
            {savedPresets.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Bookmark size={11} className="text-indigo-400" /> {t.presetsLabel}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {savedPresets.map((p: any) => (
                    <div key={p.id} className="inline-flex items-center bg-[#161a24] border border-slate-700/70 rounded-lg overflow-hidden">
                      <button
                        type="button"
                        onClick={() => handleLoadPreset(p.form)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-indigo-300 hover:bg-indigo-500/10 transition-colors"
                      >
                        {p.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(p.id)}
                        className="px-1.5 py-1 text-slate-500 hover:text-red-400 border-l border-slate-800 transition-colors"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 1. Reference Image */}
        <div className={`space-y-3 p-4 sm:p-5 rounded-xl border shadow-lg transition-all ${!refImage ? 'bg-indigo-500/5 border-indigo-500/40' : 'bg-gradient-to-b from-[#161a24] to-[#12151e] border-slate-800/70'}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className={`w-1.5 h-4 rounded-full ${!refImage ? 'bg-indigo-500' : 'bg-emerald-500'}`}></div>
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-widest">
                {t.refImageTitle} <span className="text-red-400">*</span>
              </h3>
            </div>
            <div className="flex items-center gap-2 bg-[#0a0c10] p-1 rounded-lg border border-slate-700/60">
              <Palette size={14} className="text-slate-400 ml-1" />
              <select
                className="bg-transparent text-[11px] sm:text-xs text-slate-300 focus:outline-none cursor-pointer py-1 pr-2"
                value={form.maskColor}
                onChange={(e) => handleChange("maskColor", e.target.value)}
              >
                {currentOptions.maskColor.map((opt: any) => (
                  <option key={opt.value} value={opt.value} className="bg-[#12151e]">{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          {!refImage ? (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                if (file) processReferenceFile(file);
              }}
              className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-indigo-500/40 rounded-xl py-6 sm:py-8 cursor-pointer hover:border-indigo-400 hover:bg-indigo-500/10 transition-all text-center group"
            >
              <ImagePlus size={28} className="text-indigo-400 mb-1 group-hover:scale-110 transition-transform" />
              <span className="text-xs sm:text-sm text-slate-200 font-bold px-4">{t.uploadMaskedPhoto}</span>
              <span className="text-[10px] sm:text-[11px] text-slate-400 px-6">
                {t.uploadMaskedSub} <strong className="text-indigo-300">{currentOptions.maskColor.find((o: any) => o.value === form.maskColor)?.label}</strong> {t.uploadMaskedSub2}
              </span>
              <span className="text-[10px] text-indigo-400/80 font-medium">{t.pasteHint}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
          ) : (
            <div className="space-y-3">
              <div className="flex gap-3 sm:gap-4 items-start">
                <div className="relative">
                  <img src={refImage} alt="Preview referensi" className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-lg border border-slate-700/60 flex-shrink-0 bg-black" />
                  <button onClick={clearRefImage} aria-label="Delete image" className="absolute -top-2 -right-2 bg-red-500 hover:bg-red-600 text-white p-1 rounded-full shadow-lg">
                    <X size={12} />
                  </button>
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  {isAnalyzing ? (
                    <span className="text-[10px] sm:text-[11px] flex items-center text-indigo-400">
                      <Loader2 size={12} className="animate-spin mr-1.5" /> {t.analyzingMask} {form.maskColor}...
                    </span>
                  ) : imageAnalysis ? (
                    <>
                      <div className="flex flex-wrap gap-1.5 text-[9px] sm:text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                          {currentOptions.maskColor.find((o: any) => o.value === form.maskColor)?.label.split(' ')[1]} {t.areaLabel}: {Math.round(imageAnalysis.maskRatio * 100)}%
                        </span>
                        {imageAnalysis.isFullVirtualBg && (
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-sans font-bold">
                            {t.fullVirtualBgBadge}
                          </span>
                        )}
                        {imageAnalysis.floatingBox && (
                          <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-sans font-bold">
                            {t.floatingBoxBadge}
                          </span>
                        )}
                        {imageAnalysis.splitFrame && (
                          <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-sans font-bold">
                            {t.splitFrameBadge} {imageAnalysis.activeMaskEdges.map((e: string) => e.toUpperCase()).join(', ')})
                          </span>
                        )}
                      </div>
                      {imageAnalysis.isFullVirtualBg ? (
                        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-cyan-300 bg-cyan-500/10 p-2 rounded-lg border border-cyan-500/25">
                          <Check size={14} className="shrink-0" /> {t.fullVirtualBgActive}
                        </div>
                      ) : imageAnalysis.maskRatio < MASK_MIN_RATIO ? (
                        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-amber-300 bg-amber-500/10 p-2 rounded-lg border border-amber-500/20">
                          <AlertTriangle size={14} /> {currentOptions.maskColor.find((o: any) => o.value === form.maskColor)?.label.split(' ')[1]} {t.maskBarelyDetectable}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-emerald-400 bg-emerald-500/10 p-2 rounded-lg border border-emerald-500/20">
                          <Check size={14} /> {currentOptions.maskColor.find((o: any) => o.value === form.maskColor)?.label.split(' ')[1]} {t.maskActive}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-[10px] sm:text-[11px] text-slate-500">{t.failedAnalyze}</span>
                  )}
                </div>
              </div>

              {!imageAnalysis?.isFullVirtualBg && (
                <div className="bg-[#0a0c10] rounded-xl border border-slate-700/60 p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] sm:text-[11px] font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1.5">
                      <Layers size={13} className="text-indigo-400" /> {t.bgModeLabel}
                    </label>
                    {(imageAnalysis?.floatingBox || imageAnalysis?.splitFrame) && (
                      <span className="text-[9px] text-emerald-400 font-semibold">{t.autoDetectedOutpaint}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleChange("bgMode", "inpaint")}
                      className={`text-left p-2.5 rounded-lg border transition-all ${
                        form.bgMode === "inpaint"
                          ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200 shadow-sm"
                          : "bg-transparent border-slate-800 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-[11px] font-bold flex items-center gap-1.5">
                        <Wand2 size={12} /> {t.modeInpaintTitle}
                      </div>
                      <p className="text-[9px] text-slate-400 mt-0.5 leading-snug">{t.modeInpaintDesc}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange("bgMode", "outpaint")}
                      className={`text-left p-2.5 rounded-lg border transition-all ${
                        form.bgMode === "outpaint"
                          ? "bg-emerald-600/25 border-emerald-500/60 text-emerald-200 shadow-sm"
                          : "bg-transparent border-slate-800 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-[11px] font-bold flex items-center gap-1.5">
                        <Maximize2 size={12} /> {t.modeOutpaintTitle}
                      </div>
                      <p className="text-[9px] text-slate-400 mt-0.5 leading-snug">{t.modeOutpaintDesc}</p>
                    </button>
                  </div>

                  {form.bgMode === "outpaint" && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                      <div className="space-y-1.5">
                        <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          {t.boundaryStyleLabel}
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleChange("outpaintWallPolicy", "enclosed")}
                            className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                              form.outpaintWallPolicy === "enclosed"
                                ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-200"
                                : "bg-transparent border-slate-800 text-slate-400 hover:border-slate-700"
                            }`}
                          >
                            {t.enclosedWallBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleChange("outpaintWallPolicy", "open")}
                            className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all ${
                              form.outpaintWallPolicy === "open"
                                ? "bg-indigo-500/20 border-indigo-500/60 text-indigo-200"
                                : "bg-transparent border-slate-800 text-slate-400 hover:border-slate-700"
                            }`}
                          >
                            {t.openRoomBtn}
                          </button>
                        </div>
                      </div>

                      <label className="flex items-start gap-2 cursor-pointer group">
                        <input
                          type="checkbox"
                          checked={form.lockOriginalPixels}
                          onChange={(e) => handleChange("lockOriginalPixels", e.target.checked)}
                          className="w-4 h-4 rounded border-slate-600 text-emerald-500 focus:ring-emerald-500/50 bg-[#0a0c10] mt-0.5"
                        />
                        <span className="text-[10px] sm:text-[11px] text-slate-300 group-hover:text-emerald-200 transition-colors leading-snug">
                          <strong>{t.lockPixelsTitle}</strong> {t.lockPixelsDesc}
                        </span>
                      </label>

                      {form.lockOriginalPixels && (
                        <div className="pl-6 pr-2 py-1.5 bg-[#12151e] rounded-lg border border-slate-800/70 space-y-1">
                          <div className="flex justify-between items-center text-[10px]">
                            <span className="text-slate-400 font-semibold flex items-center gap-1">
                              <Sliders size={11} className="text-emerald-400" /> {t.featherScaleLabel}
                            </span>
                            <span className="text-emerald-400 font-mono font-bold">{form.featherScale}%</span>
                          </div>
                          <input
                            type="range"
                            min="40"
                            max="180"
                            step="10"
                            value={form.featherScale}
                            onChange={(e) => handleChange("featherScale", parseInt(e.target.value, 10))}
                            className="w-full accent-emerald-500 h-1 bg-slate-700 rounded-lg cursor-pointer"
                          />
                        </div>
                      )}

                      <label className="flex items-start gap-2 cursor-pointer group">
                        <input
                          type="checkbox"
                          checked={form.edgeBridging}
                          onChange={(e) => handleChange("edgeBridging", e.target.checked)}
                          className="w-4 h-4 rounded border-slate-600 text-emerald-500 focus:ring-emerald-500/50 bg-[#0a0c10] mt-0.5"
                        />
                        <span className="text-[10px] sm:text-[11px] text-slate-300 group-hover:text-emerald-200 transition-colors leading-snug">
                          <strong>{t.edgeBridgingTitle}</strong> {t.edgeBridgingDesc}
                        </span>
                      </label>

                      <div className="pt-1">
                        <div className="flex items-center justify-between text-[10px] bg-[#12151e] px-2.5 py-1.5 rounded-lg border border-slate-800">
                          <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                            {isScanningBoundary ? (
                              <>
                                <Loader2 size={12} className="animate-spin text-indigo-400" />
                                <span>{t.scanningBoundary}</span>
                              </>
                            ) : boundaryContext ? (
                              <>
                                <Eye size={12} className="text-emerald-400" />
                                <span className="text-emerald-300 font-semibold">{t.blueprintReady}</span>
                              </>
                            ) : (
                              <span className="text-slate-500">{t.scannerIdle}</span>
                            )}
                          </span>
                          {boundaryContext && (
                            <button
                              type="button"
                              onClick={() => setShowBoundaryBlueprint(!showBoundaryBlueprint)}
                              className="text-indigo-400 hover:text-indigo-300 font-bold underline"
                            >
                              {showBoundaryBlueprint ? t.hide : t.viewEdit}
                            </button>
                          )}
                        </div>
                        {showBoundaryBlueprint && boundaryContext && (
                          <div className="mt-1.5 space-y-1.5">
                            {foregroundInventory && (
                              <div className="bg-[#12151e] border border-slate-700/70 rounded-lg p-2.5 shadow-inner">
                                <div className="text-[9px] font-bold text-slate-500 mb-1">DYNAMIC INVENTORY:</div>
                                <div className="text-[11px] text-indigo-300 font-semibold">[{foregroundInventory}]</div>
                              </div>
                            )}
                            <textarea
                              className="w-full bg-[#12151e] border border-slate-700/70 text-[10px] rounded-lg p-2 text-slate-300 font-mono h-24 resize-none focus:outline-none focus:border-emerald-500 custom-scrollbar shadow-inner"
                              value={boundaryContext}
                              onChange={(e) => setBoundaryContext(e.target.value)}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Ingredients (Multi-upload max 3 with @tag) */}
        <div className={`space-y-3 p-4 sm:p-5 rounded-xl border shadow-lg transition-all ${ingredients.length === 0 ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-gradient-to-b from-[#161a24] to-[#12151e] border-slate-800/70'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className={`w-1.5 h-4 rounded-full ${ingredients.length === 0 ? 'bg-emerald-500/50' : 'bg-emerald-500'}`}></div>
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-widest truncate">
                {t.styleRefTitle} <span className="text-emerald-400 font-normal lowercase tracking-normal">{t.optional}</span>
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md font-bold ${ingredients.length >= MAX_INGREDIENTS ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-slate-800 text-slate-400'}`}>
                {ingredients.length}/{MAX_INGREDIENTS}
              </span>
              {ingredients.length > 0 && (
                <button type="button" onClick={clearIngredients} className="text-slate-500 hover:text-red-400" title={t.clearHistoryBtn}>
                  <X size={16} />
                </button>
              )}
            </div>
          </div>

          {ingredients.length > 0 && (
            <div className="space-y-2.5">
              {ingredients.map((ing: IngredientItem) => (
                <div key={ing.id} className="bg-[#0a0c10] border border-slate-800/80 rounded-xl p-3 space-y-2.5">
                  <div className="flex gap-3 items-start">
                    <div className="relative shrink-0">
                      <img src={ing.url} alt={ing.tag} className="w-16 h-16 object-cover rounded-lg border border-slate-700/70 bg-black" />
                      <button
                        type="button"
                        onClick={() => removeIngredient(ing.id)}
                        className="absolute -top-2 -right-2 bg-red-500 hover:bg-red-600 text-white p-0.5 rounded-full shadow"
                        aria-label="Remove ingredient"
                      >
                        <X size={11} />
                      </button>
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="flex items-center bg-[#12151e] border border-slate-700/70 rounded-lg px-2 py-1 focus-within:border-indigo-500">
                          <span className="text-xs font-mono font-bold text-indigo-400 mr-0.5">@</span>
                          <input
                            type="text"
                            value={ing.tag}
                            onChange={(e) => updateIngredient(ing.id, { tag: sanitizeTagValue(e.target.value) })}
                            onBlur={() => ensureUniqueIngredientTag(ing.id)}
                            placeholder="ref1"
                            className="w-full bg-transparent text-xs font-mono text-slate-200 focus:outline-none"
                          />
                        </div>
                        <select
                          value={ing.role}
                          onChange={(e) => updateIngredient(ing.id, { role: e.target.value as IngredientRole })}
                          className="bg-[#12151e] border border-slate-700/70 rounded-lg px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          {currentOptions.ingredientRole.map((opt: any) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>

                      {ing.role === "style" && (
                        ing.isAnalyzing ? (
                          <span className="text-[10px] flex items-center text-emerald-400">
                            <Loader2 size={11} className="animate-spin mr-1.5" /> {t.analyzingOrientation}
                          </span>
                        ) : ing.analysis?.mismatch ? (
                          <div className="flex items-start gap-1.5 text-[10px] text-amber-300 bg-amber-500/10 p-1.5 rounded-lg border border-amber-500/20">
                            <AlertTriangle size={12} className="flex-shrink-0 mt-0.5" />
                            <span>
                              {t.orientationMismatch1}<strong>{ing.analysis.orientation}</strong>{t.orientationMismatch2}<strong>{ing.analysis.targetOrientation}</strong>{t.orientationMismatch3}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/20">
                            <Check size={12} /> {t.styleRefActive}
                          </div>
                        )
                      )}
                    </div>
                  </div>

                  {ing.role === "style" && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-800/70">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        {t.stylePriorityLabel}
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateIngredient(ing.id, { stylePriority: "reference" })}
                          className={`text-[10px] font-bold py-1.5 rounded-lg border transition-colors ${ing.stylePriority === "reference" ? 'bg-emerald-600/30 border-emerald-500/60 text-emerald-200' : 'bg-transparent border-slate-700/60 text-slate-400 hover:border-slate-600'}`}
                        >
                          {t.styleRefPrimary}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateIngredient(ing.id, { stylePriority: "dropdown" })}
                          className={`text-[10px] font-bold py-1.5 rounded-lg border transition-colors ${ing.stylePriority === "dropdown" ? 'bg-indigo-600/30 border-indigo-500/60 text-indigo-200' : 'bg-transparent border-slate-700/60 text-slate-400 hover:border-slate-600'}`}
                        >
                          {t.dropdownPrimary}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      {t.excludeElementsLabel}
                    </label>
                    <input
                      type="text"
                      value={ing.excludeText}
                      onChange={(e) => updateIngredient(ing.id, { excludeText: e.target.value })}
                      placeholder={t.excludePlaceholder}
                      className="w-full bg-[#12151e] border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {ingredients.length < MAX_INGREDIENTS ? (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const files = Array.from(e.dataTransfer?.files || []);
                if (files.length > 0) processIngredientFiles(files);
              }}
              className="flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-emerald-500/30 rounded-xl py-4 sm:py-5 cursor-pointer hover:border-emerald-400 hover:bg-emerald-500/10 transition-all text-center"
            >
              <ImageIcon size={22} className="text-emerald-500/70" />
              <span className="text-xs font-bold text-slate-200 px-4">
                {ingredients.length === 0 ? t.uploadStyleRef : `${t.addIngredientBtn} (${ingredients.length}/${MAX_INGREDIENTS})`}
              </span>
              <span className="text-[10px] text-slate-400 px-6">{t.uploadStyleRefSub}</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={handleIngredientUpload} />
            </label>
          ) : (
            <div className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2 text-center">
              {t.maxIngredientsReached}
            </div>
          )}
        </div>

        {/* 3. Room, Style, Lighting & Camera Direction */}
        <div className="space-y-4 sm:space-y-5">
          {styleIngredient && (
            <div className="text-[9px] sm:text-[10px] text-slate-500 bg-[#0a0c10] border border-slate-800/60 rounded-lg px-3 py-2">
              {(styleIngredient.stylePriority || "reference") === "reference" ? t.styleRefNoteRef : t.styleRefNoteDrop}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            <SelectField label={t.roomTypeLabel} value={form.tipeRuangan} onChange={(v: string) => handleChange("tipeRuangan", v)} options={currentOptions.tipeRuangan} />
            <div className="space-y-3">
              <SelectField label={t.designStyleLabel} value={form.gayaDesain} onChange={(v: string) => handleChange("gayaDesain", v)} options={currentOptions.gayaDesain} />
              <label className="flex items-start gap-2 cursor-pointer group bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5">
                <input
                  type="checkbox"
                  checked={form.forceRealism}
                  onChange={(e) => handleChange("forceRealism", e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 text-emerald-500 focus:ring-emerald-500/50 bg-[#0a0c10] mt-0.5"
                />
                <span className="text-[10px] sm:text-[11px] text-emerald-200/90 leading-snug">
                  <strong>{t.forceRealismTitle}</strong><br />
                  {t.forceRealismDesc}
                </span>
              </label>
            </div>
          </div>

          {isStorefrontRoom && (
            <label className="flex items-center gap-2 cursor-pointer bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3">
              <input
                type="checkbox"
                checked={form.useStorefrontBrand}
                onChange={(e) => handleChange("useStorefrontBrand", e.target.checked)}
                className="w-4 h-4 rounded border-slate-600 text-indigo-500 focus:ring-indigo-500/50 bg-[#0a0c10]"
              />
              <span className="text-xs font-semibold text-indigo-200">
                {t.storefrontBrandLabel} {form.customBrandName.trim() ? `("${form.customBrandName.trim()}")` : ""}
              </span>
            </label>
          )}

          <div className="border-t border-slate-800/60"></div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            <SelectField label={t.lightingMoodLabel} value={form.pencahayaan} onChange={(v: string) => handleChange("pencahayaan", v)} options={currentOptions.pencahayaan} />
            <SelectField
              label={<><Camera size={12} className="text-cyan-400" /> {t.cameraDirectionLabel}</>}
              value={form.cameraDirection}
              onChange={(v: string) => handleChange("cameraDirection", v)}
              options={currentOptions.cameraDirection}
            />
          </div>
        </div>

        {/* 4. Branding & Custom Idea (@tag autocomplete) */}
        <div className="space-y-4 bg-[#161a24] p-4 sm:p-5 rounded-xl border border-slate-800/60">
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase block">
              {t.brandNameInputLabel}
            </label>
            <input
              type="text"
              value={form.customBrandName}
              onChange={(e) => handleChange("customBrandName", e.target.value)}
              placeholder={t.brandNamePlaceholder}
              className="w-full bg-[#0a0c10] border border-slate-700/60 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-indigo-500 shadow-inner"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleAddBrandPreset("neon")}
                className="text-[10px] sm:text-[11px] px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/30 text-pink-300 border border-pink-500/30 font-semibold transition-colors"
              >
                {t.brandStyleNeon}
              </button>
              <button
                type="button"
                onClick={() => handleAddBrandPreset("plaque")}
                className="text-[10px] sm:text-[11px] px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 font-semibold transition-colors"
              >
                {t.brandStylePlaca}
              </button>
              <button
                type="button"
                onClick={() => handleAddBrandPreset("wood")}
                className="text-[10px] sm:text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-semibold transition-colors"
              >
                {t.brandStyleWood}
              </button>
            </div>
          </div>

          <div className="relative space-y-2 pt-2 border-t border-slate-800/60">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
              <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase">
                {t.customObjectsLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleEnhanceAI}
                  disabled={isEnhancing || !form.ideCustom.trim() || isEnhanced}
                  className={`text-[11px] sm:text-xs px-3 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all shadow-lg
                    ${isEnhancing || !form.ideCustom.trim() || isEnhanced
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                      : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white border border-purple-400/30'
                    }`}
                >
                  {isEnhancing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} className={form.ideCustom.trim() && !isEnhanced ? "text-yellow-300" : ""} />}
                  {isEnhancing ? t.enhancing : isEnhanced ? t.enhanced : t.enhanceBtn}
                </button>
                {isEnhancing && (
                  <button
                    type="button"
                    onClick={cancelEnhance}
                    className="text-[11px] sm:text-xs px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 border border-red-500/40 text-red-300 bg-red-900/15 hover:bg-red-900/30 transition-colors"
                  >
                    <X size={13} /> {t.cancelModalBtn}
                  </button>
                )}
              </div>
            </div>

            {ingredients.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {ingredients.map((ing: IngredientItem) => (
                  <button
                    key={ing.id}
                    type="button"
                    onClick={() => insertTagIntoIdea(ing.tag)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0a0c10] hover:bg-indigo-600/20 border border-slate-700 hover:border-indigo-500/50 text-[10px] font-mono text-indigo-300 transition-colors"
                    title={getRoleShortLabel(ing.role, lang)}
                  >
                    <img src={ing.url} alt={ing.tag} className="w-4 h-4 rounded object-cover" />
                    <span>@{sanitizeTagValue(ing.tag)}</span>
                  </button>
                ))}
              </div>
            )}

            <TagTextarea
              value={form.ideCustom}
              onChange={(val) => handleChange("ideCustom", val)}
              placeholder={t.customIdeaPlaceholder}
              ingredients={ingredients}
              className="w-full bg-[#0a0c10] border border-slate-700/60 text-xs sm:text-sm rounded-xl p-3.5 text-slate-200 focus:outline-none focus:border-indigo-500 h-24 resize-none shadow-inner custom-scrollbar"
            />

            {form.ideCustomEnglish && (
              <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-lg p-2.5 text-[10px] sm:text-[11px] text-emerald-200/90 flex items-start gap-2">
                <Sparkles size={13} className="text-emerald-400 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <span className="font-bold text-emerald-300 block mb-0.5">{t.enhanced}</span>
                  <span className="font-mono">{form.ideCustomEnglish}</span>
                </div>
              </div>
            )}

            {enhanceFailed && (
              <div className="bg-red-950/30 border border-red-500/30 rounded-lg p-2 text-[10px] text-red-300">
                <strong>{t.enhanceFailedLabel}</strong> {enhanceFailed}
              </div>
            )}

            {!imageAnalysis?.isFullVirtualBg && (
              form.bgMode === "outpaint" ? (
                <div className="text-[10px] sm:text-[11px] text-slate-400 bg-[#0a0c10] border border-slate-800 rounded-lg px-3 py-2 flex items-center gap-2">
                  <AlertTriangle size={13} className="text-slate-500 shrink-0" />
                  <span>{t.morphDisabledNote1} <strong>{t.morphDisabledNote2}</strong> {t.morphDisabledNote3}</span>
                </div>
              ) : (
                <label className="flex items-start gap-2 cursor-pointer group pt-1">
                  <input
                    type="checkbox"
                    checked={form.ubahStrukturMeja}
                    onChange={(e) => handleChange("ubahStrukturMeja", e.target.checked)}
                    className="w-4 h-4 rounded border-slate-600 text-indigo-500 focus:ring-indigo-500/50 bg-[#0a0c10] mt-0.5"
                  />
                  <span className="text-[11px] text-slate-300 group-hover:text-indigo-200 transition-colors leading-snug">
                    {t.morphDeskLabel}
                  </span>
                </label>
              )
            )}
          </div>
        </div>

        {/* 5. Output Variations Count & Aspect Ratio */}
        <div className="space-y-4 bg-[#161a24] p-4 sm:p-5 rounded-xl border border-slate-800/60">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1.5">
                <Sliders size={13} className="text-indigo-400" /> {t.outputCountLabel}
              </label>
              <span className="text-xs font-mono font-bold text-indigo-300 bg-indigo-500/15 px-2 py-0.5 rounded-md border border-indigo-500/30">
                {imageCount} {t.imagesUnit}
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="6"
              step="1"
              disabled={isBusy}
              value={imageCount}
              onChange={(e) => setImageCount(parseInt(e.target.value, 10))}
              className="w-full accent-indigo-500 h-1.5 bg-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
            />
            <div className="grid grid-cols-6 gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setImageCount(n)}
                  className={`py-1 rounded-lg text-[11px] font-bold border transition-all disabled:opacity-50 ${
                    imageCount === n
                      ? "bg-indigo-600/30 border-indigo-500/70 text-white"
                      : "bg-[#0a0c10] border-slate-800 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/60 space-y-2">
            <SelectField
              label={t.outputRatioLabel}
              value={form.aspectRatio}
              disabled={isBusy}
              onChange={(v: string) => handleChange("aspectRatio", v)}
              options={currentOptions.aspectRatio}
            />
            {form.aspectRatio !== "auto" && originalAspectRatio && form.aspectRatio !== originalAspectRatio && (
              <div className="text-[10px] sm:text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2 flex items-start gap-1.5">
                <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                <span>
                  {t.ratioWarning1} <strong>{originalAspectRatio}</strong>. {t.ratioWarning2} <strong>{form.aspectRatio}</strong> {t.ratioWarning3}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 6. Video Prompt Settings (Quick Video Prompt in Tab 1) */}
        <div className="space-y-3 bg-[#161a24] p-4 sm:p-5 rounded-xl border border-pink-500/20">
          <div className="flex items-center gap-2">
            <Film size={14} className="text-pink-400" />
            <h3 className="text-[11px] font-bold text-slate-200 tracking-wider uppercase">{t.videoSettingsLabel}</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleChange("videoPurpose", "background")}
              className={`py-2 px-3 rounded-lg text-[11px] font-bold border transition-all ${
                form.videoPurpose === "background"
                  ? "bg-pink-600/25 border-pink-500/60 text-pink-200"
                  : "bg-[#0a0c10] border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
            >
              {t.bgLoopingBtn}
            </button>
            <button
              type="button"
              onClick={() => handleChange("videoPurpose", "gift_trigger")}
              className={`py-2 px-3 rounded-lg text-[11px] font-bold border transition-all ${
                form.videoPurpose === "gift_trigger"
                  ? "bg-purple-600/25 border-purple-500/60 text-purple-200"
                  : "bg-[#0a0c10] border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
            >
              {t.giftTriggerBtn}
            </button>
          </div>
          {form.videoPurpose === "gift_trigger" && (
            <label className="flex items-start gap-2 cursor-pointer bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5">
              <input
                type="checkbox"
                checked={form.giftZoomEffect}
                onChange={(e) => handleChange("giftZoomEffect", e.target.checked)}
                className="w-4 h-4 rounded border-slate-600 text-purple-500 bg-[#0a0c10] mt-0.5"
              />
              <span className="text-[10px] sm:text-[11px] text-purple-200 leading-snug">{t.dynamicCameraLabel}</span>
            </label>
          )}
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.seamlessLoop}
              onChange={(e) => handleChange("seamlessLoop", e.target.checked)}
              className="w-4 h-4 rounded border-slate-600 text-pink-500 bg-[#0a0c10]"
            />
            <span className="text-[10px] sm:text-[11px] text-slate-300">{t.seamlessLoopLabel}</span>
          </label>
          <textarea
            value={form.videoCustomIdea}
            onChange={(e) => handleChange("videoCustomIdea", e.target.value)}
            placeholder={t.videoCustomPlaceholder}
            className="w-full bg-[#0a0c10] border border-slate-700/60 text-xs rounded-xl p-3 text-slate-200 focus:outline-none focus:border-pink-500 h-20 resize-none shadow-inner custom-scrollbar"
          />
        </div>
      </div>
    </div>
  );
}
const ConfigPanel = memo(ConfigPanelInner);


// ===========================================================================
// COMPONENTS — ResultPanel
// ===========================================================================
function ResultPanelInner({
  t, currentOptions, form, refImage, imageAnalysis, maskTooLow, imageCount,
  finalAspectRatio, getAspectClass: getAspClass, generatedImages, editedIndices,
  isGenerating, generationProgress, regeneratingIndex, generationError,
  handleGenerateImages, handleCancelGenerate, handleCancelRegenerate, handleCancelBgVideo,
  handleClearResults, handleRegenerateSingleImage, handleDownload, handleCopyPrompt,
  isCopied, prompt, ingredients, showPromptDetails, setShowPromptDetails,
  videoPrompts, showVideoPromptDetails, setShowVideoPromptDetails,
  copiedVideoPromptIndex, handleCopyVideoPrompt, handleDownloadPromptsTxt,
  launchFlowCompanionWindow, handleGenerateVideoPrompt, isVideoPromptGenerating,
  selectedImageForVideo, setZoomedImage, setEditTarget, setEditInstruction, setIsEditing,
  handleSendToVideoBuilder,
}: any) {
  const styleIngredient = (ingredients || []).find((i: IngredientItem) => i.role === "style") || null;

  return (
    <div className="w-full lg:w-[55%] bg-[#12151e] rounded-2xl border border-slate-800/60 flex flex-col overflow-hidden shadow-2xl relative">
      <div className="p-5 border-b border-slate-800/60 flex items-center justify-between bg-[#161a24]">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.2)]">
            <span className="font-bold text-xs">2</span>
          </div>
          <h2 className="text-base font-bold text-white tracking-wide">{t.step2Title}</h2>
        </div>
        {generatedImages.some(Boolean) && (
          <button
            type="button"
            onClick={handleClearResults}
            className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-500/30 font-bold flex items-center gap-1.5 transition-all"
          >
            <Trash2 size={13} /> {t.resetBtn}
          </button>
        )}
      </div>

      <div className="p-4 sm:p-6 space-y-5 flex-1 flex flex-col overflow-y-auto max-h-[82vh] custom-scrollbar">
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleGenerateImages}
            disabled={!refImage || isGenerating || regeneratingIndex !== null}
            className={`w-full py-3.5 sm:py-4 rounded-xl font-extrabold text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all shadow-xl ${
              !refImage || isGenerating || regeneratingIndex !== null
                ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700"
                : "bg-gradient-to-r from-indigo-600 via-purple-600 to-emerald-600 hover:from-indigo-500 hover:via-purple-500 hover:to-emerald-500 text-white border border-indigo-400/30 shadow-indigo-500/20"
            }`}
          >
            {isGenerating ? (
              <><Loader2 size={20} className="animate-spin" /> {t.generatingImg} {generationProgress} {t.ofLabel} {imageCount}...</>
            ) : regeneratingIndex !== null ? (
              <><Loader2 size={20} className="animate-spin" /> {t.regeneratingImg} {regeneratingIndex + 1}...</>
            ) : (
              <><Sparkles size={20} /> {t.generateBtnPrefix} {imageCount} {t.generateBtnSuffix}</>
            )}
          </button>

          {(isGenerating || regeneratingIndex !== null) && (
            <button
              type="button"
              onClick={isGenerating ? handleCancelGenerate : handleCancelRegenerate}
              className="w-full py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border border-red-500/40 text-red-300 bg-red-900/10 hover:bg-red-900/25 transition-colors"
            >
              <X size={16} /> {t.cancelBtn}
            </button>
          )}

          {isVideoPromptGenerating && (
            <div className="p-2.5 bg-pink-950/25 border border-pink-500/30 rounded-xl flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-pink-200 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-pink-400 shrink-0" />
                {t.craftingVideoPrompts}
              </span>
              <button
                type="button"
                onClick={handleCancelBgVideo}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border border-red-500/40 text-red-300 bg-red-900/20 hover:bg-red-900/35 transition-colors shrink-0"
              >
                <X size={13} /> {t.cancelModalBtn}
              </button>
            </div>
          )}

          {maskTooLow && !isGenerating && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-200 flex items-start gap-2">
              <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
              <span>
                {t.maskLowWarning1} <strong>{currentOptions.maskColor.find((o: any) => o.value === form.maskColor)?.label}</strong> {t.maskLowWarning2}. {t.maskLowWarning3}
              </span>
            </div>
          )}

          {generationError && (
            <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-200 flex items-start gap-2">
              <AlertTriangle size={15} className="text-red-400 shrink-0 mt-0.5" />
              <span className="break-words">{generationError}</span>
            </div>
          )}
        </div>

        {/* Gallery Grid */}
        <div className={`grid gap-3.5 ${imageCount === 1 ? "grid-cols-1 max-w-md mx-auto w-full" : "grid-cols-1 sm:grid-cols-2"}`}>
          {Array.from({ length: imageCount }, (_, index) => {
            const hasImage = !!generatedImages[index];
            const isSlotLoading = (isGenerating && !hasImage) || regeneratingIndex === index;
            const isVideoGeneratingThis = isVideoPromptGenerating && selectedImageForVideo === index;

            return (
              <div
                key={index}
                className={`relative group rounded-xl overflow-hidden bg-[#0a0c10] border border-slate-800/80 shadow-lg flex items-center justify-center ${getAspClass(finalAspectRatio)}`}
              >
                {isSlotLoading ? (
                  <div className="flex flex-col items-center gap-2 text-indigo-400 p-4 text-center">
                    <Loader2 size={28} className="animate-spin" />
                    <span className="text-xs font-bold">
                      {regeneratingIndex === index ? t.regeneratingStatus : t.renderingStatus}
                    </span>
                    <span className="text-[10px] text-slate-500">{t.variationLabel} #{index + 1}</span>
                  </div>
                ) : hasImage ? (
                  <>
                    <img src={generatedImages[index]} alt={`${t.variationLabel} ${index + 1}`} className="w-full h-full object-cover" />
                    {editedIndices?.has(index) && (
                      <span className="absolute top-2 left-2 z-[5] px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[9px] font-bold uppercase tracking-wider shadow-md border border-emerald-400/40 flex items-center gap-1 pointer-events-none">
                        <Pencil size={10} /> {t.editedBadge}
                      </span>
                    )}
                    {isVideoGeneratingThis && (
                      <span className="absolute top-2 right-2 z-[5] px-2 py-0.5 rounded-md bg-pink-600/90 text-white text-[9px] font-bold uppercase tracking-wider shadow-md border border-pink-400/40 flex items-center gap-1 pointer-events-none">
                        <Loader2 size={10} className="animate-spin" /> Video
                      </span>
                    )}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-sm z-10 p-2">
                      <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                        <button
                          type="button"
                          onClick={() => setZoomedImage(generatedImages[index])}
                          className="p-2 sm:p-2.5 bg-slate-800/90 hover:bg-indigo-600 text-white rounded-xl shadow-lg border border-slate-600 transition-all"
                          title="Zoom / Compare"
                        >
                          <ZoomIn size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditTarget({ type: "bg", index });
                            setEditInstruction("");
                            setIsEditing(true);
                          }}
                          className="p-2 sm:p-2.5 bg-slate-800/90 hover:bg-cyan-600 text-white rounded-xl shadow-lg border border-slate-600 transition-all"
                          title={t.editImgBtn}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerateSingleImage(index)}
                          className="p-2 sm:p-2.5 bg-slate-800/90 hover:bg-amber-600 text-white rounded-xl shadow-lg border border-slate-600 transition-all"
                          title="Regenerate"
                        >
                          <RefreshCw size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGenerateVideoPrompt(index)}
                          className="p-2 sm:p-2.5 bg-slate-800/90 hover:bg-pink-600 text-white rounded-xl shadow-lg border border-slate-600 transition-all"
                          title="Quick Video Prompt"
                        >
                          <Video size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendToVideoBuilder(generatedImages[index])}
                          className="p-2 sm:p-2.5 bg-slate-800/90 hover:bg-purple-600 text-white rounded-xl shadow-lg border border-slate-600 transition-all"
                          title={t.sendToVbBtn}
                        >
                          <Send size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(generatedImages[index], `AI_BG_Var_${index + 1}`)}
                          className="p-2 sm:p-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-lg border border-emerald-400/50 transition-all"
                          title={t.saveFullResBtn}
                        >
                          <Download size={16} />
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-slate-600 p-4">
                    <ImageIcon size={24} className="opacity-40" />
                    <span className="text-[11px] font-medium">{t.variationLabel} {index + 1}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* AI Prompt Details Collapsible */}
        <div className="bg-[#0a0c10] rounded-xl border border-slate-800/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPromptDetails(!showPromptDetails)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-300 hover:bg-slate-800/40 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Sparkles size={14} className="text-indigo-400" /> {t.promptDetailsTitle}
              {imageAnalysis?.isFullVirtualBg && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-semibold">Virtual BG</span>
              )}
            </span>
            {showPromptDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {showPromptDetails && (
            <div className="p-4 pt-0 space-y-3 border-t border-slate-800/60">
              {styleIngredient && (
                <div className="mt-3 text-[10px] text-slate-400 space-y-1 bg-[#12151e] p-2.5 rounded-lg border border-slate-800">
                  <div>
                    <strong className="text-slate-300">{t.styleSourceLabel}</strong>{" "}
                    {(styleIngredient.stylePriority || "reference") === "reference" ? t.styleSourceRef : t.styleSourceDrop}
                  </div>
                  <div>
                    <strong className="text-slate-300">{t.excludedElementsInfo}</strong>{" "}
                    {styleIngredient.excludeText?.trim() || t.autoExcludeInfo}
                  </div>
                </div>
              )}
              <pre className="mt-3 text-[10px] sm:text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-words bg-[#12151e] p-3 rounded-lg border border-slate-800 max-h-56 overflow-y-auto custom-scrollbar">
                {prompt}
              </pre>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  {isCopied ? <Check size={14} /> : <Copy size={14} />}
                  {isCopied ? "Copied!" : "Copy Prompt"}
                </button>
                <button
                  type="button"
                  onClick={() => launchFlowCompanionWindow(prompt)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Maximize2 size={13} /> {t.copyAndOpenFlow}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Video Prompt Details Collapsible */}
        {videoPrompts.length > 0 && (
          <div className="bg-[#0a0c10] rounded-xl border border-pink-500/30 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowVideoPromptDetails(!showVideoPromptDetails)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-pink-200 hover:bg-pink-500/10 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Film size={14} className="text-pink-400" /> {t.videoPromptDetailsTitle} ({videoPrompts.length} {t.scenesUnit})
              </span>
              {showVideoPromptDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {showVideoPromptDetails && (
              <div className="p-4 pt-2 space-y-3 border-t border-pink-500/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">{t.promptsReadyExport}</span>
                  <button
                    type="button"
                    onClick={() => handleDownloadPromptsTxt(videoPrompts, "Quick_Video_Prompts")}
                    className="px-2.5 py-1 rounded-lg bg-pink-600/20 hover:bg-pink-600/40 text-pink-200 border border-pink-500/30 text-[11px] font-bold flex items-center gap-1"
                  >
                    <Download size={12} /> {t.downloadAllTxt}
                  </button>
                </div>
                {videoPrompts.map((vp: any, idx: number) => (
                  <div key={idx} className="bg-[#12151e] border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-pink-300">{t.sceneLabel} {idx + 1}: {vp.scene}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyVideoPrompt(vp.prompt, idx)}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-pink-600/30 text-slate-200 text-[10px] font-bold flex items-center gap-1"
                        >
                          {copiedVideoPromptIndex === idx ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                          {copiedVideoPromptIndex === idx ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => launchFlowCompanionWindow(vp.prompt)}
                          className="px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-[10px] font-bold flex items-center gap-1"
                        >
                          <Maximize2 size={11} /> Flow
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] font-mono text-slate-300 leading-relaxed">{vp.prompt}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
const ResultPanel = memo(ResultPanelInner);


// ===========================================================================
// COMPONENTS — VideoBuilder (Tab 2)
// ===========================================================================
function VideoBuilderInner({
  t, vbImage, processVbFile, handleVbImageUpload, handleCancelVbVideo,
  setEditTarget, setEditInstruction, setIsEditing, handleDownload,
  setVbImage, setVbPrompts, vbVideoPurpose, setVbVideoPurpose,
  vbGiftZoomEffect, setVbGiftZoomEffect, vbSeamlessLoop, setVbSeamlessLoop,
  vbVideoIdea, setVbVideoIdea, handleVbGeneratePrompt, isVbGenerating, vbError,
  vbPrompts, launchFlowCompanionWindow, handleDownloadPromptsTxt,
  handleCopyVideoPrompt, copiedVbPromptIndex,
}: any) {
  return (
    <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 lg:gap-8 px-4">
      <div className="w-full lg:w-[45%] bg-[#12151e] rounded-2xl border border-slate-800/60 p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-800/60">
          <div className="w-7 h-7 rounded-full bg-pink-500/20 flex items-center justify-center text-pink-400">
            <span className="font-bold text-xs">1</span>
          </div>
          <h2 className="text-base font-bold text-white tracking-wide">{t.vbStep1Title}</h2>
        </div>

        <div className="space-y-2">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{t.finalMasterImg}</label>
          {!vbImage ? (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                if (file) processVbFile(file);
              }}
              className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-pink-500/40 rounded-xl py-6 sm:py-8 cursor-pointer hover:border-pink-400 hover:bg-pink-500/10 transition-all text-center group"
            >
              <ImagePlus size={28} className="text-pink-400 mb-1 group-hover:scale-110 transition-transform" />
              <span className="text-xs sm:text-sm text-slate-200 font-bold px-4">{t.uploadFinalImg}</span>
              <span className="text-[10px] text-pink-400/80 font-medium">{t.pasteHint}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleVbImageUpload} />
            </label>
          ) : (
            <div className="space-y-2.5">
              <div className="relative rounded-xl overflow-hidden border border-slate-700/70 bg-black flex justify-center">
                <img src={vbImage} alt="Master" className="max-h-64 w-auto object-contain" />
                <button
                  type="button"
                  onClick={() => { setVbImage(null); setVbPrompts([]); }}
                  className="absolute top-2 right-2 bg-red-500 hover:bg-red-600 text-white p-1.5 rounded-full shadow-lg"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => { setEditTarget({ type: "vb" }); setEditInstruction(""); setIsEditing(true); }}
                  className="flex-1 py-2 px-3 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Pencil size={13} /> {t.editImgBtn}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(vbImage, "Video_Master_Image")}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Download size={13} /> {t.saveFullResBtn}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setVbVideoPurpose("background")}
            className={`py-2 px-3 rounded-lg text-xs font-bold border transition-all ${
              vbVideoPurpose === "background"
                ? "bg-pink-600/25 border-pink-500/60 text-pink-200"
                : "bg-[#0a0c10] border-slate-800 text-slate-400 hover:border-slate-700"
            }`}
          >
            {t.bgLoopingBtn}
          </button>
          <button
            type="button"
            onClick={() => setVbVideoPurpose("gift_trigger")}
            className={`py-2 px-3 rounded-lg text-xs font-bold border transition-all ${
              vbVideoPurpose === "gift_trigger"
                ? "bg-purple-600/25 border-purple-500/60 text-purple-200"
                : "bg-[#0a0c10] border-slate-800 text-slate-400 hover:border-slate-700"
            }`}
          >
            {t.giftTriggerBtn}
          </button>
        </div>

        {vbVideoPurpose === "gift_trigger" && (
          <label className="flex items-start gap-2 cursor-pointer bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5">
            <input
              type="checkbox"
              checked={vbGiftZoomEffect}
              onChange={(e) => setVbGiftZoomEffect(e.target.checked)}
              className="w-4 h-4 rounded border-slate-600 text-purple-500 bg-[#0a0c10] mt-0.5"
            />
            <span className="text-[11px] text-purple-200 leading-snug">{t.dynamicCameraLabel}</span>
          </label>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={vbSeamlessLoop}
            onChange={(e) => setVbSeamlessLoop(e.target.checked)}
            className="w-4 h-4 rounded border-slate-600 text-pink-500 bg-[#0a0c10]"
          />
          <span className="text-xs text-slate-300">{t.seamlessLoopLabel}</span>
        </label>

        <div className="space-y-2">
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{t.animScenarioLabel}</label>
          <textarea
            value={vbVideoIdea}
            onChange={(e) => setVbVideoIdea(e.target.value)}
            placeholder={t.vbPlaceholder}
            className="w-full bg-[#0a0c10] border border-slate-700/60 text-xs sm:text-sm rounded-xl p-3.5 text-slate-200 focus:outline-none focus:border-pink-500 h-28 resize-none custom-scrollbar"
          />
        </div>

        <div>
          <button
            type="button"
            disabled={!vbImage || isVbGenerating}
            onClick={handleVbGeneratePrompt}
            className={`w-full py-3.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all shadow-xl ${
              !vbImage || isVbGenerating
                ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700"
                : "bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 text-white border border-pink-400/30"
            }`}
          >
            {isVbGenerating ? (
              <><Loader2 size={20} className="animate-spin" /> {t.craftingVideoPrompts}</>
            ) : (
              <><Video size={20} className={vbImage ? "text-pink-200" : ""} /> {t.generateVideoPromptsBtn}</>
            )}
          </button>
          {isVbGenerating && (
            <button
              type="button"
              onClick={handleCancelVbVideo}
              className="mt-2.5 w-full py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border border-red-500/40 text-red-300 bg-red-900/10 hover:bg-red-900/25 transition-colors"
            >
              <X size={16} /> {t.cancelBtn}
            </button>
          )}
        </div>

        {vbError && (
          <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle size={15} className="text-red-400 shrink-0 mt-0.5" />
            <span className="break-words">{vbError}</span>
          </div>
        )}
      </div>

      <div className="w-full lg:w-[55%] bg-[#12151e] rounded-2xl border border-slate-800/60 p-5 sm:p-6 space-y-5 shadow-2xl flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-800/60">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
              <span className="font-bold text-xs">2</span>
            </div>
            <h2 className="text-base font-bold text-white tracking-wide">{t.vbStep2Title}</h2>
          </div>
          {vbPrompts.length > 0 && (
            <button
              type="button"
              onClick={() => handleDownloadPromptsTxt(vbPrompts, "Video_Builder_Prompts")}
              className="px-3 py-1.5 rounded-lg bg-pink-600/20 hover:bg-pink-600/40 text-pink-200 border border-pink-500/30 text-xs font-bold flex items-center gap-1.5"
            >
              <Download size={13} /> {t.downloadAllTxt}
            </button>
          )}
        </div>

        {isVbGenerating ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16 text-pink-300">
            <Loader2 size={34} className="animate-spin" />
            <span className="text-sm font-bold">{t.analyzingCrafting}</span>
          </div>
        ) : vbPrompts.length > 0 ? (
          <div className="space-y-3 overflow-y-auto max-h-[68vh] custom-scrollbar pr-1">
            <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3 text-xs text-emerald-200">
              <strong>{t.successGenerated}</strong> {t.copyPromptsSub}
            </div>
            {vbPrompts.map((vp: any, idx: number) => (
              <div key={idx} className="bg-[#0a0c10] border border-slate-800 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-pink-300">{t.sceneLabel} {idx + 1}: {vp.scene}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyVideoPrompt(vp.prompt, idx)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-pink-600/30 text-slate-200 text-[11px] font-bold flex items-center gap-1"
                    >
                      {copiedVbPromptIndex === idx ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                      {copiedVbPromptIndex === idx ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => launchFlowCompanionWindow(vp.prompt)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-[11px] font-bold flex items-center gap-1"
                    >
                      <Maximize2 size={12} /> Flow
                    </button>
                  </div>
                </div>
                <p className="text-xs font-mono text-slate-300 leading-relaxed">{vp.prompt}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 py-16 text-slate-500">
            <Film size={32} className="opacity-40" />
            <span className="text-sm font-semibold">{t.noResultsYet}</span>
          </div>
        )}
      </div>
    </div>
  );
}
const VideoBuilder = memo(VideoBuilderInner);


// ===========================================================================
// COMPONENTS — Modals (API Key + Test Key, Flow Dock, Smart Object Edit, Zoom, History)
// ===========================================================================
const RESIZE_HANDLES: { dir: string; cls: string; cursor: string }[] = [
  { dir: "nw", cls: "-top-1.5 -left-1.5", cursor: "nwse-resize" },
  { dir: "n",  cls: "-top-1.5 left-1/2 -translate-x-1/2", cursor: "ns-resize" },
  { dir: "ne", cls: "-top-1.5 -right-1.5", cursor: "nesw-resize" },
  { dir: "e",  cls: "top-1/2 -translate-y-1/2 -right-1.5", cursor: "ew-resize" },
  { dir: "se", cls: "-bottom-1.5 -right-1.5", cursor: "nwse-resize" },
  { dir: "s",  cls: "-bottom-1.5 left-1/2 -translate-x-1/2", cursor: "ns-resize" },
  { dir: "sw", cls: "-bottom-1.5 -left-1.5", cursor: "nesw-resize" },
  { dir: "w",  cls: "top-1/2 -translate-y-1/2 -left-1.5", cursor: "ew-resize" },
];

function ModalsInner({
  t, lang = "id", ingredients = [], handleIngredientUpload,
  showFlowDock, setShowFlowDock, activeFlowPrompt, launchFlowCompanionWindow,
  generatedImages, handleDownload, copyTextToClipboard,
  isEditing, editTarget, editInstruction, setEditInstruction,
  isApplyingEdit, cancelEdit, setIsEditing, handleEditSubmit,
  generationError, vbError, vbImage,
  zoomedImage, setZoomedImage, rawOriginalDataUrl, isComparingOriginal, setIsComparingOriginal,
  showHistoryModal, setShowHistoryModal, promptHistory, handleClearAllHistory,
  handleLoadPreset, handleDeleteHistoryItem, copiedHistoryId, setCopiedHistoryId,
  showApiModal, setShowApiModal, apiConfig, setApiConfig, handleResetApiConfig,
  apiKeyStorageBackend = "local",
}: any) {
  const [showKeyText, setShowKeyText] = useState(false);
  const [apiTestState, setApiTestState] = useState<{ status: "idle" | "testing" | "ok" | "error"; message: string }>({ status: "idle", message: "" });
  const apiTestAbortRef = useRef<AbortController | null>(null);

  // Reset hasil tes saat modal ditutup atau key/model teks berubah
  useEffect(() => {
    setApiTestState({ status: "idle", message: "" });
    if (apiTestAbortRef.current) {
      apiTestAbortRef.current.abort();
      apiTestAbortRef.current = null;
    }
  }, [showApiModal, apiConfig.customApiKey, apiConfig.customTextModel]);

  const handleTestApiKey = useCallback(async () => {
    const key = (apiConfig.customApiKey || "").trim();
    if (!key) {
      setApiTestState({ status: "error", message: t.apiTestEmpty });
      return;
    }
    if (apiTestAbortRef.current) apiTestAbortRef.current.abort();
    const controller = new AbortController();
    apiTestAbortRef.current = controller;
    setApiTestState({ status: "testing", message: t.apiTestingBtn });
    try {
      const res = await testGeminiApiKey(key, apiConfig.customTextModel, controller.signal);
      if (controller.signal.aborted) return;
      if (res.ok) {
        setApiTestState({ status: "ok", message: `${t.apiTestSuccess} (${res.model})` });
      } else {
        setApiTestState({ status: "error", message: res.error || "API Key test failed." });
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setApiTestState({ status: "error", message: extractErrorMessage(err) });
      }
    } finally {
      if (apiTestAbortRef.current === controller) apiTestAbortRef.current = null;
    }
  }, [apiConfig.customApiKey, apiConfig.customTextModel, t]);

  // Flow-style Edit Modal state
  const [annotations, setAnnotations] = useState<EditAnnotation[]>([]);
  const [draftBox, setDraftBox] = useState<BoxRect | null>(null);
  const [draftLabel, setDraftLabel] = useState("");
  const [draftMode, setDraftMode] = useState<EditMode>("edit");
  const [draftText, setDraftText] = useState("");
  const [draftRefs, setDraftRefs] = useState<ItemRefImage[]>([]);
  const [activeAnnId, setActiveAnnId] = useState<string | null>(null);
  const [showPopover, setShowPopover] = useState(false);
  const [isDraggingBox, setIsDraggingBox] = useState(false);
  const [detectedObjects, setDetectedObjects] = useState<DetectedObject[]>([]);
  const [isDetectingObjects, setIsDetectingObjects] = useState(false);
  const [isLabelingBox, setIsLabelingBox] = useState(false);
  const [hoveredObjId, setHoveredObjId] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ left: number; top: number; ready: boolean }>({ left: 8, top: 8, ready: false });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgWrapRef = useRef<HTMLDivElement | null>(null);
  const draftFileInputRef = useRef<HTMLInputElement | null>(null);
  const barFileInputRef = useRef<HTMLInputElement | null>(null);
  const detectCacheRef = useRef<Map<string, DetectedObject[]>>(new Map());
  const detectAbortRef = useRef<AbortController | null>(null);
  const labelAbortRef = useRef<AbortController | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const detectedRef = useRef<DetectedObject[]>([]);
  const draftBoxRef = useRef<BoxRect | null>(null);

  useEffect(() => { detectedRef.current = detectedObjects; }, [detectedObjects]);
  useEffect(() => { draftBoxRef.current = draftBox; }, [draftBox]);

  const currentEditImage: string | null = useMemo(() => {
    if (!editTarget) return null;
    if (editTarget.type === "bg") return generatedImages?.[editTarget.index] || null;
    return vbImage || null;
  }, [editTarget, generatedImages, vbImage]);

  const resetDraft = useCallback(() => {
    setDraftBox(null);
    draftBoxRef.current = null;
    setDraftLabel("");
    setDraftMode("edit");
    setDraftText("");
    setDraftRefs([]);
    setActiveAnnId(null);
    setShowPopover(false);
    setIsLabelingBox(false);
    if (labelAbortRef.current) labelAbortRef.current.abort();
  }, []);

  useEffect(() => {
    if (!isEditing) {
      if (dragCleanupRef.current) { dragCleanupRef.current(); dragCleanupRef.current = null; }
      if (detectAbortRef.current) detectAbortRef.current.abort();
      if (labelAbortRef.current) labelAbortRef.current.abort();
      setAnnotations([]);
      resetDraft();
      setHoveredObjId(null);
      return;
    }
    setAnnotations([]);
    resetDraft();
    setHoveredObjId(null);
  }, [isEditing, currentEditImage, resetDraft]);

  // 1× Smart Object Detection (Vision Text API, di-cache per gambar)
  useEffect(() => {
    if (!isEditing || !currentEditImage) return;
    const cfg = snapshotApiConfig();
    if (getEffectiveTextConfig(cfg).isMissingKey) return;
    const cacheKey = `${currentEditImage.length}:${currentEditImage.slice(0, 64)}:${currentEditImage.slice(-64)}`;
    const cached = detectCacheRef.current.get(cacheKey);
    if (cached) {
      setDetectedObjects(cached);
      return;
    }
    const controller = new AbortController();
    detectAbortRef.current = controller;
    setIsDetectingObjects(true);
    setDetectedObjects([]);

    (async () => {
      try {
        const downscaled = await downscaleDataUrlForAnalysis(currentEditImage, 768, 0.82);
        if (controller.signal.aborted) return;
        const { mime, b64Data } = splitDataUrl(downscaled);
        const labelLang = lang === "en" ? "English" : "Indonesian";
        const result = await generateText({
          contents: [{
            role: "user",
            parts: [
              { text: `Detect the most prominent editable objects AND key sub-parts in this image (max 14 items). Include vehicles, people, clothing/shirts, signs/text, furniture, laptops, microphones, walls, decor. Return JSON array where each item has "label" (short 1-3 word name in ${labelLang}) and "box_2d" as [ymin, xmin, ymax, xmax] normalized 0 to 1000.` },
              { inlineData: { mimeType: mime, data: b64Data } },
            ],
          }],
          generationConfig: {
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
            responseSchema: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  label: { type: "STRING" },
                  box_2d: { type: "ARRAY", items: { type: "NUMBER" } },
                },
                required: ["label", "box_2d"],
              },
            },
          },
        }, { signal: controller.signal, config: cfg, thinkingLevel: "low" });
        if (controller.signal.aborted) return;
        const parts = result.candidates?.[0]?.content?.parts || [];
        const rawText = ([...parts].reverse().find((p: any) => p.text && !p.thought) || parts.find((p: any) => p.text))?.text?.trim() || "";
        const parsed = parseJsonSafe(rawText);
        const items: DetectedObject[] = [];
        if (parsed.ok && Array.isArray(parsed.value)) {
          parsed.value.slice(0, 16).forEach((entry: any, i: number) => {
            const b = entry?.box_2d;
            if (!Array.isArray(b) || b.length !== 4) return;
            const [ymin, xmin, ymax, xmax] = b.map(Number);
            if ([ymin, xmin, ymax, xmax].some((n) => !Number.isFinite(n))) return;
            const x = clamp(xmin / 10, 0, 97);
            const y = clamp(ymin / 10, 0, 97);
            const w = clamp((xmax - xmin) / 10, 3, 100 - x);
            const h = clamp((ymax - ymin) / 10, 3, 100 - y);
            const label = String(entry?.label || "").trim().slice(0, 32);
            if (label) items.push({ id: `obj_${i}_${label.replace(/\s+/g, "_")}`, label, box: { x, y, w, h } });
          });
        }
        detectCacheRef.current.set(cacheKey, items);
        setDetectedObjects(items);
      } catch (err: any) {
        if (err?.name !== "AbortError" && err?.name !== "MissingApiKeyError") {
          console.warn("Object detection skipped:", err);
        }
      } finally {
        if (!controller.signal.aborted) setIsDetectingObjects(false);
      }
    })();

    return () => { controller.abort(); };
  }, [isEditing, currentEditImage, lang]);

  const autoDetectLabelForBox = useCallback(async (box: BoxRect, forceVision = false) => {
    if (!currentEditImage) return;
    if (!forceVision) {
      const reused = findBestDetectedLabel(box, detectedRef.current);
      if (reused) {
        setDraftLabel(reused);
        return;
      }
    }
    const cfg = snapshotApiConfig();
    if (getEffectiveTextConfig(cfg).isMissingKey) return;
    if (labelAbortRef.current) labelAbortRef.current.abort();
    const controller = new AbortController();
    labelAbortRef.current = controller;
    setIsLabelingBox(true);
    try {
      const cropped = await cropBoxFromDataUrl(currentEditImage, box, 420);
      if (controller.signal.aborted) return;
      const { mime, b64Data } = splitDataUrl(cropped);
      const labelLang = lang === "en" ? "English" : "Indonesian";
      const result = await generateText({
        contents: [{
          role: "user",
          parts: [
            { text: `Identify the main object, person part, or area inside this cropped image in 1 to 3 concise words in ${labelLang}. Reply with ONLY the name, no punctuation or sentence.` },
            { inlineData: { mimeType: mime, data: b64Data } },
          ],
        }],
      }, { signal: controller.signal, config: cfg, thinkingLevel: "minimal" });
      if (controller.signal.aborted) return;
      const parts = result.candidates?.[0]?.content?.parts || [];
      const labelText = ([...parts].reverse().find((p: any) => p.text && !p.thought) || parts.find((p: any) => p.text))?.text?.trim().replace(/["'.]/g, "").slice(0, 32) || "";
      if (labelText) setDraftLabel(labelText);
    } catch (err: any) {
      if (err?.name !== "AbortError" && err?.name !== "MissingApiKeyError") {
        console.warn("Box label fallback:", err);
      }
    } finally {
      if (!controller.signal.aborted) setIsLabelingBox(false);
    }
  }, [currentEditImage, lang]);

  const recalcPopoverPosition = useCallback(() => {
    if (!draftBox || !showPopover || !stageRef.current || !imgWrapRef.current) return;
    const stageRect = stageRef.current.getBoundingClientRect();
    const imgRect = imgWrapRef.current.getBoundingClientRect();
    const popW = Math.min(310, Math.max(250, stageRect.width - 16));
    const popH = 260;

    const boxLeft = (imgRect.left - stageRect.left) + (draftBox.x / 100) * imgRect.width;
    const boxTop = (imgRect.top - stageRect.top) + (draftBox.y / 100) * imgRect.height;
    const boxW = (draftBox.w / 100) * imgRect.width;
    const boxH = (draftBox.h / 100) * imgRect.height;

    let left = boxLeft + boxW / 2 - popW / 2;
    left = clamp(left, 8, Math.max(8, stageRect.width - popW - 8));

    let top = boxTop + boxH + 10;
    if (top + popH > stageRect.height - 8) {
      top = Math.max(8, boxTop - popH - 10);
    }
    if (top + popH > stageRect.height - 8 && stageRect.width > imgRect.width + popW + 24) {
      const spaceRight = stageRect.right - imgRect.right;
      if (spaceRight > popW + 16) {
        left = (imgRect.right - stageRect.left) + 12;
      } else {
        left = Math.max(8, (imgRect.left - stageRect.left) - popW - 12);
      }
      top = clamp(boxTop, 8, Math.max(8, stageRect.height - popH - 8));
    }
    setPopoverCoords({ left, top, ready: true });
  }, [draftBox, showPopover]);

  useEffect(() => {
    if (!showPopover || !draftBox) {
      setPopoverCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    recalcPopoverPosition();
    const onResize = () => recalcPopoverPosition();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [showPopover, draftBox, recalcPopoverPosition]);

  const popoverTagItems = useMemo(() => {
    const main = (ingredients || []).map((i: IngredientItem) => ({
      id: i.id,
      tag: sanitizeTagValue(i.tag),
      url: i.url,
      base64: i.base64,
      role: getRoleShortLabel(i.role, lang),
    }));
    const local = draftRefs.map((r) => ({
      id: r.id,
      tag: sanitizeTagValue(r.tag),
      url: r.base64,
      base64: r.base64,
      role: lang === "en" ? "Item ref" : "Ref item",
    }));
    return [...main, ...local];
  }, [ingredients, draftRefs, lang]);

  const mainTagItems = useMemo(() => (
    (ingredients || []).map((i: IngredientItem) => ({
      id: i.id,
      tag: sanitizeTagValue(i.tag),
      url: i.url,
      base64: i.base64,
      role: getRoleShortLabel(i.role, lang),
    }))
  ), [ingredients, lang]);

  const referencedInEdit = useMemo(() => {
    const texts = [editInstruction || "", draftText || "", ...annotations.map((a) => a.text || "")];
    return findReferencedMainIngredients(texts, ingredients || []);
  }, [editInstruction, draftText, annotations, ingredients]);

  const insertTagIntoInstruction = useCallback((tag: string) => {
    const clean = sanitizeTagValue(tag);
    if (!clean) return;
    setEditInstruction((prev: string) => {
      const sep = prev && !prev.endsWith(" ") ? " " : "";
      return `${prev}${sep}@${clean} `;
    });
  }, [setEditInstruction]);

  const insertTagIntoDraft = useCallback((tag: string) => {
    const clean = sanitizeTagValue(tag);
    if (!clean) return;
    setDraftText((prev) => {
      const sep = prev && !prev.endsWith(" ") ? " " : "";
      return `${prev}${sep}@${clean} `;
    });
  }, []);

  const handleDraftRefUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = Array.from(input.files || []).filter((f) => f.type.startsWith("image/"));
    input.value = "";
    if (files.length === 0) return;
    const remaining = MAX_ITEM_REFS - draftRefs.length;
    if (remaining <= 0) return;
    const picked = files.slice(0, remaining);
    const added: ItemRefImage[] = [];
    for (const file of picked) {
      if (!isFileSizeOk(file)) continue;
      let b64 = "";
      try { b64 = await compressImageFile(file, 1024, 0.88); }
      catch { b64 = await fileToDataUrl(file); }
      const nextList = [...draftRefs, ...added];
      const tag = getNextIngredientTag(nextList, "item");
      added.push({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, tag, base64: b64 });
    }
    if (added.length > 0) setDraftRefs((prev) => [...prev, ...added].slice(0, MAX_ITEM_REFS));
  }, [draftRefs]);

  const selectDetectedObject = useCallback((obj: DetectedObject) => {
    setActiveAnnId(null);
    setDraftBox({ ...obj.box });
    draftBoxRef.current = { ...obj.box };
    setDraftLabel(obj.label);
    setDraftMode("edit");
    setDraftText("");
    setDraftRefs([]);
    setHoveredObjId(null);
    setShowPopover(true);
  }, []);

  const editCommittedAnnotation = useCallback((ann: EditAnnotation) => {
    setActiveAnnId(ann.id);
    setDraftBox({ ...ann.box });
    draftBoxRef.current = { ...ann.box };
    setDraftLabel(ann.label);
    setDraftMode(ann.mode);
    setDraftText(ann.text);
    setDraftRefs(ann.itemRefs ? [...ann.itemRefs] : []);
    setShowPopover(true);
  }, []);

  const commitDraftAnnotation = useCallback(() => {
    const box = draftBoxRef.current || draftBox;
    if (!box) return;
    const canCommit = draftMode === "remove" || !!draftText.trim() || draftRefs.length > 0;
    if (!canCommit) return;

    const entry: EditAnnotation = {
      id: activeAnnId || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      box: { ...box },
      label: draftLabel.trim(),
      mode: draftMode,
      text: draftText.trim(),
      itemRefs: [...draftRefs],
    };

    setAnnotations((prev) => {
      if (activeAnnId) return prev.map((a) => (a.id === activeAnnId ? entry : a));
      return [...prev, entry];
    });
    resetDraft();
  }, [draftBox, draftMode, draftText, draftRefs, draftLabel, activeAnnId, resetDraft]);

  const removeAnnotation = useCallback((id: string) => {
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    if (activeAnnId === id) resetDraft();
  }, [activeAnnId, resetDraft]);

  const handleApplyAllEdits = useCallback(() => {
    let finalAnnotations = [...annotations];
    if (draftBox && (draftMode === "remove" || draftText.trim() || draftRefs.length > 0)) {
      const draftEntry: EditAnnotation = {
        id: activeAnnId || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        box: { ...draftBox },
        label: draftLabel.trim(),
        mode: draftMode,
        text: draftText.trim(),
        itemRefs: [...draftRefs],
      };
      if (activeAnnId) {
        finalAnnotations = finalAnnotations.map((a) => (a.id === activeAnnId ? draftEntry : a));
      } else {
        finalAnnotations.push(draftEntry);
      }
      setAnnotations(finalAnnotations);
      resetDraft();
    }
    if (finalAnnotations.length === 0 && !editInstruction.trim()) return;
    handleEditSubmit({ instruction: editInstruction, annotations: finalAnnotations });
  }, [annotations, draftBox, draftMode, draftText, draftRefs, draftLabel, activeAnnId, editInstruction, handleEditSubmit, resetDraft]);

  const pointToPercent = useCallback((clientX: number, clientY: number) => {
    if (!imgWrapRef.current) return { px: 0, py: 0 };
    const r = imgWrapRef.current.getBoundingClientRect();
    const px = clamp(((clientX - r.left) / Math.max(1, r.width)) * 100, 0, 100);
    const py = clamp(((clientY - r.top) / Math.max(1, r.height)) * 100, 0, 100);
    return { px, py };
  }, []);

  const handleDrawPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (isApplyingEdit) return;
    if ((e.target as HTMLElement).closest("[data-popover], [data-handle], [data-chip], [data-move-box]")) return;
    e.preventDefault();
    if (dragCleanupRef.current) dragCleanupRef.current();

    const start = pointToPercent(e.clientX, e.clientY);
    let moved = false;
    let latestBox: BoxRect | null = null;
    setActiveAnnId(null);
    setDraftLabel("");
    setDraftMode("edit");
    setDraftText("");
    setDraftRefs([]);
    setShowPopover(false);
    setIsDraggingBox(true);
    setHoveredObjId(null);

    const onMove = (ev: PointerEvent) => {
      const cur = pointToPercent(ev.clientX, ev.clientY);
      const dx = Math.abs(cur.px - start.px);
      const dy = Math.abs(cur.py - start.py);
      if (dx >= 1.5 || dy >= 1.5) {
        moved = true;
        const x = Math.min(start.px, cur.px);
        const y = Math.min(start.py, cur.py);
        const w = Math.max(2, Math.abs(cur.px - start.px));
        const h = Math.max(2, Math.abs(cur.py - start.py));
        latestBox = { x, y, w: Math.min(w, 100 - x), h: Math.min(h, 100 - y) };
        draftBoxRef.current = latestBox;
        setDraftBox(latestBox);
      }
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dragCleanupRef.current = null;
    };

    const onUp = () => {
      cleanup();
      setIsDraggingBox(false);
      if (moved && latestBox && latestBox.w >= 3 && latestBox.h >= 3) {
        draftBoxRef.current = latestBox;
        setDraftBox({ ...latestBox });
        setShowPopover(true);
        autoDetectLabelForBox(latestBox, false);
      } else {
        const hit = findDetectedAtPoint(start.px, start.py, detectedRef.current);
        if (hit) {
          selectDetectedObject(hit);
        } else {
          const defSize = 24;
          const x = clamp(start.px - defSize / 2, 0, 100 - defSize);
          const y = clamp(start.py - defSize / 2, 0, 100 - defSize);
          const box = { x, y, w: defSize, h: defSize };
          draftBoxRef.current = box;
          setDraftBox(box);
          setShowPopover(true);
          autoDetectLabelForBox(box, false);
        }
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, [isApplyingEdit, pointToPercent, autoDetectLabelForBox, selectDetectedObject]);

  const handleMoveBoxPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (isApplyingEdit || !draftBoxRef.current) return;
    if ((e.target as HTMLElement).closest("[data-handle]")) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragCleanupRef.current) dragCleanupRef.current();

    const start = pointToPercent(e.clientX, e.clientY);
    const initial = { ...draftBoxRef.current };
    setShowPopover(false);
    setIsDraggingBox(true);

    const onMove = (ev: PointerEvent) => {
      const cur = pointToPercent(ev.clientX, ev.clientY);
      const nx = clamp(initial.x + (cur.px - start.px), 0, 100 - initial.w);
      const ny = clamp(initial.y + (cur.py - start.py), 0, 100 - initial.h);
      const nextBox = { ...initial, x: nx, y: ny };
      draftBoxRef.current = nextBox;
      setDraftBox(nextBox);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dragCleanupRef.current = null;
    };

    const onUp = () => {
      cleanup();
      setIsDraggingBox(false);
      setShowPopover(true);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, [isApplyingEdit, pointToPercent]);

  const handleResizePointerDown = useCallback((dir: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (isApplyingEdit || !draftBoxRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragCleanupRef.current) dragCleanupRef.current();

    const start = pointToPercent(e.clientX, e.clientY);
    const init = { ...draftBoxRef.current };
    const MIN = 3;
    setShowPopover(false);
    setIsDraggingBox(true);

    const onMove = (ev: PointerEvent) => {
      const cur = pointToPercent(ev.clientX, ev.clientY);
      const dx = cur.px - start.px;
      const dy = cur.py - start.py;
      let { x, y, w, h } = init;
      if (dir.includes("e")) w = clamp(init.w + dx, MIN, 100 - init.x);
      if (dir.includes("s")) h = clamp(init.h + dy, MIN, 100 - init.y);
      if (dir.includes("w")) {
        const right = init.x + init.w;
        x = clamp(init.x + dx, 0, right - MIN);
        w = right - x;
      }
      if (dir.includes("n")) {
        const bottom = init.y + init.h;
        y = clamp(init.y + dy, 0, bottom - MIN);
        h = bottom - y;
      }
      const nextBox = { x, y, w, h };
      draftBoxRef.current = nextBox;
      setDraftBox(nextBox);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dragCleanupRef.current = null;
    };

    const onUp = () => {
      cleanup();
      setIsDraggingBox(false);
      setShowPopover(true);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, [isApplyingEdit, pointToPercent]);

  const handleStageHoverMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingBox || showPopover || draftBox || e.pointerType === "touch") return;
    const { px, py } = pointToPercent(e.clientX, e.clientY);
    const hit = findDetectedAtPoint(px, py, detectedRef.current);
    setHoveredObjId(hit ? hit.id : null);
  }, [isDraggingBox, showPopover, draftBox, pointToPercent]);

  const hoveredObj = useMemo(
    () => detectedObjects.find((o) => o.id === hoveredObjId) || null,
    [detectedObjects, hoveredObjId]
  );

  const totalPendingChanges = annotations.length + (draftBox && (draftMode === "remove" || draftText.trim() || draftRefs.length > 0) && !activeAnnId ? 1 : 0);
  const canSubmitEdit = !isApplyingEdit && (totalPendingChanges > 0 || !!editInstruction.trim());
  const draftCanConfirm = draftMode === "remove" || !!draftText.trim() || draftRefs.length > 0;

  return (
    <>
      {/* 1. API KEY & MODEL SETTINGS MODAL */}
      {showApiModal && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowApiModal(false)}>
          <div className="bg-[#12151e] border border-slate-700/80 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-800 bg-[#161a24] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Settings size={18} className="text-amber-400" />
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {IS_STANDALONE_BYOK ? t.apiModalTitleStandalone : t.apiModalTitle}
                </h3>
              </div>
              <button type="button" onClick={() => setShowApiModal(false)} className="text-slate-400 hover:text-white p-1">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
              <p className="text-xs text-slate-400 leading-relaxed">
                {IS_STANDALONE_BYOK ? t.apiModalSubStandalone : t.apiModalSub}
              </p>

              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>{IS_STANDALONE_BYOK ? t.apiKeyLabelStandalone : t.apiKeyLabel}</span>
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 normal-case font-semibold shrink-0">
                    {t.apiGetKeyLink} <ExternalLink size={10} />
                  </a>
                </label>
                <div className="flex gap-2">
                  <input
                    type={showKeyText ? "text" : "password"}
                    value={apiConfig.customApiKey}
                    onChange={(e) => setApiConfig((prev: ApiRuntimeConfig) => ({ ...prev, customApiKey: e.target.value }))}
                    placeholder={IS_STANDALONE_BYOK ? t.apiKeyPlaceholderStandalone : t.apiKeyPlaceholder}
                    className="flex-1 bg-[#0a0c10] border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-500 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeyText(!showKeyText)}
                    className="px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-bold shrink-0"
                  >
                    {showKeyText ? "Hide" : "Show"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!apiConfig.rememberApiKey}
                      onChange={(e) => setApiConfig((prev: ApiRuntimeConfig) => ({ ...prev, rememberApiKey: e.target.checked }))}
                      className="w-4 h-4 rounded border-slate-600 text-amber-500 bg-[#0a0c10]"
                    />
                    <span className="text-[11px] text-slate-400">
                      {isCapacitorNative() ? t.apiRememberKeyLabelApk : t.apiRememberKeyLabel}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={handleTestApiKey}
                    disabled={apiTestState.status === "testing" || !(apiConfig.customApiKey || "").trim()}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-colors shrink-0 ${
                      apiTestState.status === "testing" || !(apiConfig.customApiKey || "").trim()
                        ? "bg-slate-800 text-slate-500 border-slate-700 cursor-not-allowed"
                        : "bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border-indigo-500/40"
                    }`}
                  >
                    {apiTestState.status === "testing" ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
                    {apiTestState.status === "testing" ? t.apiTestingBtn : t.apiTestBtn}
                  </button>
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <ShieldCheck size={12} className={apiKeyStorageBackend === "secure" ? "text-emerald-400" : "text-slate-500"} />
                  <span>{apiKeyStorageBackend === "secure" ? t.apiStorageSecure : t.apiStorageLocal}</span>
                </div>

                {apiTestState.status === "ok" && (
                  <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-2.5 text-[11px] text-emerald-200 flex items-start gap-2">
                    <Check size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                    <span>{apiTestState.message}</span>
                  </div>
                )}
                {apiTestState.status === "error" && (
                  <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-2.5 text-[11px] text-red-200 flex items-start gap-2">
                    <AlertTriangle size={14} className="text-red-400 shrink-0 mt-0.5" />
                    <span className="break-words">{apiTestState.message}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">{t.apiTextModelLabel}</label>
                <select
                  value={apiConfig.customTextModel}
                  onChange={(e) => setApiConfig((prev: ApiRuntimeConfig) => ({ ...prev, customTextModel: e.target.value }))}
                  className="w-full bg-[#0a0c10] border border-slate-700 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  {CUSTOM_TEXT_MODELS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">{t.apiImageModelLabel}</label>
                <select
                  value={apiConfig.customImageModel}
                  onChange={(e) => setApiConfig((prev: ApiRuntimeConfig) => ({ ...prev, customImageModel: e.target.value }))}
                  className="w-full bg-[#0a0c10] border border-slate-700 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  {AVAILABLE_IMAGE_MODELS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>

              <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 text-[11px] text-amber-200/90 leading-relaxed">
                {IS_STANDALONE_BYOK ? t.apiFreeTierHintStandalone : t.apiFreeTierHint}
              </div>

              <div className="bg-[#0a0c10] border border-slate-800 rounded-xl p-3 text-[11px] space-y-1">
                <div className="font-bold text-slate-400 uppercase text-[10px] tracking-wider">{t.apiActiveStatusLabel}</div>
                <div className="text-slate-300 font-mono">
                  Text/Vision: <strong className="text-indigo-300">{getEffectiveTextConfig(apiConfig).model}</strong>{" "}
                  ({getEffectiveTextConfig(apiConfig).isMissingKey ? "Missing Key" : getEffectiveTextConfig(apiConfig).isCustom ? "Custom Key" : "Default Canvas"})
                </div>
                <div className="text-slate-300 font-mono">
                  Image: <strong className="text-emerald-300">{getEffectiveImageConfig(apiConfig).model}</strong>{" "}
                  ({getEffectiveImageConfig(apiConfig).isMissingKey ? "Missing Key" : getEffectiveImageConfig(apiConfig).isCustom ? "Custom Key" : "Default Canvas"})
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-slate-800 bg-[#161a24] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResetApiConfig}
                className="px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-red-300 hover:bg-red-500/10 border border-slate-700 flex items-center gap-1.5"
              >
                <RotateCcw size={13} /> {IS_STANDALONE_BYOK ? t.apiResetDefaultBtnStandalone : t.apiResetDefaultBtn}
              </button>
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950"
              >
                {t.apiSaveBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. GOOGLE FLOW COMPANION DOCK MODAL */}
      {showFlowDock && (
        <div className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowFlowDock(false)}>
          <div className="bg-[#12151e] border border-emerald-500/40 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-800 bg-[#161a24] flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-emerald-300 flex items-center gap-2">
                <Layers size={18} /> {t.flowDockTitle}
              </h3>
              <button type="button" onClick={() => setShowFlowDock(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">{t.flowDockSub}</p>
              {activeFlowPrompt && (
                <div className="bg-[#0a0c10] border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Active Prompt</span>
                    <button
                      type="button"
                      onClick={() => copyTextToClipboard(activeFlowPrompt)}
                      className="text-[10px] px-2 py-0.5 rounded bg-emerald-600/20 text-emerald-300 font-bold flex items-center gap-1"
                    >
                      <Copy size={11} /> Copy
                    </button>
                  </div>
                  <p className="text-[11px] font-mono text-slate-300 max-h-28 overflow-y-auto custom-scrollbar">{activeFlowPrompt}</p>
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => launchFlowCompanionWindow(activeFlowPrompt)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Maximize2 size={15} /> {t.launchFloatingFlow}
                </button>
                <a
                  href={FLOW_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-2 border border-slate-700"
                >
                  <ExternalLink size={14} /> {t.openNewTabFlow}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. FLOW-STYLE SMART OBJECT / HIGHLIGHT-TO-EDIT MODAL */}
      {isEditing && currentEditImage && (
        <div
          className="fixed inset-0 z-[105] bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
          onClick={() => { if (!isApplyingEdit) setIsEditing(false); }}
        >
          <div
            className="bg-[#12151e] border border-cyan-500/30 rounded-2xl w-full max-w-4xl max-h-[95vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-800 bg-[#161a24] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Pencil size={16} className="text-cyan-400 shrink-0" />
                <h3 className="text-xs sm:text-sm font-bold text-white truncate">{t.editModalTitle}</h3>
                {isDetectingObjects && (
                  <span className="text-[10px] text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                    <Loader2 size={10} className="animate-spin" /> {lang === "en" ? "Scanning objects..." : "Memindai objek..."}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => { if (!isApplyingEdit) setIsEditing(false); }}
                disabled={isApplyingEdit}
                className="text-slate-400 hover:text-white disabled:opacity-40 p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-4 py-2 text-[10px] sm:text-[11px] text-slate-400 bg-[#0d1017] border-b border-slate-800/80">
              {lang === "en"
                ? "Click a detected object or drag a free-form box of any size on the image (resize with 8 handles or drag to move). Stack multiple edits, then click Apply."
                : "Klik objek terdeteksi atau tarik kotak ukuran bebas di atas gambar (ubah ukuran dgn 8 titik atau geser kotak). Bisa tumpuk beberapa area sekaligus, lalu klik Terapkan."}
            </div>

            {/* Interactive Stage */}
            <div
              ref={stageRef}
              className="relative flex-1 bg-[#07090d] flex items-center justify-center p-3 overflow-hidden min-h-[280px] max-h-[62vh]"
            >
              <div
                ref={imgWrapRef}
                onPointerDown={handleDrawPointerDown}
                onPointerMove={handleStageHoverMove}
                onPointerLeave={() => setHoveredObjId(null)}
                className="relative inline-block select-none touch-none cursor-crosshair leading-none"
              >
                <img
                  src={currentEditImage}
                  alt="Edit target"
                  draggable={false}
                  className="block max-w-full max-h-[56vh] w-auto h-auto rounded-lg pointer-events-none select-none"
                />

                {hoveredObj && !draftBox && (
                  <div
                    className="absolute pointer-events-none rounded-md border-2 border-white/80 bg-white/15 shadow-[0_0_20px_rgba(255,255,255,0.35)] flex items-center justify-center transition-all duration-100"
                    style={{
                      left: `${hoveredObj.box.x}%`,
                      top: `${hoveredObj.box.y}%`,
                      width: `${hoveredObj.box.w}%`,
                      height: `${hoveredObj.box.h}%`,
                    }}
                  >
                    <span className="px-2.5 py-1 rounded-lg bg-[#0d1017]/90 text-white text-[11px] font-bold shadow-lg border border-white/25 whitespace-nowrap">
                      {hoveredObj.label}
                    </span>
                  </div>
                )}

                {annotations.map((ann, idx) => {
                  const color = ANNOTATION_COLORS[idx % ANNOTATION_COLORS.length];
                  const isEditingThis = activeAnnId === ann.id;
                  if (isEditingThis) return null;
                  const shortDesc = ann.mode === "remove"
                    ? (lang === "en" ? "Remove" : "Hapus")
                    : ann.text
                      ? ann.text.slice(0, 22) + (ann.text.length > 22 ? "…" : "")
                      : `${ann.itemRefs.length} img`;
                  return (
                    <React.Fragment key={ann.id}>
                      <div
                        className="absolute pointer-events-none rounded-md border-2"
                        style={{
                          left: `${ann.box.x}%`,
                          top: `${ann.box.y}%`,
                          width: `${ann.box.w}%`,
                          height: `${ann.box.h}%`,
                          borderColor: color,
                          backgroundColor: `${color}1f`,
                        }}
                      />
                      <div
                        data-chip
                        onClick={(e) => { e.stopPropagation(); editCommittedAnnotation(ann); }}
                        className="absolute z-20 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0f131c]/95 border text-[10px] font-bold text-white shadow-xl cursor-pointer hover:scale-[1.03] transition-transform max-w-[190px]"
                        style={{
                          left: `${clamp(ann.box.x, 1, 72)}%`,
                          top: `${clamp(ann.box.y + ann.box.h - 2, 1, 90)}%`,
                          borderColor: color,
                        }}
                      >
                        <span className="w-4 h-4 rounded-full text-[9px] text-slate-950 font-extrabold flex items-center justify-center shrink-0" style={{ backgroundColor: color }}>
                          {idx + 1}
                        </span>
                        <span className="truncate">{ann.label ? `${ann.label}: ` : ""}{shortDesc}</span>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); removeAnnotation(ann.id); }}
                          className="text-slate-400 hover:text-red-400 shrink-0"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    </React.Fragment>
                  );
                })}

                {draftBox && (
                  <div
                    data-move-box
                    onPointerDown={handleMoveBoxPointerDown}
                    className="absolute z-30 rounded-md border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.38)] bg-cyan-400/10 cursor-move"
                    style={{
                      left: `${draftBox.x}%`,
                      top: `${draftBox.y}%`,
                      width: `${draftBox.w}%`,
                      height: `${draftBox.h}%`,
                    }}
                  >
                    <span className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-black/85 border border-white/25 text-[9px] font-mono text-white whitespace-nowrap pointer-events-none">
                      {Math.round(draftBox.w)}×{Math.round(draftBox.h)}%
                    </span>
                    {RESIZE_HANDLES.map((h) => (
                      <div
                        key={h.dir}
                        data-handle
                        onPointerDown={(e) => handleResizePointerDown(h.dir, e)}
                        className={`absolute w-3.5 h-3.5 bg-white border-2 border-cyan-500 rounded-sm shadow-md ${h.cls}`}
                        style={{ cursor: h.cursor }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {draftBox && showPopover && popoverCoords.ready && (
                <div
                  data-popover
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute z-40 w-[300px] max-w-[calc(100%-16px)] space-y-2"
                  style={{ left: popoverCoords.left, top: popoverCoords.top }}
                >
                  <div className="inline-flex items-center gap-1 bg-[#161a24]/95 backdrop-blur-md p-1 rounded-full border border-slate-700/80 shadow-2xl">
                    <button
                      type="button"
                      onClick={() => setDraftMode("edit")}
                      className={`p-2 rounded-full transition-all ${draftMode === "edit" ? "bg-white text-slate-950 shadow" : "text-slate-300 hover:bg-slate-700"}`}
                      title={lang === "en" ? "Edit / Replace" : "Edit / Ganti"}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftMode("style")}
                      className={`p-2 rounded-full transition-all ${draftMode === "style" ? "bg-purple-400 text-slate-950 shadow" : "text-slate-300 hover:bg-slate-700"}`}
                      title={lang === "en" ? "Restyle / Recolor" : "Ubah Gaya / Warna"}
                    >
                      <Palette size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftMode("remove")}
                      className={`p-2 rounded-full transition-all ${draftMode === "remove" ? "bg-red-500 text-white shadow" : "text-slate-300 hover:bg-slate-700"}`}
                      title={lang === "en" ? "Remove Object" : "Hapus Objek"}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="bg-[#161a24]/95 backdrop-blur-md border border-slate-600/80 rounded-2xl p-3 shadow-2xl space-y-2">
                    <div className="flex items-center gap-1.5 bg-[#0a0c10] border border-slate-700/70 rounded-xl px-2.5 py-1.5">
                      <Tag size={12} className="text-cyan-400 shrink-0" />
                      <input
                        type="text"
                        value={draftLabel}
                        onChange={(e) => setDraftLabel(e.target.value)}
                        placeholder={isLabelingBox ? (lang === "en" ? "Detecting..." : "Mendeteksi...") : (lang === "en" ? "Object label..." : "Label objek...")}
                        className="flex-1 bg-transparent text-[11px] font-bold text-cyan-200 focus:outline-none min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => draftBox && autoDetectLabelForBox(draftBox, true)}
                        disabled={isLabelingBox}
                        className="text-slate-400 hover:text-cyan-300 disabled:opacity-50 p-0.5"
                        title={lang === "en" ? "Re-detect object" : "Deteksi ulang objek"}
                      >
                        {isLabelingBox ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(ingredients || []).map((ing: IngredientItem) => (
                        <button
                          key={ing.id}
                          type="button"
                          onClick={() => insertTagIntoDraft(ing.tag)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[#0a0c10] hover:bg-indigo-600/25 border border-slate-700 text-[10px] font-mono text-indigo-300 transition-colors"
                        >
                          <img src={ing.url} alt={ing.tag} className="w-3.5 h-3.5 rounded object-cover" />
                          @{sanitizeTagValue(ing.tag)}
                        </button>
                      ))}
                      {draftRefs.map((ref) => (
                        <span key={ref.id} className="inline-flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-[10px] font-mono text-emerald-200">
                          <img src={ref.base64} alt={ref.tag} className="w-3.5 h-3.5 rounded object-cover" />
                          @{ref.tag}
                          <button
                            type="button"
                            onClick={() => setDraftRefs((prev) => prev.filter((r) => r.id !== ref.id))}
                            className="text-slate-400 hover:text-red-400"
                          >
                            <X size={10} />
                          </button>
                        </span>
                      ))}
                      {draftRefs.length < MAX_ITEM_REFS && (
                        <>
                          <button
                            type="button"
                            onClick={() => draftFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 text-[10px] font-bold text-cyan-200 transition-colors"
                            title={lang === "en" ? "Upload replacement/reference image for this item" : "Unggah gambar pengganti/referensi untuk item ini"}
                          >
                            <Upload size={10} /> {lang === "en" ? "Upload" : "Unggah"}
                          </button>
                          <input
                            ref={draftFileInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={handleDraftRefUpload}
                          />
                        </>
                      )}
                    </div>

                    <div className="relative flex items-start gap-1">
                      <TagTextarea
                        autoFocus
                        value={draftText}
                        onChange={setDraftText}
                        ingredients={popoverTagItems}
                        dropdownPosition="above"
                        onSubmitShortcut={() => { if (draftCanConfirm) commitDraftAnnotation(); }}
                        placeholder={
                          draftMode === "remove"
                            ? (lang === "en" ? "Optional note (e.g., fill with wall)..." : "Catatan opsional (misal: isi dgn tembok)...")
                            : draftLabel
                              ? (lang === "en" ? `Describe changes for ${draftLabel}...` : `Deskripsikan perubahan untuk ${draftLabel}...`)
                              : (lang === "en" ? "Describe changes for this area..." : "Deskripsikan perubahan di area ini...")
                        }
                        className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none resize-none h-14 pr-5 custom-scrollbar"
                      />
                      <button
                        type="button"
                        onClick={resetDraft}
                        className="text-slate-500 hover:text-white p-0.5 shrink-0"
                        title={t.cancelModalBtn}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        {draftMode === "remove" ? "REMOVE AREA" : draftMode === "style" ? "RESTYLE AREA" : "EDIT AREA"} • {Math.round(draftBox.w)}×{Math.round(draftBox.h)}%
                      </span>
                      <button
                        type="button"
                        disabled={!draftCanConfirm}
                        onClick={commitDraftAnnotation}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                          draftCanConfirm
                            ? "bg-white hover:bg-cyan-200 text-slate-950 shadow-lg"
                            : "bg-slate-800 text-slate-600 cursor-not-allowed"
                        }`}
                        title={lang === "en" ? "Add change" : "Tambahkan perubahan"}
                      >
                        <Check size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {detectedObjects.length > 0 && (
              <div className="px-4 py-2 bg-[#0d1017] border-t border-slate-800/70 flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0 mr-1">
                  {lang === "en" ? "Detected:" : "Terdeteksi:"}
                </span>
                {detectedObjects.map((obj) => (
                  <button
                    key={obj.id}
                    type="button"
                    onMouseEnter={() => setHoveredObjId(obj.id)}
                    onMouseLeave={() => setHoveredObjId(null)}
                    onClick={() => selectDetectedObject(obj)}
                    className="px-2.5 py-1 rounded-full bg-[#161a24] hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-500/50 text-[10px] font-semibold text-slate-200 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {obj.label}
                  </button>
                ))}
              </div>
            )}

            <div className="p-3.5 sm:p-4 bg-[#161a24] border-t border-slate-800 space-y-2.5">
              {annotations.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {annotations.map((ann, idx) => {
                    const color = ANNOTATION_COLORS[idx % ANNOTATION_COLORS.length];
                    return (
                      <div
                        key={ann.id}
                        className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full bg-[#0a0c10] border text-[11px] text-slate-200"
                        style={{ borderColor: `${color}80` }}
                      >
                        <span className="w-4 h-4 rounded-full text-[9px] text-slate-950 font-extrabold flex items-center justify-center" style={{ backgroundColor: color }}>
                          {idx + 1}
                        </span>
                        <button type="button" onClick={() => editCommittedAnnotation(ann)} className="truncate max-w-[180px] hover:text-cyan-300">
                          {ann.label ? `${ann.label}: ` : ""}{ann.mode === "remove" ? (lang === "en" ? "Remove" : "Hapus") : ann.text || `${ann.itemRefs.length} img`}
                        </button>
                        {ann.itemRefs.length > 0 && (
                          <span className="text-[9px] font-mono text-emerald-300 bg-emerald-500/15 px-1 rounded">
                            +{ann.itemRefs.length} img
                          </span>
                        )}
                        <button type="button" onClick={() => removeAnnotation(ann.id)} className="text-slate-500 hover:text-red-400">
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {mainTagItems.map((ing: any) => (
                  <button
                    key={ing.id}
                    type="button"
                    onClick={() => insertTagIntoInstruction(ing.tag)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-mono transition-colors ${
                      referencedInEdit.some((r) => r.id === ing.id)
                        ? "bg-indigo-600/30 border-indigo-400 text-indigo-200"
                        : "bg-[#0a0c10] border-slate-700 text-slate-300 hover:border-indigo-500/50"
                    }`}
                  >
                    {ing.url && <img src={ing.url} alt={ing.tag} className="w-3.5 h-3.5 rounded object-cover" />}
                    @{ing.tag}
                  </button>
                ))}
                {(ingredients || []).length < MAX_INGREDIENTS && handleIngredientUpload && (
                  <>
                    <button
                      type="button"
                      onClick={() => barFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/40 text-[10px] font-bold text-emerald-300"
                    >
                      <Plus size={11} /> {lang === "en" ? "Ingredient" : "Bahan"}
                    </button>
                    <input ref={barFileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleIngredientUpload} />
                  </>
                )}
              </div>

              <TagTextarea
                value={editInstruction}
                onChange={setEditInstruction}
                ingredients={mainTagItems}
                dropdownPosition="above"
                disabled={isApplyingEdit}
                placeholder={lang === "en" ? "Or type a global edit instruction for the entire image (use @tag)..." : "Atau ketik instruksi edit seluruh gambar di sini (bisa pakai @tag)..."}
                className="w-full bg-[#0a0c10] border border-slate-700/70 rounded-xl px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 resize-none h-11 custom-scrollbar disabled:opacity-50"
              />

              {(generationError || vbError) && editTarget?.type && (
                <div className="text-[11px] text-red-300 bg-red-950/40 border border-red-500/30 rounded-lg px-3 py-1.5">
                  {editTarget.type === "bg" ? generationError : vbError}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => (isApplyingEdit ? cancelEdit?.() : setIsEditing(false))}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    isApplyingEdit
                      ? "border border-red-500/40 text-red-300 bg-red-900/15 hover:bg-red-900/30"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {t.cancelModalBtn}
                </button>
                <button
                  type="button"
                  disabled={!canSubmitEdit}
                  onClick={handleApplyAllEdits}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-lg ${
                    !canSubmitEdit
                      ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700"
                      : "bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white"
                  }`}
                >
                  {isApplyingEdit ? (
                    <><Loader2 size={14} className="animate-spin" /> {t.processingBtn}</>
                  ) : totalPendingChanges > 0 ? (
                    <><Wand2 size={14} /> {lang === "en" ? `Apply ${totalPendingChanges} change${totalPendingChanges > 1 ? "s" : ""}` : `Terapkan ${totalPendingChanges} perubahan`}</>
                  ) : (
                    <><Wand2 size={14} /> {t.applyEditBtn}</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. ZOOM / COMPARE MODAL */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-[110] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => { setZoomedImage(null); setIsComparingOriginal(false); }}
        >
          <button
            type="button"
            onClick={() => { setZoomedImage(null); setIsComparingOriginal(false); }}
            className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/90 hover:bg-slate-700 text-white"
          >
            <X size={20} />
          </button>
          <img
            src={isComparingOriginal && rawOriginalDataUrl ? rawOriginalDataUrl : zoomedImage}
            alt="Zoomed"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl border border-slate-700"
          />
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {rawOriginalDataUrl && (
              <button
                type="button"
                onMouseDown={() => setIsComparingOriginal(true)}
                onMouseUp={() => setIsComparingOriginal(false)}
                onMouseLeave={() => setIsComparingOriginal(false)}
                onTouchStart={() => setIsComparingOriginal(true)}
                onTouchEnd={() => setIsComparingOriginal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-600 flex items-center gap-1.5 select-none"
              >
                <Eye size={14} /> {t.holdCompareBtn}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleDownload(zoomedImage, "AI_Background_FullRes")}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download size={14} /> {t.saveFullResBtn}
            </button>
          </div>
        </div>
      )}

      {/* 5. HISTORY MODAL */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowHistoryModal(false)}>
          <div className="bg-[#12151e] border border-slate-700/80 rounded-2xl w-full max-w-2xl max-h-[82vh] flex flex-col shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-800 bg-[#161a24] flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Clock size={18} className="text-indigo-400" /> {t.historyTitle}
              </h3>
              <div className="flex items-center gap-2">
                {promptHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllHistory}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/30 text-red-300 border border-red-500/30 font-bold"
                  >
                    {t.clearHistoryBtn}
                  </button>
                )}
                <button type="button" onClick={() => setShowHistoryModal(false)} className="text-slate-400 hover:text-white p-1">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-3 custom-scrollbar">
              {promptHistory.length === 0 ? (
                <div className="text-center text-slate-500 text-xs py-12">{t.historyEmpty}</div>
              ) : (
                promptHistory.map((item: any) => (
                  <div key={item.id} className="bg-[#0a0c10] border border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-slate-400 font-mono">{item.timestamp}</span>
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-bold uppercase">{item.mode}</span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-300 line-clamp-3">{item.prompt}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleLoadPreset(item.savedForm);
                          setShowHistoryModal(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 text-[10px] font-bold flex items-center gap-1"
                      >
                        <ShieldCheck size={12} /> {t.restoreConfigBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyTextToClipboard(item.prompt, () => {
                          setCopiedHistoryId(item.id);
                          setTimeout(() => setCopiedHistoryId(null), 1800);
                        })}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1"
                      >
                        {copiedHistoryId === item.id ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                        {copiedHistoryId === item.id ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHistoryItem(item.id)}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-300 text-[10px] ml-auto"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
const Modals = memo(ModalsInner);


// ===========================================================================
// APP — koordinator tipis
// ===========================================================================
export default function App() {
  const [lang, setLang] = useState("id");
  const t = useMemo(() => getText(lang), [lang]);
  const currentOptions = useMemo(() => getOptions(lang), [lang]);

  const [activeTab, setActiveTab] = useState("bg-generator");
  const [form, dispatch] = useReducer(formReducer, initialForm);
  const [imageCount, setImageCount] = useState(() => (IS_STANDALONE_BYOK ? 2 : 4));

  // Konfigurasi API Key & Model (Canvas default vs BYOK / Android Secure Storage)
  const [apiConfig, setApiConfig] = useState<ApiRuntimeConfig>(() => {
    const saved = safeLoad(API_CONFIG_KEY, null);
    if (!saved || typeof saved !== "object") return { ...defaultApiConfig };
    const remember = !!saved.rememberApiKey;
    const rawFallbackKey = (() => {
      if (!remember) return "";
      if (typeof saved.customApiKey === "string" && saved.customApiKey) return saved.customApiKey;
      try { return localStorage.getItem(LOCAL_API_KEY_FALLBACK_SLOT) || ""; } catch { return ""; }
    })();
    let imgModel = typeof saved.customImageModel === "string" && saved.customImageModel
      ? saved.customImageModel
      : (IS_STANDALONE_BYOK ? STANDALONE_DEFAULT_IMAGE_MODEL : "canvas-default");
    if (IS_STANDALONE_BYOK && imgModel === "canvas-default") {
      imgModel = STANDALONE_DEFAULT_IMAGE_MODEL;
    }
    return {
      customApiKey: rawFallbackKey,
      customTextModel: typeof saved.customTextModel === "string" && saved.customTextModel ? saved.customTextModel : FREE_TIER_TEXT_MODEL,
      customImageModel: imgModel,
      rememberApiKey: remember,
    };
  });
  const [apiKeyStorageBackend, setApiKeyStorageBackend] = useState<"secure" | "local">(() =>
    hasSecureStoragePlugin() ? "secure" : "local"
  );
  const [apiKeyHydrated, setApiKeyHydrated] = useState(false);
  const apiKeyHydratedRef = useRef(false);
  const saveKeyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showApiModal, setShowApiModal] = useState(false);

  // Hydrate API key dari Android Secure Storage (jika tersedia) + migrasi format lama
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = safeLoad(API_CONFIG_KEY, null);
      const remember = saved && typeof saved === "object" ? !!saved.rememberApiKey : IS_STANDALONE_BYOK;
      let restoredKey = "";
      let backend: "secure" | "local" = hasSecureStoragePlugin() ? "secure" : "local";

      if (remember) {
        const loaded = await loadApiKeySecurely();
        restoredKey = loaded.key;
        backend = loaded.backend;
        if (!restoredKey && saved && typeof saved.customApiKey === "string" && saved.customApiKey) {
          restoredKey = saved.customApiKey;
          backend = await saveApiKeySecurely(restoredKey);
        }
      }

      if (cancelled) return;
      setApiKeyStorageBackend(backend);
      if (restoredKey) {
        setApiConfig((prev) => ({
          ...prev,
          customApiKey: prev.customApiKey || restoredKey,
        }));
      }
      apiKeyHydratedRef.current = true;
      setApiKeyHydrated(true);
    })();
    return () => { cancelled = true; };
  }, []);

  // Persist metadata non-rahasia di API_CONFIG_KEY & API key lewat Secure Storage (debounce 350ms)
  useEffect(() => {
    setActiveApiConfig(apiConfig);
    if (!apiKeyHydratedRef.current) return;
    safeSave(API_CONFIG_KEY, {
      customApiKey: "",
      customTextModel: apiConfig.customTextModel,
      customImageModel: apiConfig.customImageModel,
      rememberApiKey: !!apiConfig.rememberApiKey,
    });
    if (saveKeyTimerRef.current) clearTimeout(saveKeyTimerRef.current);
    const trimmed = (apiConfig.customApiKey || "").trim();
    if (apiConfig.rememberApiKey && trimmed) {
      saveKeyTimerRef.current = setTimeout(() => {
        saveApiKeySecurely(trimmed).then((backend) => setApiKeyStorageBackend(backend));
      }, 350);
    } else {
      removeApiKeySecurely();
    }
    return () => {
      if (saveKeyTimerRef.current) clearTimeout(saveKeyTimerRef.current);
    };
  }, [apiConfig]);

  const handleResetApiConfig = useCallback(() => {
    if (saveKeyTimerRef.current) clearTimeout(saveKeyTimerRef.current);
    setApiConfig({ ...defaultApiConfig });
    safeRemove(API_CONFIG_KEY);
    removeApiKeySecurely();
  }, []);

  const hasCustomApiKey = !!(apiConfig.customApiKey || "").trim();

  // UI view state
  const [isCopied, setIsCopied] = useState(false);
  const [showPromptDetails, setShowPromptDetails] = useState(false);
  const [showVideoPromptDetails, setShowVideoPromptDetails] = useState(false);
  const [selectedImageForVideo, setSelectedImageForVideo] = useState<number | null>(null);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editTarget, setEditTarget] = useState<{ type: "bg"; index: number } | { type: "vb" } | null>(null);
  const [editInstruction, setEditInstruction] = useState("");
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [copiedHistoryId, setCopiedHistoryId] = useState<number | null>(null);
  const [vbImage, setVbImage] = useState<string | null>(null);

  const flow = useFlowWindow();
  const store = usePresetsHistory();

  // Bridge ref agar hook bisa menulis error / membuka modal API tanpa siklus dependency
  const genErrorRef = useRef<(msg: string) => void>(() => {});
  const setGenErrorBridge = useCallback((msg: string) => genErrorRef.current(msg), []);
  const openApiModalRef = useRef<() => void>(() => setShowApiModal(true));
  const handleMissingApiKeyBridge = useCallback(() => openApiModalRef.current(), []);

  const ref = useReferenceImage({
    form, dispatch, t,
    setGenerationError: setGenErrorBridge,
  });

  const bgVideo = useVideoPrompts({
    initialPurpose: "background",
    initialIdea: "",
    initialLoop: false,
    initialZoom: false,
    onMissingApiKey: handleMissingApiKeyBridge,
  });
  const vbVideo = useVideoPrompts({
    initialPurpose: "background",
    initialIdea: "",
    initialLoop: false,
    initialZoom: false,
    onMissingApiKey: handleMissingApiKeyBridge,
  });

  const prompt = useMemo(
    () => buildPrompt({
      form,
      imageAnalysis: ref.imageAnalysis,
      boundaryContext: ref.boundaryContext,
      foregroundInventory: ref.foregroundInventory,
      ingredients: ref.ingredients,
    }),
    [form, ref.imageAnalysis, ref.boundaryContext, ref.foregroundInventory, ref.ingredients]
  );

  const gen = useImageGeneration({
    form, prompt,
    base64Image: ref.base64Image,
    rawOriginalDataUrl: ref.rawOriginalDataUrl,
    imageAnalysis: ref.imageAnalysis,
    ingredients: ref.ingredients,
    finalAspectRatio: ref.finalAspectRatio,
    onHistory: store.setPromptHistory,
    onMissingApiKey: handleMissingApiKeyBridge,
  });

  useEffect(() => { genErrorRef.current = gen.setGenerationError; }, [gen.setGenerationError]);

  const ensureApiKeyOrOpenModal = useCallback((scope: "bg" | "vb" = "bg") => {
    if (IS_STANDALONE_BYOK && !(apiConfig.customApiKey || "").trim()) {
      if (scope === "vb") vbVideo.setError(t.apiMissingKeyGate);
      else gen.setGenerationError(t.apiMissingKeyGate);
      setShowApiModal(true);
      return false;
    }
    return true;
  }, [apiConfig.customApiKey, gen, vbVideo, t.apiMissingKeyGate]);

  const { generatedImages } = gen;
  const maskTooLow = !!ref.imageAnalysis && !ref.imageAnalysis.isFullVirtualBg && ref.imageAnalysis.maskRatio < MASK_MIN_RATIO;
  const isStorefront = isStorefrontRoom(form.tipeRuangan);

  // Handlers
  const handleChange = useCallback((field: string, value: any) => {
    dispatch({ type: "SET", field, value });
    if (field === "ideCustom") { gen.setIsEnhanced(false); gen.setEnhanceFailed(null); }
  }, [gen]);

  const handleLoadPreset = useCallback((presetForm: any) => {
    if (!presetForm) return;
    dispatch({ type: "LOAD", form: presetForm });
    gen.setIsEnhanced(false);
    gen.setEnhanceFailed(null);
  }, [gen]);

  const handleSavePreset = useCallback(() => store.savePreset(form), [store, form]);

  const handleAddBrandPreset = useCallback((type: "neon" | "plaque" | "wood") => {
    const cleanBrand = sanitizeBrandName(form.customBrandName || "") || "MY STUDIO";
    const addition =
      type === "neon" ? `glowing neon sign reading "${cleanBrand}"`
        : type === "plaque" ? `3D acrylic wall plaque reading "${cleanBrand}"`
          : `aesthetic carved wooden sign reading "${cleanBrand}"`;
    const next = form.ideCustom ? `${form.ideCustom}, ${addition}` : addition;
    dispatch({ type: "SET", field: "ideCustom", value: next });
    gen.setIsEnhanced(false);
  }, [form.customBrandName, form.ideCustom, gen]);

  const handleImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) ref.processReferenceFile(file);
    e.target.value = "";
  }, [ref]);

  const processVbFile = useCallback(async (file: File) => {
    if (!file || !file.type.startsWith("image/")) return;
    if (!isFileSizeOk(file)) {
      vbVideo.setError(`${t.fileTooLarge} (${formatMB(file.size)}MB). Max 15MB.`);
      return;
    }
    vbVideo.setError("");
    try {
      setVbImage(await compressImageFile(file, 1536, 0.92));
      vbVideo.setPrompts([]);
    } catch {
      setVbImage(await fileToDataUrl(file));
      vbVideo.setPrompts([]);
    }
  }, [t.fileTooLarge, vbVideo]);

  const handleVbImageUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await processVbFile(file);
    e.target.value = "";
  }, [processVbFile]);

  // Global Ctrl+V paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          if (!isFileSizeOk(file)) {
            const msg = `${t.fileTooLarge} (${formatMB(file.size)}MB). Max 15MB.`;
            if (activeTab === "bg-generator") gen.setGenerationError(msg);
            else vbVideo.setError(msg);
            break;
          }
          if (activeTab === "bg-generator") ref.processReferenceFile(file);
          else processVbFile(file);
          break;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [activeTab, ref, t.fileTooLarge, gen, vbVideo, processVbFile]);

  const handleGenerateImagesGuarded = useCallback(() => {
    if (!ensureApiKeyOrOpenModal("bg")) return;
    gen.generateImages(imageCount);
  }, [ensureApiKeyOrOpenModal, gen, imageCount]);

  const handleRegenerateSingleGuarded = useCallback((index: number) => {
    if (!ensureApiKeyOrOpenModal("bg")) return;
    gen.regenerateSingleImage(index);
  }, [ensureApiKeyOrOpenModal, gen]);

  const handleEnhanceAI = useCallback(() => {
    if (!ensureApiKeyOrOpenModal("bg")) return;
    gen.enhanceCustomIdea(form.ideCustom, (enhanced) => dispatch({ type: "SET_ENHANCED_IDEA", value: enhanced }));
  }, [ensureApiKeyOrOpenModal, gen, form.ideCustom]);

  const handleClearResults = useCallback(() => {
    gen.clearResults();
    bgVideo.setPrompts([]);
    setShowVideoPromptDetails(false);
  }, [gen, bgVideo]);

  const handleGenerateVideoPrompt = useCallback(async (index: number) => {
    if (!ensureApiKeyOrOpenModal("bg")) return;
    const targetImg = generatedImages[index];
    if (!targetImg) return;
    setSelectedImageForVideo(index);
    setShowVideoPromptDetails(true);
    const res = await bgVideo.generate(targetImg, {
      rawIdeas: form.videoCustomIdea,
      purpose: form.videoPurpose,
      zoomEffect: form.giftZoomEffect,
      isLoop: form.seamlessLoop,
    });
    if (!res) setShowVideoPromptDetails(false);
  }, [ensureApiKeyOrOpenModal, generatedImages, bgVideo, form.videoCustomIdea, form.videoPurpose, form.giftZoomEffect, form.seamlessLoop]);

  const handleVbGeneratePrompt = useCallback(async () => {
    if (!vbImage) return;
    if (!ensureApiKeyOrOpenModal("vb")) return;
    await vbVideo.generate(vbImage);
  }, [vbImage, ensureApiKeyOrOpenModal, vbVideo]);

  const handleEditSubmit = useCallback(async ({ instruction, annotations }: { instruction: string; annotations: EditAnnotation[] }) => {
    if (!editTarget) return;
    if (!ensureApiKeyOrOpenModal(editTarget.type)) return;
    try {
      const ok = await gen.applyEdit({
        instruction,
        annotations,
        target: editTarget,
        generatedImages,
        vbImage,
        onVbImage: (url) => { setVbImage(url); vbVideo.setPrompts([]); },
      });
      if (ok) {
        setIsEditing(false);
        setEditInstruction("");
      }
    } catch (err: any) {
      if (editTarget.type === "vb") vbVideo.setError(err?.message || "Failed to edit image.");
    }
  }, [editTarget, ensureApiKeyOrOpenModal, gen, generatedImages, vbImage, vbVideo]);

  const handleCopyPrompt = useCallback(() => {
    copyTextToClipboard(prompt, () => {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    });
  }, [prompt]);

  const handleCopyBgVideoPrompt = useCallback((text: string, idx: number) => {
    copyTextToClipboard(text, () => {
      bgVideo.setCopiedIndex(idx);
      setTimeout(() => bgVideo.setCopiedIndex(null), 2000);
    });
  }, [bgVideo]);

  const handleCopyVbVideoPrompt = useCallback((text: string, idx: number) => {
    copyTextToClipboard(text, () => {
      vbVideo.setCopiedIndex(idx);
      setTimeout(() => vbVideo.setCopiedIndex(null), 2000);
    });
  }, [vbVideo]);

  const handleSendToVideoBuilder = useCallback((imgUrl: string) => {
    setVbImage(imgUrl);
    vbVideo.setPrompts([]);
    vbVideo.setError("");
    setActiveTab("video-builder");
  }, [vbVideo]);

  return (
    <div
      className="min-h-screen bg-[#0a0c10] text-slate-200 font-sans relative selection:bg-indigo-500/40"
      style={{
        paddingTop: "max(0.5rem, env(safe-area-inset-top))",
        paddingBottom: "max(3rem, env(safe-area-inset-bottom))",
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #0a0c10; border-radius: 99px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #262c3d; border-radius: 99px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #3b4461; }
      `}} />

      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.08),transparent_55%)]" />

      <div className="relative z-10 px-2 sm:px-4 pt-2">
        <Header
          t={t} lang={lang} activeTab={activeTab}
          setLang={setLang} setActiveTab={setActiveTab}
          setGenerationError={gen.setGenerationError} setVbError={vbVideo.setError}
          setShowHistoryModal={setShowHistoryModal}
          setShowFlowDock={flow.setShowFlowDock}
          launchFlowCompanionWindow={flow.launchFlowCompanionWindow}
          isFlowWindowOpen={flow.isFlowWindowOpen}
          setShowApiModal={setShowApiModal}
          hasCustomApiKey={hasCustomApiKey}
          isStandaloneByok={IS_STANDALONE_BYOK}
          apiKeyHydrated={apiKeyHydrated}
        />

        {activeTab === "bg-generator" ? (
          <main className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 lg:gap-8 px-2 sm:px-4">
            <ConfigPanel
              t={t} lang={lang} currentOptions={currentOptions} form={form}
              handleChange={handleChange}
              refImage={ref.refImage} clearRefImage={ref.clearRefImage}
              imageAnalysis={ref.imageAnalysis} isAnalyzing={ref.isAnalyzing}
              processReferenceFile={ref.processReferenceFile} handleImageUpload={handleImageUpload}
              isStorefrontRoom={isStorefront}
              ingredients={ref.ingredients}
              processIngredientFiles={ref.processIngredientFiles}
              handleIngredientUpload={ref.handleIngredientUpload}
              updateIngredient={ref.updateIngredient}
              ensureUniqueIngredientTag={ref.ensureUniqueIngredientTag}
              removeIngredient={ref.removeIngredient}
              clearIngredients={ref.clearIngredients}
              boundaryContext={ref.boundaryContext} setBoundaryContext={ref.setBoundaryContext}
              foregroundInventory={ref.foregroundInventory}
              isScanningBoundary={ref.isScanningBoundary}
              showBoundaryBlueprint={ref.showBoundaryBlueprint} setShowBoundaryBlueprint={ref.setShowBoundaryBlueprint}
              savedPresets={store.savedPresets} showPresetInput={store.showPresetInput}
              setShowPresetInput={store.setShowPresetInput} presetNameInput={store.presetNameInput}
              setPresetNameInput={store.setPresetNameInput} handleSavePreset={handleSavePreset}
              handleLoadPreset={handleLoadPreset} handleDeletePreset={store.deletePreset}
              handleAddBrandPreset={handleAddBrandPreset} handleEnhanceAI={handleEnhanceAI}
              cancelEnhance={gen.cancelEnhance}
              isEnhancing={gen.isEnhancing} isEnhanced={gen.isEnhanced} enhanceFailed={gen.enhanceFailed}
              imageCount={imageCount} setImageCount={setImageCount}
              isGenerating={gen.isGenerating} regeneratingIndex={gen.regeneratingIndex}
              originalAspectRatio={ref.originalAspectRatio}
            />
            <ResultPanel
              t={t} currentOptions={currentOptions} form={form}
              refImage={ref.refImage} imageAnalysis={ref.imageAnalysis} maskTooLow={maskTooLow}
              imageCount={imageCount} finalAspectRatio={ref.finalAspectRatio} getAspectClass={getAspectClass}
              generatedImages={generatedImages} editedIndices={gen.editedIndices}
              isGenerating={gen.isGenerating} generationProgress={gen.generationProgress}
              regeneratingIndex={gen.regeneratingIndex} generationError={gen.generationError}
              handleGenerateImages={handleGenerateImagesGuarded}
              handleCancelGenerate={gen.cancelGenerate}
              handleCancelRegenerate={gen.cancelRegenerate}
              handleCancelBgVideo={bgVideo.cancel}
              handleClearResults={handleClearResults}
              handleRegenerateSingleImage={handleRegenerateSingleGuarded}
              handleDownload={downloadDataUrl}
              handleCopyPrompt={handleCopyPrompt} isCopied={isCopied}
              prompt={prompt} ingredients={ref.ingredients}
              showPromptDetails={showPromptDetails} setShowPromptDetails={setShowPromptDetails}
              videoPrompts={bgVideo.prompts}
              showVideoPromptDetails={showVideoPromptDetails} setShowVideoPromptDetails={setShowVideoPromptDetails}
              copiedVideoPromptIndex={bgVideo.copiedIndex}
              handleCopyVideoPrompt={handleCopyBgVideoPrompt}
              handleDownloadPromptsTxt={downloadPromptsTxt}
              launchFlowCompanionWindow={flow.launchFlowCompanionWindow}
              handleGenerateVideoPrompt={handleGenerateVideoPrompt}
              isVideoPromptGenerating={bgVideo.isGenerating}
              selectedImageForVideo={selectedImageForVideo}
              setZoomedImage={setZoomedImage}
              setEditTarget={setEditTarget} setEditInstruction={setEditInstruction} setIsEditing={setIsEditing}
              handleSendToVideoBuilder={handleSendToVideoBuilder}
            />
          </main>
        ) : (
          <VideoBuilder
            t={t} vbImage={vbImage} processVbFile={processVbFile} handleVbImageUpload={handleVbImageUpload}
            handleCancelVbVideo={vbVideo.cancel}
            setEditTarget={setEditTarget} setEditInstruction={setEditInstruction} setIsEditing={setIsEditing}
            handleDownload={downloadDataUrl} setVbImage={setVbImage} setVbPrompts={vbVideo.setPrompts}
            vbVideoPurpose={vbVideo.purpose} setVbVideoPurpose={vbVideo.setPurpose}
            vbGiftZoomEffect={vbVideo.giftZoomEffect} setVbGiftZoomEffect={vbVideo.setGiftZoomEffect}
            vbSeamlessLoop={vbVideo.seamlessLoop} setVbSeamlessLoop={vbVideo.setSeamlessLoop}
            vbVideoIdea={vbVideo.idea} setVbVideoIdea={vbVideo.setIdea}
            handleVbGeneratePrompt={handleVbGeneratePrompt}
            isVbGenerating={vbVideo.isGenerating} vbError={vbVideo.error}
            vbPrompts={vbVideo.prompts}
            launchFlowCompanionWindow={flow.launchFlowCompanionWindow}
            handleDownloadPromptsTxt={downloadPromptsTxt}
            handleCopyVideoPrompt={handleCopyVbVideoPrompt}
            copiedVbPromptIndex={vbVideo.copiedIndex}
          />
        )}
      </div>

      <Modals
        t={t} lang={lang}
        ingredients={ref.ingredients}
        handleIngredientUpload={ref.handleIngredientUpload}
        showFlowDock={flow.showFlowDock} setShowFlowDock={flow.setShowFlowDock}
        activeFlowPrompt={flow.activeFlowPrompt} launchFlowCompanionWindow={flow.launchFlowCompanionWindow}
        generatedImages={generatedImages} handleDownload={downloadDataUrl} copyTextToClipboard={copyTextToClipboard}
        isEditing={isEditing} editTarget={editTarget}
        editInstruction={editInstruction} setEditInstruction={setEditInstruction}
        isApplyingEdit={gen.isApplyingEdit} cancelEdit={gen.cancelEdit} setIsEditing={setIsEditing}
        handleEditSubmit={handleEditSubmit}
        generationError={gen.generationError} vbError={vbVideo.error} vbImage={vbImage}
        zoomedImage={zoomedImage} setZoomedImage={setZoomedImage}
        rawOriginalDataUrl={ref.rawOriginalDataUrl}
        isComparingOriginal={isComparingOriginal} setIsComparingOriginal={setIsComparingOriginal}
        showHistoryModal={showHistoryModal} setShowHistoryModal={setShowHistoryModal}
        promptHistory={store.promptHistory} handleClearAllHistory={store.clearAllHistory}
        handleLoadPreset={handleLoadPreset} handleDeleteHistoryItem={store.deleteHistoryItem}
        copiedHistoryId={copiedHistoryId} setCopiedHistoryId={setCopiedHistoryId}
        showApiModal={showApiModal} setShowApiModal={setShowApiModal}
        apiConfig={apiConfig} setApiConfig={setApiConfig}
        handleResetApiConfig={handleResetApiConfig}
        apiKeyStorageBackend={apiKeyStorageBackend}
      />
    </div>
  );
}