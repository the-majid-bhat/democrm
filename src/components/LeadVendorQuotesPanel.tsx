import { useEffect, useMemo, useState } from 'react';
import { Check, MessageSquareReply, Plus, Send, Sparkles } from 'lucide-react';
import {
  addVendorQuoteEntry,
  selectWinningVendorQuote,
  subscribeOrderVendorQuotes,
} from '../lib/crmStore';
import type {
  PurchaseOrderRecord,
  VendorQuoteRecord,
  VendorRecord,
} from '../types/crm';

interface LeadVendorQuotesPanelProps {
  uid: string;
  order: PurchaseOrderRecord;
  vendors: VendorRecord[];
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

function formatTime(ts: { toDate?: () => Date } | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface VendorThreadGroup {
  vendorId: string;
  vendorName: string;
  vendorPhone: string;
  latestQuote: VendorQuoteRecord | null;
  selectedQuote: VendorQuoteRecord | null;
  entries: VendorQuoteRecord[];
}

export function LeadVendorQuotesPanel({
  uid,
  order,
  vendors,
  onNotice,
  onError,
}: LeadVendorQuotesPanelProps) {
  const [quotes, setQuotes] = useState<VendorQuoteRecord[]>([]);
  const [showAddQuote, setShowAddQuote] = useState(false);
  const [quoteVendorId, setQuoteVendorId] = useState('');
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteDelivery, setQuoteDelivery] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);

  const [replyTargetVendorId, setReplyTargetVendorId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyVendorId, setSendingReplyVendorId] = useState<string | null>(null);
  const [selectingQuoteId, setSelectingQuoteId] = useState<string | null>(null);

  useEffect(() => {
    setQuotes([]);
    setReplyTargetVendorId(null);
    setShowAddQuote(false);
    const unsub = subscribeOrderVendorQuotes(uid, order.id, setQuotes);
    return unsub;
  }, [uid, order.id]);

  // Vendors that were targeted on this lead (plus all active vendors fallback)
  const contactedVendors = useMemo(() => {
    const active = vendors.filter((v) => v.active);
    const matchedNames = new Set(
      (order.matchedVendorNames || []).map((entry) => entry.split('(')[0].trim().toLowerCase())
    );
    const targeted = active.filter(
      (v) => v.id === order.vendorId || matchedNames.has(v.name.trim().toLowerCase())
    );
    return targeted.length > 0 ? targeted : active;
  }, [vendors, order.vendorId, order.matchedVendorNames]);

  useEffect(() => {
    if (!quoteVendorId || !vendors.some((v) => v.id === quoteVendorId)) {
      setQuoteVendorId(contactedVendors[0]?.id || vendors[0]?.id || '');
    }
  }, [contactedVendors, vendors, quoteVendorId]);

