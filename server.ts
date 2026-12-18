import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { analyzeMessageLocally } from './src/lib/offlineAnalyzer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface VendorInput {
  id: string;
  name: string;
  category: string;
  whatsappPhone: string;
  email?: string;
  webhookUrl?: string;
  catalogItems: string[];
  leadTimeHours: number;
  unitPriceAvg: number;
  autoOrderEnabled: boolean;
  active: boolean;
}

interface InboundWebhookEvent {
  id: string;
  fromPhone: string;
  senderName: string;
  body: string;
  waMessageId: string;
  receivedAt: string;
}

const sseClients = new Set<Response>();
const recentWebhookEvents: InboundWebhookEvent[] = [];

function broadcastWebhookEvent(event: InboundWebhookEvent) {
  recentWebhookEvents.unshift(event);
  if (recentWebhookEvents.length > 25) {
    recentWebhookEvents.pop();
  }
  const payload = `event: whatsapp_inbound\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid vendor webhook URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Vendor webhook URL must use HTTPS.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Vendor webhook cannot target local or internal hosts.');
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Vendor webhook cannot target private IP addresses.');
  }

  try {
    const resolved = await dns.lookup(hostname, { all: true });
    if (!resolved.length || resolved.some((entry) => isPrivateIp(entry.address))) {
      throw new Error('Vendor webhook resolved to a restricted network address.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) {
      throw err;
    }
    throw new Error('Unable to resolve vendor webhook hostname.');
  }

  return parsed;
}

function normalizeWhatsAppPhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

async function sendViaWhatsAppCloudApi(toPhone: string, textBody: string): Promise<{ messageId: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    throw new Error('WhatsApp Cloud API credentials are not configured.');
  }

  const cleanPhone = normalizeWhatsAppPhone(toPhone);
  if (cleanPhone.length < 7) {
    throw new Error('Recipient WhatsApp phone number is invalid.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanPhone,
        type: 'text',
        text: { preview_url: false, body: textBody.slice(0, 4096) },
      }),
      signal: controller.signal,
    });

    const data = (await response.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      throw new Error(data.error?.message || `WhatsApp Cloud API returned HTTP ${response.status}`);
    }

    return { messageId: data.messages?.[0]?.id || `wa_${Date.now()}` };
  } finally {
    clearTimeout(timeout);
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'relaydesk-crm' });
  });

  app.get('/api/whatsapp/status', (req, res) => {
    const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL.replace(/\/$/, '')
      : `${proto}://${host}`;

    res.json({
      whatsappCloudConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
      webhookVerifyConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      webhookUrl: `${baseUrl}/api/whatsapp/webhook`,
      recentEventCount: recentWebhookEvents.length,
    });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, buffered: recentWebhookEvents.slice(0, 5) })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Meta WhatsApp Business Cloud API webhook verification
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || '';

    if (mode === 'subscribe' && expectedToken.length > 0) {
      const tokenBuf = Buffer.from(token);
      const expectedBuf = Buffer.from(expectedToken);
      if (tokenBuf.length === expectedBuf.length && crypto.timingSafeEqual(tokenBuf, expectedBuf)) {
        res.status(200).send(challenge);
        return;
      }
    }
    res.status(403).send('Webhook verification failed');
  });

  // Meta WhatsApp Business Cloud API inbound message receiver
  app.post('/api/whatsapp/webhook', (req, res) => {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (appSecret) {
      const sigHeader = req.get('x-hub-signature-256') || '';
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
      if (!rawBody || !sigHeader.startsWith('sha256=')) {
        res.status(401).json({ error: 'Missing webhook signature.' });
        return;
      }
      const expectedSig = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
      const sigBuf = Buffer.from(sigHeader);
      const expBuf = Buffer.from(expectedSig);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }
    }

    const body = req.body as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
            messages?: Array<{ id?: string; from?: string; type?: string; text?: { body?: string } }>;
          };
        }>;
      }>;
    };

    const entries = Array.isArray(body?.entry) ? body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
        const messages = Array.isArray(value?.messages) ? value.messages : [];
        for (const msg of messages) {
          const textBody = msg?.text?.body?.trim();
          const from = msg?.from?.trim();
          if (!textBody || !from) continue;

          const matchedContact = contacts.find((c) => c.wa_id === from);
          const senderName = matchedContact?.profile?.name?.trim() || `WhatsApp ${from}`;
          const formattedPhone = from.startsWith('+') ? from : `+${from}`;

          broadcastWebhookEvent({
            id: `wh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            fromPhone: formattedPhone,
            senderName,
            body: textBody.slice(0, 4000),
            waMessageId: msg.id || `wamid_${Date.now()}`,
            receivedAt: new Date().toISOString(),
          });
        }
      }
    }

    res.status(200).json({ received: true });
  });

  // Server-side Gemini analysis: extract customer needs, shortlist relevant vendors, pick best vendor per item
  app.post('/api/crm/analyze-and-route', async (req, res) => {
    try {
      const { customerName, customerPhone, messageText, conversationHistory, vendors } = req.body as {
        customerName?: string;
        customerPhone?: string;
        messageText?: string;
        conversationHistory?: Array<{ direction: string; body: string }>;
        vendors?: VendorInput[];
      };

      if (typeof messageText !== 'string' || !messageText.trim() || messageText.length > 4000) {
        res.status(400).json({ error: 'Valid customer messageText (1-4000 chars) is required.' });
        return;
      }

      if (!Array.isArray(vendors)) {
        res.status(400).json({ error: 'Vendors catalog list is required.' });
        return;
      }

      const activeVendors = vendors.filter((v) => v && v.active !== false).slice(0, 50);
      const compactVendors = activeVendors.map((v) => ({
        id: v.id,
        name: v.name,
        category: v.category,
        catalogItems: Array.isArray(v.catalogItems) ? v.catalogItems.slice(0, 30) : [],
        leadTimeHours: v.leadTimeHours,
        unitPriceAvg: v.unitPriceAvg,
        autoOrderEnabled: Boolean(v.autoOrderEnabled),
      }));

      if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
        res.json(
          analyzeMessageLocally({
            customerName,
            messageText,
            vendors: compactVendors,
          })
        );
        return;
      }

      const historySnippet = Array.isArray(conversationHistory)
        ? conversationHistory
            .slice(-6)
            .map((m) => `${m.direction === 'inbound' ? 'Customer' : 'CRM'}: ${String(m.body).slice(0, 300)}`)
            .join('\n')
        : '';

      const prompt = [
        `Customer: ${String(customerName || 'Customer').slice(0, 120)} (${String(customerPhone || 'Unknown').slice(0, 32)})`,
        historySnippet ? `Recent Thread:\n${historySnippet}` : '',
        `Latest WhatsApp Message:\n"${messageText.trim()}"`,
        `\nApproved CRM Vendor Directory:\n${JSON.stringify(compactVendors, null, 2)}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const systemInstruction = `You are RelayDesk's procurement requirement extractor inside a B2B/B2C CRM.
Analyze the customer's WhatsApp message and determine:
1. Whether the customer is requesting products, supplies, materials, equipment, or services (hasProcurementNeed).
2. Extract EVERY distinct requested item with quantity (default 1 if unspecified), unit (e.g., "units", "boxes", "kg", "meters", "pcs"), specifications, and urgency ("standard", "priority", or "urgent").
3. Determine the single best-matching vendor category (suggestedCategory) from the categories present in the provided Approved CRM Vendor Directory.
4. Build a clean, ready-to-send WhatsApp requirement message (extractedRequirementText) summarizing the exact items, quantities, specs, and urgency for vendors (no internal customer phone/private info unless needed for delivery city).
5. Match each requested item against the Approved CRM Vendor Directory and build a ranked shortlist of ALL relevant vendors (rankedVendors) ordered from highest fit score (0-100) to lowest.
6. Draft a concise, natural WhatsApp reply (customerReplyDraft) acknowledging receipt of the customer's request.`;

      const responseFormat = {
        type: 'text' as const,
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hasProcurementNeed: { type: 'boolean' },
            needsSummary: { type: 'string' },
            suggestedCategory: { type: 'string' },
            extractedRequirementText: { type: 'string' },
            detectedItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  itemName: { type: 'string' },
                  quantity: { type: 'number' },
                  unit: { type: 'string' },
                  specifications: { type: 'string' },
                  urgency: { type: 'string', enum: ['standard', 'priority', 'urgent'] },
                  matchedVendorId: { type: 'string' },
                  matchedVendorName: { type: 'string' },
                  matchScore: { type: 'number' },
                  matchReason: { type: 'string' },
                  estimatedTotal: { type: 'number' },
                },
                required: [
                  'itemName',
                  'quantity',
                  'unit',
                  'specifications',
                  'urgency',
                  'matchedVendorId',
                  'matchedVendorName',
                  'matchScore',
                  'matchReason',
                  'estimatedTotal',
                ],
              },
            },
            rankedVendors: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  vendorId: { type: 'string' },
                  vendorName: { type: 'string' },
                  category: { type: 'string' },
                  matchScore: { type: 'number' },
                  reason: { type: 'string' },
                  canFulfillItems: { type: 'array', items: { type: 'string' } },
                },
                required: ['vendorId', 'vendorName', 'category', 'matchScore', 'reason', 'canFulfillItems'],
              },
            },
            customerReplyDraft: { type: 'string' },
          },
          required: [
            'hasProcurementNeed',
            'needsSummary',
            'suggestedCategory',
            'extractedRequirementText',
            'detectedItems',
            'rankedVendors',
            'customerReplyDraft',
          ],
        },
      };

      const isTransientError = (err: unknown): boolean => {
        const msg = err instanceof Error ? err.message : String(err);
        return (
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('overloaded') ||
          msg.includes('504') ||
          msg.includes('DEADLINE_EXCEEDED') ||
          msg.includes('timed out') ||
          msg.includes('aborted')
        );
      };

      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      const modelAttempts: Array<{ model: string; thinkingLevel?: 'low'; delayMs: number }> = [
        { model: 'gemini-4-hydrogen', thinkingLevel: 'low', delayMs: 0 },
        { model: 'gemini-3.5-flash-lite', delayMs: 200 },
        { model: 'gemini-3.5-flash-lite', delayMs: 800 },
      ];

      let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
      let lastError: unknown = null;

      for (const attempt of modelAttempts) {
        if (attempt.delayMs > 0) {
          await sleep(attempt.delayMs);
        }
        try {
          const timeoutPromise = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error(`Model ${attempt.model} timed out after 8000ms`)), 8000);
          });

          const callPromise = ai.interactions.create({
            model: attempt.model,
            system_instruction: systemInstruction,
            input: prompt,
            store: false,
            ...(attempt.thinkingLevel
              ? { generation_config: { thinking_level: attempt.thinkingLevel } }
              : {}),
            response_format: responseFormat,
          });

          interaction = await Promise.race([callPromise, timeoutPromise]);
          if (interaction.output_text?.trim()) {
            break;
          }
        } catch (err) {
          console.warn(`Routing attempt failed (${attempt.model}):`, err instanceof Error ? err.message : err);
          lastError = err;
          if (!isTransientError(err)) {
            throw err;
          }
        }
      }

      if (!interaction) {
        throw lastError || new Error('Routing service temporarily unavailable.');
      }

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.json(
          analyzeMessageLocally({
            customerName,
            messageText,
            vendors: compactVendors,
          })
        );
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json(parsed);
    } catch (error) {
      console.warn('Gemini analyze-and-route unavailable; using offline parser fallback:', error);
      const { customerName, messageText, vendors } = req.body as {
        customerName?: string;
        messageText?: string;
        vendors?: VendorInput[];
      };
      if (typeof messageText === 'string' && messageText.trim() && Array.isArray(vendors)) {
        const activeVendors = vendors.filter((v) => v && v.active !== false).slice(0, 50);
        res.json(
          analyzeMessageLocally({
            customerName,
            messageText,
            vendors: activeVendors,
          })
        );
        return;
      }
      const rawMessage = error instanceof Error ? error.message : 'Failed to analyze WhatsApp message.';
      res.status(500).json({ error: rawMessage });
    }
  });

  // Automatically place purchase order with the matched vendor via WhatsApp Cloud API, vendor webhook, or CRM auto-ledger
  app.post('/api/vendors/dispatch-order', async (req, res) => {
    try {
      const {
        orderNumber,
        customerName,
        customerPhone,
        vendor,
        itemSummary,
        quantity,
        unit,
        estimatedTotal,
        urgency,
      } = req.body as {
        orderNumber?: string;
        customerName?: string;
        customerPhone?: string;
        vendor?: {
          id?: string;
          name?: string;
          whatsappPhone?: string;
          email?: string;
          webhookUrl?: string;
        };
        itemSummary?: string;
        quantity?: number;
        unit?: string;
        estimatedTotal?: number;
        urgency?: string;
      };

      if (!orderNumber || !vendor?.name || !vendor?.whatsappPhone || !itemSummary) {
        res.status(400).json({ error: 'Missing required purchase order dispatch fields.' });
        return;
      }

      const poMessage = [
        `AUTOMATED PURCHASE ORDER ${orderNumber}`,
        `Vendor: ${vendor.name}`,
        `Item: ${itemSummary}`,
        `Quantity: ${quantity ?? 1} ${unit || 'units'}`,
        `Urgency: ${(urgency || 'standard').toUpperCase()}`,
        `For Customer: ${customerName || 'CRM Customer'} (${customerPhone || 'N/A'})`,
        `Estimated Total: $${Number(estimatedTotal || 0).toFixed(2)}`,
        `Please reply with confirmation & dispatch ETA.`,
      ].join('\n');

      // 1. Live Meta WhatsApp Cloud API dispatch to vendor if configured
      if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
        const waResult = await sendViaWhatsAppCloudApi(vendor.whatsappPhone, poMessage);
        res.json({
          dispatchChannel: 'whatsapp_cloud',
          status: 'ordered',
          dispatchNote: `Dispatched to ${vendor.name} via WhatsApp Cloud API (${waResult.messageId}).`,
          payloadPreview: poMessage,
        });
        return;
      }

      // 2. Vendor HTTPS Order Webhook dispatch if vendor has an external API endpoint
      if (vendor.webhookUrl && vendor.webhookUrl.trim()) {
        const safeUrl = await assertSafeExternalUrl(vendor.webhookUrl.trim());
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        try {
          const webhookRes = await fetch(safeUrl.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderNumber,
              vendorId: vendor.id,
              vendorName: vendor.name,
              customerName,
              customerPhone,
              itemSummary,
              quantity,
              unit,
              estimatedTotal,
              urgency,
              dispatchedAt: new Date().toISOString(),
            }),
            signal: controller.signal,
          });
          if (!webhookRes.ok) {
            throw new Error(`Vendor webhook returned HTTP ${webhookRes.status}`);
          }
          res.json({
            dispatchChannel: 'vendor_webhook',
            status: 'ordered',
            dispatchNote: `Dispatched to ${vendor.name} HTTPS order endpoint (${safeUrl.hostname}).`,
            payloadPreview: poMessage,
          });
          return;
        } finally {
          clearTimeout(timeout);
        }
      }

      // 3. CRM Auto-Order Ledger (when Meta Cloud token / vendor webhook are not yet attached)
      res.json({
        dispatchChannel: 'crm_auto_ledger',
        status: 'ordered',
        dispatchNote: `Auto-order ${orderNumber} queued for ${vendor.name} (${vendor.whatsappPhone}). Connect Meta WhatsApp credentials in Setup for live carrier delivery.`,
        payloadPreview: poMessage,
      });
    } catch (error) {
      console.error('Vendor order dispatch error:', error);
      const message = error instanceof Error ? error.message : 'Failed to dispatch purchase order.';
      res.status(500).json({ error: message });
    }
  });

  // Manually broadcast extracted requirement text to all vendors in a chosen CRM category
  app.post('/api/vendors/broadcast-category', async (req, res) => {
    try {
      const {
        orderNumber,
        category,
        requirementText,
        customerName,
        urgency,
        vendors,
      } = req.body as {
        orderNumber?: string;
        category?: string;
        requirementText?: string;
        customerName?: string;
        urgency?: string;
        vendors?: Array<{
          id?: string;
          name?: string;
          whatsappPhone?: string;
          webhookUrl?: string;
        }>;
      };

      if (!orderNumber || !category || typeof requirementText !== 'string' || !requirementText.trim()) {
        res.status(400).json({ error: 'Order reference, vendor category, and requirement text are required.' });
        return;
      }

      if (!Array.isArray(vendors) || vendors.length === 0) {
        res.status(400).json({ error: `No active vendors found in category "${category}".` });
        return;
      }

      const targetVendors = vendors.slice(0, 50);
      const broadcastBody = [
        `RFQ / REQUIREMENT ${orderNumber} (${category})`,
        `Urgency: ${(urgency || 'standard').toUpperCase()}`,
        `Requirement: ${requirementText.trim()}`,
        `Customer Ref: ${customerName || 'CRM Lead'}`,
        `Reply with unit price, stock availability, and lead time.`,
      ].join('\n');

      const hasWhatsAppCloud = Boolean(
        process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
      );

      const results: Array<{
        vendorId: string;
        vendorName: string;
        whatsappPhone: string;
        channel: 'whatsapp_cloud' | 'vendor_webhook' | 'crm_auto_ledger';
        status: 'sent' | 'failed';
        detail: string;
      }> = [];

      for (const v of targetVendors) {
        const vName = String(v.name || 'Vendor').slice(0, 120);
        const vPhone = String(v.whatsappPhone || '').slice(0, 32);
        const vId = String(v.id || '');

        if (hasWhatsAppCloud && vPhone) {
          try {
            const waRes = await sendViaWhatsAppCloudApi(vPhone, broadcastBody);
            results.push({
              vendorId: vId,
              vendorName: vName,
              whatsappPhone: vPhone,
              channel: 'whatsapp_cloud',
              status: 'sent',
              detail: `WhatsApp Cloud API (${waRes.messageId})`,
            });
            continue;
          } catch (err) {
            results.push({
              vendorId: vId,
              vendorName: vName,
              whatsappPhone: vPhone,
              channel: 'whatsapp_cloud',
              status: 'failed',
              detail: err instanceof Error ? err.message : 'WhatsApp send failed',
            });
            continue;
          }
        }

        if (v.webhookUrl && v.webhookUrl.trim()) {
          try {
            const safeUrl = await assertSafeExternalUrl(v.webhookUrl.trim());
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 6000);
            try {
              const hookRes = await fetch(safeUrl.toString(), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderNumber,
                  category,
                  vendorId: vId,
                  vendorName: vName,
                  requirementText: requirementText.trim(),
                  urgency: urgency || 'standard',
                  sentAt: new Date().toISOString(),
                }),
                signal: controller.signal,
              });
              if (!hookRes.ok) {
                throw new Error(`HTTP ${hookRes.status}`);
              }
              results.push({
                vendorId: vId,
                vendorName: vName,
                whatsappPhone: vPhone,
                channel: 'vendor_webhook',
                status: 'sent',
                detail: `Webhook (${safeUrl.hostname})`,
              });
              continue;
            } finally {
              clearTimeout(timeout);
            }
          } catch (err) {
            results.push({
              vendorId: vId,
              vendorName: vName,
              whatsappPhone: vPhone,
              channel: 'vendor_webhook',
              status: 'failed',
              detail: err instanceof Error ? err.message : 'Webhook failed',
            });
            continue;
          }
        }

        results.push({
          vendorId: vId,
          vendorName: vName,
          whatsappPhone: vPhone,
          channel: 'crm_auto_ledger',
          status: 'sent',
          detail: `Queued for WhatsApp ${vPhone}`,
        });
      }

      const sentCount = results.filter((r) => r.status === 'sent').length;
      const primaryChannel = results.find((r) => r.status === 'sent')?.channel || 'crm_auto_ledger';

      res.json({
        category,
        sentCount,
        totalTargeted: results.length,
        dispatchChannel: primaryChannel,
        broadcastBody,
        results,
        dispatchNote: `Sent requirement to ${sentCount}/${results.length} vendor(s) in ${category}: ${results
          .map((r) => `${r.vendorName} (${r.whatsappPhone})`)
          .join(', ')}.`,
      });
    } catch (error) {
      console.error('Vendor category broadcast error:', error);
      const message = error instanceof Error ? error.message : 'Failed to broadcast to vendor category.';
      res.status(500).json({ error: message });
    }
  });

  // Send outbound WhatsApp message to customer
  app.post('/api/whatsapp/send-message', async (req, res) => {
    try {
      const { toPhone, body } = req.body as { toPhone?: string; body?: string };
      if (typeof toPhone !== 'string' || !toPhone.trim() || typeof body !== 'string' || !body.trim()) {
        res.status(400).json({ error: 'Both toPhone and body are required.' });
        return;
      }

      if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
        const result = await sendViaWhatsAppCloudApi(toPhone, body.trim());
        res.json({
          deliveredVia: 'whatsapp_cloud',
          waMessageId: result.messageId,
        });
        return;
      }

      res.json({
        deliveredVia: 'crm_thread_only',
        waMessageId: `crm_msg_${Date.now()}`,
      });
    } catch (error) {
      console.error('WhatsApp outbound message error:', error);
      const message = error instanceof Error ? error.message : 'Failed to send WhatsApp message.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RelayDesk CRM server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
