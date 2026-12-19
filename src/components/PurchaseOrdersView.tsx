import { useEffect, useMemo, useState } from 'react';
import { Check, FileText, MessageSquare, PackageCheck, Search, Send } from 'lucide-react';
import { broadcastLeadToVendorCategory, updatePurchaseOrderStatus } from '../lib/crmStore';
import type { InvoiceRecord, OrderStatus, PurchaseOrderRecord, VendorRecord } from '../types/crm';
import { LeadVendorQuotesPanel } from './LeadVendorQuotesPanel';
import { VendorSelectorList } from './VendorSelectorList';

interface PurchaseOrdersViewProps {
  uid: string;
  orders: PurchaseOrderRecord[];
  vendors: VendorRecord[];
  invoices: InvoiceRecord[];
  focusedOrderId?: string | null;
  onOpenCustomerChat: (customerId: string) => void;
  onCreateOrOpenInvoice: (order: PurchaseOrderRecord) => void;
}

const STATUS_TABS: Array<{ key: 'all' | OrderStatus; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Ready to Send' },
  { key: 'ordered', label: 'Sent to Vendors' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'delivered', label: 'Completed' },
];

export function PurchaseOrdersView({
  uid,
  orders,
  vendors,
  invoices,
  focusedOrderId,
  onOpenCustomerChat,
  onCreateOrOpenInvoice,
}: PurchaseOrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(focusedOrderId || null);

  useEffect(() => {
    if (focusedOrderId) {
      setSelectedOrderId(focusedOrderId);
    }
  }, [focusedOrderId]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [requirementText, setRequirementText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);

  const categoryGroups = useMemo(() => {
    const map = new Map<string, VendorRecord[]>();
    for (const v of activeVendors) {
      const cat = v.category.trim() || 'Uncategorized';
      const list = map.get(cat) || [];
      list.push(v);
      map.set(cat, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [activeVendors]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((po) => {
      if (statusFilter !== 'all' && po.status !== statusFilter) return false;
      if (!q) return true;
      return (
        po.orderNumber.toLowerCase().includes(q) ||
        po.customerName.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        po.itemSummary.toLowerCase().includes(q) ||
        po.matchReason.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const metrics = useMemo(() => {
    const pendingSend = orders.filter((o) => o.status === 'draft').length;
    const sentToVendors = orders.filter((o) => o.status === 'ordered').length;
    const confirmedOrDelivered = orders.filter(
      (o) => o.status === 'confirmed' || o.status === 'delivered'
    ).length;
    return { pendingSend, sentToVendors, confirmedOrDelivered };
  }, [orders]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || filtered[0] || orders[0] || null,
    [orders, filtered, selectedOrderId]
  );

  function getVendorsForCategory(cat: string): VendorRecord[] {
    if (cat === '__all__') return activeVendors;
    return categoryGroups.find(([c]) => c === cat)?.[1] || [];
  }

  useEffect(() => {
    if (!selectedOrder) return;
    setRequirementText(selectedOrder.itemSummary);
    const matched = categoryGroups.find(
      ([cat]) => cat.toLowerCase() === (selectedOrder.matchReason || '').trim().toLowerCase()
    );
    let initialCat = categoryGroups[0]?.[0] || '__all__';
    if (matched) {
      initialCat = matched[0];
    } else {
      const linked = activeVendors.find((v) => v.id === selectedOrder.vendorId);
      if (linked) initialCat = linked.category;
    }
    setSelectedCategory(initialCat);
    const initialList =
      initialCat === '__all__'
        ? activeVendors
        : categoryGroups.find(([c]) => c === initialCat)?.[1] || [];
    setSelectedVendorIds(initialList.map((v) => v.id));
  }, [selectedOrder?.id, categoryGroups, activeVendors, selectedOrder]);

  function handleCategoryChange(nextCategory: string) {
    setSelectedCategory(nextCategory);
    const nextList = getVendorsForCategory(nextCategory);
    setSelectedVendorIds(nextList.map((v) => v.id));
  }

  const categoryPool = useMemo(
    () => (selectedCategory === '__all__' ? activeVendors : categoryGroups.find(([c]) => c === selectedCategory)?.[1] || []),
    [selectedCategory, activeVendors, categoryGroups]
  );

  const selectedTargetVendors = useMemo(() => {
    const idSet = new Set(selectedVendorIds);
    return activeVendors.filter((v) => idSet.has(v.id));
  }, [activeVendors, selectedVendorIds]);

  function getSendButtonLabel(order: PurchaseOrderRecord): string {
    if (busyId === order.id) return 'Sending...';
    const count = selectedTargetVendors.length;
    if (count === 0) return 'Select at least 1 vendor';
    const prefix = order.status === 'draft' ? 'Send to' : 'Send Again to';
    if (count === 1) return `${prefix} ${selectedTargetVendors[0].name}`;
    if (count === categoryPool.length && categoryPool.length > 1) {
      return `${prefix} All ${count} Vendors`;
    }
    return `${prefix} ${count} Selected Vendors`;
  }

  async function handleBroadcast(order: PurchaseOrderRecord) {
    const textToSend = requirementText.trim();
    if (selectedTargetVendors.length === 0) {
      setErrorMsg('Please select at least 1 vendor to send to.');
      return;
    }
    if (!textToSend) {
      setErrorMsg('Please enter what the customer needs before sending.');
      return;
    }

    setBusyId(order.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const result = await broadcastLeadToVendorCategory({
        order,
        category: selectedCategory || selectedTargetVendors[0].category,
        requirementText: textToSend,
        categoryVendors: selectedTargetVendors,
      });
      setSuccessMsg(
        `Sent to ${result.sentCount} vendor${result.sentCount === 1 ? '' : 's'} (${selectedTargetVendors
          .map((v) => v.name)
          .join(', ')}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send to vendors.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Requests</div>
          <div className="text-2xl font-semibold text-slate-900 font-mono-tabular mt-1">
            {orders.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Ready to Send</div>
          <div className="text-2xl font-semibold text-amber-700 font-mono-tabular mt-1">
            {metrics.pendingSend}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Sent to Vendors</div>
          <div className="text-2xl font-semibold text-emerald-700 font-mono-tabular mt-1">
            {metrics.sentToVendors + metrics.confirmedOrDelivered}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Vendor Categories</div>
          <div className="text-2xl font-semibold text-slate-900 font-mono-tabular mt-1">
            {categoryGroups.length}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between">
          <span>{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Side-by-Side Workspace: Requests List (Left) + Lead Quotes & Send Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer or item..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">No requests in this view</p>
              <p className="text-xs text-slate-500">
                Customer WhatsApp messages automatically show up here so you can pick the vendor(s) you prefer.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((po) => {
                const isSelected = selectedOrder?.id === po.id;
                return (
                  <button
                    key={po.id}
                    type="button"
                    onClick={() => setSelectedOrderId(po.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start justify-between gap-4 ${
                      isSelected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{po.customerName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-tabular text-slate-500">{po.orderNumber}</span>
                      </div>
                      <p className="text-xs text-slate-700 line-clamp-2">{po.itemSummary}</p>
                      <div className="text-[11px] text-slate-500">
                        {po.vendorName} · {po.matchedVendorNames.length} vendor
                        {po.matchedVendorNames.length === 1 ? '' : 's'}
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <div
                        className={`text-xs font-medium ${
                          po.status === 'delivered' || po.status === 'confirmed'
                            ? 'text-emerald-700'
                            : po.status === 'ordered'
                              ? 'text-amber-700'
                              : po.status === 'cancelled'
                                ? 'text-red-700'
                                : 'text-slate-800'
                        }`}
                      >
                        {po.status === 'draft'
                          ? 'Ready to Send'
                          : po.status === 'ordered'
                            ? 'Sent to Vendors'
                            : po.status === 'delivered'
                              ? 'Completed'
                              : po.status.charAt(0).toUpperCase() + po.status.slice(1)}
                      </div>
                      <div className="text-[11px] text-slate-400 capitalize">{po.urgency}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Sticky Panel: Compare Vendors, View All Vendor Quotes & Reply */}
        <div className="lg:col-span-6 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {selectedOrder ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {selectedOrder.customerName} ·{' '}
                    <span className="font-mono-tabular text-slate-600">{selectedOrder.orderNumber}</span>
                  </h3>
                  <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                    {selectedOrder.customerPhone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCustomerChat(selectedOrder.customerId)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Open Chat
                </button>
              </div>

              <div className="space-y-1.5 text-xs">
                <label className="block font-medium text-slate-700">
                  1. Message to send to vendors
                </label>
                <textarea
                  rows={3}
                  value={requirementText}
                  disabled={selectedOrder.status === 'delivered' || selectedOrder.status === 'cancelled'}
                  onChange={(e) => setRequirementText(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-75"
                />
              </div>

              <VendorSelectorList
                activeVendors={activeVendors}
                categoryGroups={categoryGroups}
                selectedCategory={selectedCategory}
                onSelectCategory={handleCategoryChange}
                selectedVendorIds={selectedVendorIds}
                onChangeSelectedVendorIds={setSelectedVendorIds}
                disabled={selectedOrder.status === 'delivered' || selectedOrder.status === 'cancelled'}
                maxHeightClass="max-h-60"
              />

              {selectedOrder.status !== 'draft' && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                  {selectedOrder.dispatchNote}
                </div>
              )}

              <div className="space-y-2 pt-1">
                {selectedOrder.status !== 'delivered' && selectedOrder.status !== 'cancelled' && (
                  <button
                    type="button"
                    disabled={busyId === selectedOrder.id || selectedTargetVendors.length === 0}
                    onClick={() => void handleBroadcast(selectedOrder)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {getSendButtonLabel(selectedOrder)}
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {selectedOrder.status === 'ordered' && (
                    <button
                      type="button"
                      onClick={() => void updatePurchaseOrderStatus(selectedOrder.id, 'confirmed')}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Vendor Confirmed
                    </button>
                  )}
                  {selectedOrder.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => void updatePurchaseOrderStatus(selectedOrder.id, 'delivered')}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Mark Completed
                    </button>
                  )}
                  {selectedOrder.status !== 'cancelled' && (() => {
                    const existingInv = invoices.find((inv) => inv.orderId === selectedOrder.id);
                    return (
                      <button
                        type="button"
                        onClick={() => onCreateOrOpenInvoice(selectedOrder)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {existingInv ? `Open ${existingInv.dmNumber}` : 'Generate Invoice'}
                      </button>
                    );
                  })()}
                  {selectedOrder.status !== 'delivered' && selectedOrder.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => void updatePurchaseOrderStatus(selectedOrder.id, 'cancelled')}
                      className="px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <LeadVendorQuotesPanel
                uid={uid}
                order={selectedOrder}
                vendors={vendors}
                onNotice={(msg) => {
                  setErrorMsg(null);
                  setSuccessMsg(msg);
                }}
                onError={(msg) => {
                  setSuccessMsg(null);
                  setErrorMsg(msg);
                }}
              />
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Select a customer request on the left to compare vendors and send.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