  const threadGroups = useMemo<VendorThreadGroup[]>(() => {
    const map = new Map<string, VendorThreadGroup>();
    for (const q of quotes) {
      const existing = map.get(q.vendorId);
      if (existing) {
        existing.entries.push(q);
        if (q.direction === 'inbound_quote') {
          existing.latestQuote = q;
        }
        if (q.selected) {
          existing.selectedQuote = q;
        }
      } else {
        map.set(q.vendorId, {
          vendorId: q.vendorId,
          vendorName: q.vendorName,
          vendorPhone: q.vendorPhone,
          latestQuote: q.direction === 'inbound_quote' ? q : null,
          selectedQuote: q.selected ? q : null,
          entries: [q],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.selectedQuote && !b.selectedQuote) return -1;
      if (!a.selectedQuote && b.selectedQuote) return 1;
      const pa = a.latestQuote?.quotedPrice || Number.MAX_SAFE_INTEGER;
      const pb = b.latestQuote?.quotedPrice || Number.MAX_SAFE_INTEGER;
      return pa - pb;
    });
  }, [quotes]);

  const lowestQuotePrice = useMemo(() => {
    const prices = threadGroups
      .map((g) => g.latestQuote?.quotedPrice || 0)
      .filter((p) => p > 0);
    return prices.length > 0 ? Math.min(...prices) : null;
  }, [threadGroups]);

  const waitingVendors = useMemo(() => {
    const quotedIds = new Set(threadGroups.map((g) => g.vendorId));
    return contactedVendors.filter((v) => !quotedIds.has(v.id));
  }, [contactedVendors, threadGroups]);

  function handleFillSampleQuote() {
    const vendor = vendors.find((v) => v.id === quoteVendorId) || contactedVendors[0];
    if (!vendor) return;
    const estPrice = Math.max(
      100,
      Math.round((vendor.unitPriceAvg || 45) * Math.max(1, order.quantity || 10))
    );
    const eta = `${vendor.leadTimeHours || 24} hrs`;
    setQuotePrice(String(estPrice));
    setQuoteDelivery(eta);
    setQuoteText(
      `Can supply ${order.itemSummary.slice(0, 90)} for $${estPrice.toLocaleString()} total. Dispatch in ${eta}.`
    );
  }

  async function handleAddQuoteSubmit(e: React.FormEvent) {
    e.preventDefault();
    const targetVendor = vendors.find((v) => v.id === quoteVendorId);
    if (!targetVendor) {
      onError('Select a vendor for this quote.');
      return;
    }
    const cleanText = quoteText.trim();
    if (!cleanText) {
      onError('Enter the vendor quote message.');
      return;
    }
    setSubmittingQuote(true);
    try {
      await addVendorQuoteEntry({
        uid,
        orderId: order.id,
        vendor: targetVendor,
        direction: 'inbound_quote',
        quotedPrice: Math.max(0, Number(quotePrice) || 0),
        deliveryTime: quoteDelivery.trim(),
        messageText: cleanText,
      });
      setQuotePrice('');
      setQuoteDelivery('');
      setQuoteText('');
      setShowAddQuote(false);
      onNotice(`Added quote from ${targetVendor.name} directly into ${order.orderNumber}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save vendor quote.');
    } finally {
      setSubmittingQuote(false);
    }
  }

  async function handleSendVendorReply(group: {
    vendorId: string;
    vendorName: string;
    vendorPhone: string;
  }) {
    const body = (replyDrafts[group.vendorId] || '').trim();
    if (!body) return;
    setSendingReplyVendorId(group.vendorId);
    try {
      await addVendorQuoteEntry({
        uid,
        orderId: order.id,
        vendor: {
          id: group.vendorId,
          name: group.vendorName,
          whatsappPhone: group.vendorPhone,
        },
        direction: 'outbound_reply',
        messageText: body,
      });
      setReplyDrafts((prev) => ({ ...prev, [group.vendorId]: '' }));
      setReplyTargetVendorId(null);
      onNotice(`Replied to ${group.vendorName} (${group.vendorPhone}) from ${order.orderNumber}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to send reply to vendor.');
    } finally {
      setSendingReplyVendorId(null);
    }
  }

  async function handleSelectQuote(quote: VendorQuoteRecord) {
    setSelectingQuoteId(quote.id);
    try {
      await selectWinningVendorQuote({
        uid,
        order,
        quote,
        allOrderQuotes: quotes,
      });
      onNotice(`Selected ${quote.vendorName} for ${order.orderNumber}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to select vendor quote.');
    } finally {
      setSelectingQuoteId(null);
    }
  }

  const isClosed = order.status === 'delivered' || order.status === 'cancelled';

  return (
    <div className="border-t border-slate-200 pt-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            Vendor Quotes & Replies ({threadGroups.length})
          </h4>
          <p className="text-[11px] text-slate-500">
            All vendor quotes for this enquiry land here — compare and reply without switching chats
          </p>
        </div>
        {!isClosed && (
          <button
            type="button"
            onClick={() => setShowAddQuote((s) => !s)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddQuote ? 'Close' : 'Add / Test Quote'}
          </button>
        )}
      </div>

      {showAddQuote && (
        <form
          onSubmit={(e) => void handleAddQuoteSubmit(e)}
          className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-slate-800">Log or simulate incoming vendor quote</span>
            <button
              type="button"
              onClick={handleFillSampleQuote}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
            >
              <Sparkles className="w-3 h-3" />
              Fill Sample Quote
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={quoteVendorId}
              onChange={(e) => setQuoteVendorId(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {vendors
                .filter((v) => v.active)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
            </select>

            <input
              type="number"
              min={0}
              step="any"
              value={quotePrice}
              onChange={(e) => setQuotePrice(e.target.value)}
              placeholder="Total price (e.g. 1140)"
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-tabular text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />

            <input
              type="text"
              value={quoteDelivery}
              onChange={(e) => setQuoteDelivery(e.target.value)}
              placeholder="Delivery (e.g. Tomorrow)"
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <textarea
            rows={2}
            value={quoteText}
            onChange={(e) => setQuoteText(e.target.value)}
            placeholder="Vendor's WhatsApp quote message (rate, stock availability, terms)..."
            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddQuote(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingQuote}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {submittingQuote ? 'Saving...' : 'Save Quote to Lead'}
            </button>
          </div>
        </form>
      )}

      {threadGroups.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-lg p-4 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-800">No vendor quotes received yet for {order.orderNumber}</div>
          <p>
            When vendors reply on WhatsApp (or you click <strong>Add / Test Quote</strong> above), all quotes and follow-up chats appear right here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {threadGroups.map((group) => {
            const price = group.latestQuote?.quotedPrice || 0;
            const isLowest = lowestQuotePrice !== null && price > 0 && price === lowestQuotePrice;
            const isSelected = Boolean(group.selectedQuote);
            const isReplyOpen = replyTargetVendorId === group.vendorId;

            return (
              <div
                key={group.vendorId}
                className={`border rounded-lg p-3 space-y-2.5 ${
                  isSelected
                    ? 'border-emerald-500 bg-emerald-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {/* Vendor Quote Header (Zero-pill clean metadata) */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {group.vendorName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span>{group.vendorPhone}</span>
                      {group.latestQuote?.deliveryTime && (
                        <>
                          <span>·</span>
                          <span>ETA: {group.latestQuote.deliveryTime}</span>
                        </>
                      )}
                      {isLowest && (
                        <>
                          <span>·</span>
                          <span className="font-sans font-semibold text-emerald-700">
                            Lowest quote
                          </span>
                        </>
                      )}
                      {isSelected && (
                        <>
                          <span>·</span>
                          <span className="font-sans font-semibold text-emerald-800">
                            Selected for deal
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {price > 0 && (
                      <div className="text-sm font-bold font-mono-tabular text-slate-900">
                        ${price.toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Chronological Mini-Thread with this Vendor on this Lead */}
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  {group.entries.map((entry) => {
                    const isOutbound = entry.direction === 'outbound_reply';
                    return (
                      <div
                        key={entry.id}
                        className={`text-xs rounded-md px-2.5 py-1.5 ${
                          isOutbound
                            ? 'bg-emerald-50 text-slate-900 ml-5 border border-emerald-200/70'
                            : 'bg-slate-50 text-slate-800 mr-3 border border-slate-200/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 mb-0.5">
                          <span className="font-medium text-slate-700">
                            {isOutbound ? 'You (WhatsApp Reply)' : `${group.vendorName} (Quote)`}
                          </span>
                          <span className="font-mono-tabular">{formatTime(entry.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap break-words leading-relaxed">
                          {entry.messageText}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Actions: Select Quote & Reply Directly to this Vendor */}
                {!isClosed && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      {group.latestQuote && !isSelected && (
                        <button
                          type="button"
                          disabled={selectingQuoteId === group.latestQuote.id}
                          onClick={() => void handleSelectQuote(group.latestQuote!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {selectingQuoteId === group.latestQuote.id ? 'Selecting...' : 'Select Quote'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setReplyTargetVendorId(isReplyOpen ? null : group.vendorId)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                      >
                        <MessageSquareReply className="w-3.5 h-3.5" />
                        {isReplyOpen ? 'Close Reply' : 'Reply on WhatsApp'}
                      </button>
                    </div>
                  </div>
                )}

                {isReplyOpen && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={replyDrafts[group.vendorId] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [group.vendorId]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSendVendorReply(group);
                        }
                      }}
                      placeholder={`Reply to ${group.vendorName}...`}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={
                        sendingReplyVendorId === group.vendorId ||
                        !(replyDrafts[group.vendorId] || '').trim()
                      }
                      onClick={() => void handleSendVendorReply(group)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      Send
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Awaiting Response Vendors — quick 1-click reply or log quote */}
      {waitingVendors.length > 0 && order.status !== 'draft' && !isClosed && (
        <div className="pt-1 space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500">
            Awaiting quote ({waitingVendors.length})
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/50">
            {waitingVendors.map((v) => {
              const isReplyOpen = replyTargetVendorId === v.id;
              return (
                <div key={v.id} className="px-3 py-2 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 truncate">
                      <span className="font-medium text-slate-800">{v.name}</span>
                      <span className="text-slate-400"> · </span>
                      <span className="font-mono-tabular text-slate-500">{v.whatsappPhone}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setQuoteVendorId(v.id);
                          setShowAddQuote(true);
                        }}
                        className="text-[11px] font-medium text-emerald-700 hover:underline"
                      >
                        Log Quote
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyTargetVendorId(isReplyOpen ? null : v.id)}
                        className="text-[11px] font-medium text-slate-700 hover:underline"
                      >
                        {isReplyOpen ? 'Close' : 'Follow Up'}
                      </button>
                    </div>
                  </div>
                  {isReplyOpen && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={replyDrafts[v.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [v.id]: e.target.value,
                          }))
                        }
                        placeholder={`Message ${v.name} on WhatsApp...`}
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <button
                        type="button"
                        disabled={
                          sendingReplyVendorId === v.id || !(replyDrafts[v.id] || '').trim()
                        }
                        onClick={() =>
                          void handleSendVendorReply({
                            vendorId: v.id,
                            vendorName: v.name,
                            vendorPhone: v.whatsappPhone,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Send className="w-3 h-3" />
                        Send
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
