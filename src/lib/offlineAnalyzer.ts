import type {
  AnalyzeAndRouteResponse,
  DetectedNeedItem,
  OrderUrgency,
  RankedVendorCandidate,
} from '../types/crm';

export interface OfflineVendorInput {
  id: string;
  name: string;
  category: string;
  catalogItems: string[];
  leadTimeHours: number;
  unitPriceAvg: number;
}

const KNOWN_UNITS = new Set([
  'box',
  'boxes',
  'bag',
  'bags',
  'case',
  'cases',
  'unit',
  'units',
  'pc',
  'pcs',
  'piece',
  'pieces',
  'kg',
  'kgs',
  'kilogram',
  'kilograms',
  'ton',
  'tons',
  'tonne',
  'tonnes',
  'bundle',
  'bundles',
  'b',
  'roll',
  'rolls',
  'pair',
  'pairs',
  'pack',
  'packs',
  'packet',
  'packets',
  'sheet',
  'sheets',
  'meter',
  'meters',
  'm',
  'liter',
  'liters',
  'carton',
  'cartons',
  'set',
  'sets',
]);

const NOISE_PREFIXES =
  /^(hi|hello|hey|morning|good\s+morning|good\s+afternoon|team|sir|urgent|urgently|restock|please|pls|we|i|need|want|require|looking\s+for|can\s+you\s+arrange|can\s+you\s+send|send|arrange|order|give\s+me|quote\s+for|our\s+[\w\s]+is\s+running\s+low)[:,\s.-]*/i;

const NOISE_SUFFIXES =
  /\s+(by\s+tomorrow|asap|urgently|urgent|today|tonight|right\s+away|please|pls|needed.*|for\s+our.*|delivered\s+to.*|on\s+floor\s*\d+.*)$/i;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function detectUrgency(text: string): OrderUrgency {
  const lower = text.toLowerCase();
  if (/\b(urgent|urgently|asap|immediately|today|emergency|tonight|right now)\b/.test(lower)) {
    return 'urgent';
  }
  if (/\b(tomorrow|priority|soon|weekend|rush|quick)\b/.test(lower)) {
    return 'priority';
  }
  return 'standard';
}

function cleanClause(raw: string): string {
  let out = raw.trim();
  for (let i = 0; i < 3; i += 1) {
    out = out.replace(NOISE_PREFIXES, '').trim();
  }
  out = out.replace(NOISE_SUFFIXES, '').replace(/[?!.]+$/, '').trim();
  return out;
}

function parseClauses(messageText: string): Array<{
  itemName: string;
  quantity: number;
  unit: string;
}> {
  const normalized = messageText
    .replace(/\r?\n+/g, ', ')
    .replace(/\s+(?:and|&|\+|with)\s+/gi, ', ');

  const rawParts = normalized
    .split(/[,;]+/)
    .map((p) => cleanClause(p))
    .filter((p) => p.length >= 2);

  const items: Array<{ itemName: string; quantity: number; unit: string }> = [];

  for (const part of rawParts) {
    // Match e.g. "30 boxes of 4x6 thermal labels", "13B TMT 8mm", "780 kg TMT"
    const qtyUnitMatch = part.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s+(?:of\s+)?(.+)$/);
    if (qtyUnitMatch) {
      const qty = Math.max(1, Number(qtyUnitMatch[1]) || 1);
      const possibleUnit = (qtyUnitMatch[2] || '').toLowerCase();
      if (possibleUnit && KNOWN_UNITS.has(possibleUnit)) {
        items.push({
          quantity: qty,
          unit: possibleUnit === 'b' ? 'bundles' : possibleUnit,
          itemName: qtyUnitMatch[3].trim(),
        });
        continue;
      }
      // If word after number isn't a known unit (e.g. "10 hydraulic control valves"), keep it in itemName
      const rest = `${qtyUnitMatch[2] ? `${qtyUnitMatch[2]} ` : ''}${qtyUnitMatch[3]}`.trim();
      items.push({
        quantity: qty,
        unit: 'units',
        itemName: rest,
      });
      continue;
    }

    if (/\b(tmt|sheet|cement|jali|wire|tar|valve|label|scanner|printer|glove|bean|milk|cup|monitor|laptop|toner|paper|chair|box|pipe|bolt)\b/i.test(part)) {
      items.push({
        quantity: 1,
        unit: 'units',
        itemName: part,
      });
    }
  }

  if (items.length === 0 && messageText.trim().length > 0) {
    const fallbackName = cleanClause(messageText) || messageText.trim().slice(0, 120);
    items.push({
      quantity: 1,
      unit: 'units',
      itemName: fallbackName.slice(0, 120),
    });
  }

  return items.slice(0, 10);
}

