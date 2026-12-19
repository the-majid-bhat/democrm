import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  FileText,
  MessageSquare,
  PackageCheck,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import {
  broadcastLeadToVendorCategory,
  markCustomerRead,
  processInboundWhatsAppMessage,
  sendOutboundWhatsAppReply,
  updatePurchaseOrderStatus,
} from '../lib/crmStore';
import type {
  CrmSettingsRecord,
  CustomerRecord,
  InvoiceRecord,
  PurchaseOrderRecord,
  VendorRecord,
  WhatsAppMessageRecord,
} from '../types/crm';
import { VendorSelectorList } from './VendorSelectorList';

interface WhatsAppInboxViewProps {
  uid: string;
  customers: CustomerRecord[];
  selectedCustomerId: string | null;
  onSelectCustomer: (customerId: string) => void;
  messages: WhatsAppMessageRecord[];
  vendors: VendorRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  invoices: InvoiceRecord[];
  settings: CrmSettingsRecord;
  onOpenSimulateModal: () => void;
  onNavigateToOrders: () => void;
  onOpenOrderQuotes: (orderId: string) => void;
  onCreateOrOpenInvoice: (order: PurchaseOrderRecord) => void;
}

function formatTime(ts: { toDate?: () => Date } | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function WhatsAppInboxView({
  uid,
  customers,
  selectedCustomerId,
  onSelectCustomer,
  messages,
  vendors,
  purchaseOrders,
  invoices,
  settings,
  onOpenSimulateModal,
  onNavigateToOrders,
  onOpenOrderQuotes,
  onCreateOrOpenInvoice,
}: WhatsAppInboxViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [composerMode, setComposerMode] = useState<'outbound' | 'simulate_inbound'>('outbound');
  const [composerText, setComposerText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [broadcastNotice, setBroadcastNotice] = useState<string | null>(null);
  const [sendingOrderId, setSendingOrderId] = useState<string | null>(null);
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, string>>({});
  const [vendorSelectionOverrides, setVendorSelectionOverrides] = useState<Record<string, string[]>>({});
  const [requirementOverrides, setRequirementOverrides] = useState<Record<string, string>>({});

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || customers[0] || null,
    [customers, selectedCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q)
    );
  }, [customers, searchQuery]);

  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return purchaseOrders.filter((po) => po.customerId === selectedCustomer.id);
  }, [purchaseOrders, selectedCustomer]);

  const latestAnalyzedMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].direction === 'inbound' && messages[i].detectedNeedsSummary) {
        return messages[i];
      }
    }
    return null;
  }, [messages]);

  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);

  const categoryGroups = useMemo(() => {
    const map = new Map<string, VendorRecord[]>();
    for (const v of activeVendors) {
      const key = v.category.trim() || 'Uncategorized';
      const list = map.get(key) || [];
      list.push(v);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [activeVendors]);

  function getDefaultCategoryForOrder(po: PurchaseOrderRecord): string {
    const override = categoryOverrides[po.id];
    if (override && (override === '__all__' || categoryGroups.some(([cat]) => cat === override))) {
      return override;
    }
    const matched = categoryGroups.find(
      ([cat]) => cat.toLowerCase() === (po.matchReason || '').trim().toLowerCase()
    );
    if (matched) return matched[0];
    const linkedVendor = activeVendors.find((v) => v.id === po.vendorId);
    if (linkedVendor) return linkedVendor.category;
    return categoryGroups[0]?.[0] || '__all__';
  }

  function getCategoryPool(cat: string): VendorRecord[] {
    if (cat === '__all__') return activeVendors;
    return categoryGroups.find(([c]) => c === cat)?.[1] || [];
  }

  function getSelectedVendorIdsForOrder(po: PurchaseOrderRecord, chosenCategory: string): string[] {
    const custom = vendorSelectionOverrides[po.id];
    if (custom) return custom;
    return getCategoryPool(chosenCategory).map((v) => v.id);
  }

  async function handleSelectThread(customer: CustomerRecord) {
    onSelectCustomer(customer.id);
    setErrorBanner(null);
    setBroadcastNotice(null);
    if (customer.unreadCount > 0) {
      try {
        await markCustomerRead(customer.id);
      } catch (err) {
        console.error(err);
      }
    }
  }

  async function handleComposerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCustomer || !composerText.trim() || isProcessing) return;

    const text = composerText.trim();
    setErrorBanner(null);
    setBroadcastNotice(null);
    setIsProcessing(true);

    try {
      if (composerMode === 'outbound') {
        await sendOutboundWhatsAppReply(uid, selectedCustomer, text);
        setComposerText('');
      } else {
        await processInboundWhatsAppMessage({
          uid,
          customerPhone: selectedCustomer.phone,
          customerName: selectedCustomer.name,
          customerCompany: selectedCustomer.company,
          messageText: text,
          existingCustomers: customers,
          vendors,
          settings,
        });
        setComposerText('');
        setBroadcastNotice('Found what the customer needs! Pick vendor(s) on the right to send.');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to send or read message.');
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleReanalyzeMessage(msg: WhatsAppMessageRecord) {
    if (!selectedCustomer || isProcessing) return;
    setErrorBanner(null);
    setBroadcastNotice(null);
    setIsProcessing(true);
    try {
      await processInboundWhatsAppMessage({
        uid,
        customerPhone: selectedCustomer.phone,
        customerName: selectedCustomer.name,
        customerCompany: selectedCustomer.company,
        messageText: msg.body,
        waMessageId: `recheck_${Date.now()}`,
        existingCustomers: customers,
        vendors,
        settings,
      });
      setBroadcastNotice('Re-checked customer message and refreshed the request on the right.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not re-check message.');
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleBroadcastCategory(po: PurchaseOrderRecord) {
    const selectedCategory = getDefaultCategoryForOrder(po);
    const chosenIds = new Set(getSelectedVendorIdsForOrder(po, selectedCategory));
    const targetVendors = activeVendors.filter((v) => chosenIds.has(v.id));
    const requirementText = (requirementOverrides[po.id] ?? po.itemSummary).trim();

    if (targetVendors.length === 0) {
      setErrorBanner('Please select at least 1 vendor before sending.');
      return;
    }
    if (!requirementText) {
      setErrorBanner('Please enter what the customer needs before sending.');
      return;
    }

    setSendingOrderId(po.id);
    setErrorBanner(null);
    setBroadcastNotice(null);
    try {
      const result = await broadcastLeadToVendorCategory({
        order: po,
        category: selectedCategory || targetVendors[0].category,
        requirementText,
        categoryVendors: targetVendors,
      });
      setBroadcastNotice(
        `Sent to ${result.sentCount} vendor${result.sentCount === 1 ? '' : 's'} (${targetVendors
          .map((v) => v.name)
          .join(', ')}).`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to send to vendors.');
    } finally {
      setSendingOrderId(null);
    }
  }

  if (customers.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-xl mx-auto mt-10 space-y-4">
        <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-700">
          <MessageSquare className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-semibold text-slate-900">No customer messages yet</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Try sending a test customer message to see how RelayDesk pulls out what they need so you can pick your preferred vendor(s).
        </p>
        <button
          type="button"
          onClick={onOpenSimulateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Test Message
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-128px)] min-h-[600px]">
      {/* Column 1: Customer Chats */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Customer Chats</h2>
            <button
              type="button"
              onClick={onOpenSimulateModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Chat
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, company..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredCustomers.map((customer) => {
            const isActive = selectedCustomer?.id === customer.id;
            return (
              <button
                key={customer.id}
                type="button"
                onClick={() => void handleSelectThread(customer)}
                className={`w-full text-left px-3.5 py-3 transition-colors flex items-start gap-3 ${
                  isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {getInitials(customer.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {customer.name}
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                      {formatTime(customer.lastMessageAt)}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 truncate mt-0.5">
                    {customer.phone} · {customer.company || customer.segment}
                  </div>
                  <p className="text-xs text-slate-600 truncate mt-1">
                    {customer.lastMessagePreview}
                  </p>
                  {customer.unreadCount > 0 && (
                    <div className="text-[11px] font-medium text-emerald-700 mt-1">
                      {customer.unreadCount} unread
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Column 2: WhatsApp Conversation */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        {selectedCustomer ? (
          <>
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  {selectedCustomer.name}
                </h2>
                <p className="text-xs text-slate-500 font-mono-tabular truncate">
                  {selectedCustomer.phone} · {selectedCustomer.company || 'Direct'}
                </p>
              </div>
              <span className="text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                WhatsApp Ready
              </span>
            </div>

            {errorBanner && (
              <div className="mx-4 mt-3 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center justify-between gap-3">
                <span>{errorBanner}</span>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-red-700 font-medium hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {broadcastNotice && (
              <div className="mx-4 mt-3 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-3">
                <span>{broadcastNotice}</span>
                <button
                  type="button"
                  onClick={() => setBroadcastNotice(null)}
                  className="text-emerald-800 font-medium hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
              {messages.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-500">
                  No messages yet. Type a reply or test a customer message below.
                </div>
              ) : (
                messages.map((msg) => {
                  const isInbound = msg.direction === 'inbound';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isInbound ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border ${
                          isInbound
                            ? 'bg-white border-slate-200 text-slate-900'
                            : 'bg-emerald-50 border-emerald-200 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500 mb-1">
                          <span className="font-medium text-slate-700">{msg.senderName}</span>
                          <span className="font-mono-tabular">{formatTime(msg.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>

                        {isInbound && msg.detectedNeedsSummary && (
                          <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-emerald-800">
                                {msg.analysisStatus === 'ordered'
                                  ? 'Sent to Vendors'
                                  : msg.analysisStatus === 'manual_review'
                                    ? 'Needs Review'
                                    : 'Needs Found — Ready to Send'}
                              </span>
                              <button
                                type="button"
                                disabled={isProcessing}
                                onClick={() => void handleReanalyzeMessage(msg)}
                                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Re-scan
                              </button>
                            </div>
                            <p className="text-slate-700">{msg.detectedNeedsSummary}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleComposerSubmit} className="p-3.5 border-t border-slate-200 bg-white space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setComposerMode('outbound')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      composerMode === 'outbound'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Reply to {selectedCustomer.name.split(' ')[0]}
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('simulate_inbound')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      composerMode === 'simulate_inbound'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Test Customer Message
                  </button>
                </div>
              </div>

              <div className="flex items-end gap-2">
                <textarea
                  rows={3}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder={
                    composerMode === 'outbound'
                      ? `Write a WhatsApp message to ${selectedCustomer.name}...`
                      : `Simulate what ${selectedCustomer.name} asked for (e.g. "Need 20 boxes of thermal labels")...`
                  }
                  className="flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={isProcessing || !composerText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Working...
                    </>
                  ) : composerMode === 'outbound' ? (
                    <>
                      <Send className="w-4 h-4" />
                      Send Reply
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Find Needs
                    </>
                  )}
                </button>
              </div>
            </form>
          </>
        ) : null}
      </section>

      {/* Column 3: Plain-English Compare & Pick Vendor(s) Panel */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Send to Vendors</h2>
            <p className="text-xs text-slate-500">Compare price & speed, pick 1, some, or all</p>
          </div>
          <button
            type="button"
            onClick={onNavigateToOrders}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
          >
            All Requests
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {customerOrders.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-lg p-4 space-y-2 text-xs text-slate-600">
              <div className="font-medium text-slate-900">No vendor requests for this chat yet</div>
              <p>
                When a customer asks for products or materials, RelayDesk automatically pulls out their requirement so you can compare vendor prices and send.
              </p>
              {latestAnalyzedMessage && (
                <div className="pt-2 border-t border-slate-200 text-slate-700">
                  Latest note: {latestAnalyzedMessage.detectedNeedsSummary}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {customerOrders.slice(0, 5).map((po) => {
                const chosenCategory = getDefaultCategoryForOrder(po);
                const categoryPool = getCategoryPool(chosenCategory);
                const selectedIds = getSelectedVendorIdsForOrder(po, chosenCategory);
                const chosenSet = new Set(selectedIds);
                const chosenVendors = activeVendors.filter((v) => chosenSet.has(v.id));
                const reqValue = requirementOverrides[po.id] ?? po.itemSummary;
                const isDraft = po.status === 'draft';

                const buttonLabel =
                  sendingOrderId === po.id
                    ? 'Sending...'
                    : chosenVendors.length === 0
                      ? 'Select at least 1 vendor'
                      : chosenVendors.length === 1
                        ? `Send to ${chosenVendors[0].name}`
                        : chosenVendors.length === categoryPool.length && categoryPool.length > 1
                          ? `Send to All ${chosenVendors.length} Vendors`
                          : `Send to ${chosenVendors.length} Selected Vendors`;

                return (
                  <div key={po.id} className="border border-slate-200 rounded-lg p-3.5 space-y-3 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono-tabular font-semibold text-slate-900">
                        {po.orderNumber}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          po.status === 'delivered' || po.status === 'confirmed'
                            ? 'text-emerald-700'
                            : po.status === 'ordered'
                              ? 'text-amber-700'
                              : po.status === 'cancelled'
                                ? 'text-red-700'
                                : 'text-slate-700'
                        }`}
                      >
                        {po.status === 'draft'
                          ? 'Ready to Send'
                          : po.status === 'ordered'
                            ? 'Sent to Vendors'
                            : po.status === 'delivered'
                              ? 'Completed'
                              : po.status.charAt(0).toUpperCase() + po.status.slice(1)}
                      </span>
                    </div>

                    {isDraft ? (
                      <>
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            1. What the customer needs
                          </label>
                          <textarea
                            rows={3}
                            value={reqValue}
                            onChange={(e) =>
                              setRequirementOverrides((prev) => ({
                                ...prev,
                                [po.id]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>

                        <VendorSelectorList
                          activeVendors={activeVendors}
                          categoryGroups={categoryGroups}
                          selectedCategory={chosenCategory}
                          onSelectCategory={(nextCat) => {
                            setCategoryOverrides((prev) => ({
                              ...prev,
                              [po.id]: nextCat,
                            }));
                            setVendorSelectionOverrides((prev) => ({
                              ...prev,
                              [po.id]: getCategoryPool(nextCat).map((v) => v.id),
                            }));
                          }}
                          selectedVendorIds={selectedIds}
                          onChangeSelectedVendorIds={(nextIds) =>
                            setVendorSelectionOverrides((prev) => ({
                              ...prev,
                              [po.id]: nextIds,
                            }))
                          }
                          maxHeightClass="max-h-52"
                        />

                        <button
                          type="button"
                          disabled={sendingOrderId === po.id || chosenVendors.length === 0}
                          onClick={() => void handleBroadcastCategory(po)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {buttonLabel}
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="text-xs text-slate-900 font-medium">{po.itemSummary}</div>
                        <div className="text-[11px] text-slate-500">
                          {po.vendorName}
                        </div>
                        <p className="text-[11px] text-slate-600">{po.dispatchNote}</p>

                        <div className="flex items-center flex-wrap gap-2 pt-1">
                          {po.status === 'ordered' && (
                            <button
                              type="button"
                              onClick={() => void updatePurchaseOrderStatus(po.id, 'confirmed')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Vendor Confirmed
                            </button>
                          )}
                          {po.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => void updatePurchaseOrderStatus(po.id, 'delivered')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              Mark Completed
                            </button>
                          )}
                          {po.status !== 'cancelled' && (() => {
                            const existingInv = invoices.find((inv) => inv.orderId === po.id);
                            return (
                              <button
                                type="button"
                                onClick={() => onCreateOrOpenInvoice(po)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                {existingInv ? `Open ${existingInv.dmNumber}` : 'Generate Invoice'}
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => onOpenOrderQuotes(po.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors"
                          >
                            Quotes & Reply
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {latestAnalyzedMessage && latestAnalyzedMessage.detectedItems.length > 0 && (
            <div className="border-t border-slate-200 pt-3 space-y-1.5">
              <div className="text-xs font-medium text-slate-500">Detected Items</div>
              <ul className="space-y-1 text-xs text-slate-700">
                {latestAnalyzedMessage.detectedItems.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