function scoreVendor(vendor: OfflineVendorInput, queryTokens: string[]): number {
  const vendorText = [vendor.name, vendor.category, ...(vendor.catalogItems || [])]
    .join(' ')
    .toLowerCase();
  const vendorTokens = new Set(tokenize(vendorText));

  if (queryTokens.length === 0) return 35;

  let hits = 0;
  for (const tok of queryTokens) {
    if (vendorTokens.has(tok) || vendorText.includes(tok)) {
      hits += 1;
    }
  }

  const ratio = hits / Math.min(queryTokens.length, 6);
  return Math.min(98, Math.max(15, Math.round(15 + ratio * 83)));
}

export function analyzeMessageLocally(params: {
  customerName?: string;
  messageText: string;
  vendors: OfflineVendorInput[];
}): AnalyzeAndRouteResponse {
  const { customerName, messageText, vendors } = params;
  const urgency = detectUrgency(messageText);
  const parsed = parseClauses(messageText);
  const fullTokens = tokenize(messageText);

  const rankedVendors: RankedVendorCandidate[] = vendors
    .map((v) => {
      const score = scoreVendor(v, fullTokens);
      return {
        vendorId: v.id,
        vendorName: v.name,
        category: v.category,
        matchScore: score,
        reason: score >= 50
          ? `Matches catalog items in ${v.category}`
          : `Available supplier in ${v.category}`,
        canFulfillItems: parsed.map((p) => p.itemName),
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  const topVendor = rankedVendors[0];
  const topVendorRecord = vendors.find((v) => v.id === topVendor?.vendorId) || vendors[0];

  const detectedItems: DetectedNeedItem[] = parsed.map((p) => {
    const itemTokens = tokenize(p.itemName);
    const bestForItem =
      vendors
        .map((v) => ({ v, s: scoreVendor(v, itemTokens) }))
        .sort((a, b) => b.s - a.s)[0] || (topVendorRecord ? { v: topVendorRecord, s: 50 } : null);

    const matchedV = bestForItem?.v;
    const estTotal = matchedV
      ? Math.round(p.quantity * (Number(matchedV.unitPriceAvg) || 0) * 100) / 100
      : 0;

    return {
      itemName: p.itemName,
      quantity: p.quantity,
      unit: p.unit,
      specifications: '',
      urgency,
      matchedVendorId: matchedV?.id || '',
      matchedVendorName: matchedV?.name || '',
      matchScore: bestForItem?.s || 50,
      matchReason: matchedV ? `Offline match in ${matchedV.category}` : 'Parsed offline',
      estimatedTotal: estTotal,
    };
  });

  const summaryParts = detectedItems.map((it) => `${it.quantity} ${it.unit} ${it.itemName}`);
  const needsSummary = summaryParts.join(' + ').slice(0, 220);
  const extractedRequirementText = `${summaryParts.join(', ')}${urgency !== 'standard' ? ` (${urgency} priority)` : ''}.`.slice(0, 480);

  return {
    hasProcurementNeed: detectedItems.length > 0,
    needsSummary: needsSummary || messageText.trim().slice(0, 180),
    suggestedCategory: topVendor?.category || vendors[0]?.category || 'General Supply',
    extractedRequirementText,
    detectedItems,
    rankedVendors: rankedVendors.slice(0, 6),
    customerReplyDraft: `Hi ${customerName || 'there'}, we have noted your requirement (${needsSummary}) and are checking with our suppliers now.`,
  };
}
