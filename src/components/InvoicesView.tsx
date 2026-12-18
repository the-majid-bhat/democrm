import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  FileText,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  buildEmptyInvoiceDraft,
  deleteInvoice,
  saveInvoice,
  sendOutboundWhatsAppReply,
  updateInvoiceStatus,
} from '../lib/crmStore';
import type {
  CustomerRecord,
  InvoiceLineItem,
  InvoiceRecord,
  InvoiceStatus,
} from '../types/crm';

export type EditableInvoiceDraft = Omit<
  InvoiceRecord,
  'id' | 'createdAt' | 'updatedAt'
> & { id?: string };

interface InvoicesViewProps {
  uid: string;
  invoices: InvoiceRecord[];
  customers: CustomerRecord[];
  selectedInvoiceId: string | null;
  onSelectInvoiceId: (id: string | null) => void;
  pendingDraft: EditableInvoiceDraft | null;
  onClearPendingDraft: () => void;
  onOpenCustomerChat: (customerId: string) => void;
}

function toEditableDraft(inv: InvoiceRecord): EditableInvoiceDraft {
  return {
    id: inv.id,
    ownerId: inv.ownerId,
    dmNumber: inv.dmNumber,
    invoiceDate: inv.invoiceDate,
    customerId: inv.customerId,
    orderId: inv.orderId,
    sellerName: inv.sellerName,
    sellerGstin: inv.sellerGstin,
    sellerDealsIn: inv.sellerDealsIn,
    jurisdiction: inv.jurisdiction,
    buyerBillTo: inv.buyerBillTo,
    buyerPhone: inv.buyerPhone,
    consigneeShipTo: inv.consigneeShipTo,
    despatchFrom: inv.despatchFrom,
    vehicleNo: inv.vehicleNo,
    transport: inv.transport,
    items: inv.items.map((it) => ({ ...it })),
    loadingCharge: inv.loadingCharge,
    freightCharge: inv.freightCharge,
    subTotal: inv.subTotal,
    grandTotal: inv.grandTotal,
    totalWeight: inv.totalWeight,
    status: inv.status,
  };
}

function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? rounded.toLocaleString('en-IN')
    : rounded.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function createBlankRow(nextSr: string): InvoiceLineItem {
  return {
    srNo: nextSr,
    product: '',
    colour: '',
    company: '',
    sectionSizeWeight: '',
    quantityBp: '',
    quantityWeight: 0,
    quantityWeightUnit: '',
    rate: 0,
    amount: 0,
  };
}

function formatWhatsAppInvoiceText(draft: EditableInvoiceDraft, totals: {
  subTotal: number;
  grandTotal: number;
  totalWeight: number;
}): string {
  const lines = [
    `*${draft.sellerName || 'USHA SALES CORPORATION'}*`,
    `Delivery Challan / Invoice: *${draft.dmNumber}* (${draft.invoiceDate})`,
    `Buyer: ${draft.buyerBillTo || 'Customer'}`,
  ];
  if (draft.vehicleNo) lines.push(`Vehicle #: ${draft.vehicleNo}`);
  if (draft.transport) lines.push(`Transport: ${draft.transport}`);
  lines.push('');
  lines.push('*Items:*');
  draft.items.forEach((it, idx) => {
    if (!it.product.trim() && it.amount <= 0) return;
    const qtyParts = [
      it.quantityBp ? it.quantityBp : '',
      it.quantityWeight > 0 ? `${it.quantityWeight}${it.quantityWeightUnit || 'kg'}` : '',
    ]
      .filter(Boolean)
      .join(' / ');
    const ratePart = it.rate > 0 ? ` @ ${formatAmount(it.rate)}` : '';
    lines.push(
      `${idx + 1}. ${it.product || 'Item'}${qtyParts ? ` (${qtyParts})` : ''}${ratePart} = Rs. ${formatAmount(it.amount)}`
    );
  });
  lines.push('');
  if (totals.totalWeight > 0) lines.push(`Total Weight: ${formatAmount(totals.totalWeight)} kg`);
  if (draft.loadingCharge > 0) lines.push(`Loading (L): Rs. ${formatAmount(draft.loadingCharge)}`);
  if (draft.freightCharge > 0) lines.push(`Freight (Bhada): Rs. ${formatAmount(draft.freightCharge)}`);
  lines.push(`*Grand Total: Rs. ${formatAmount(totals.grandTotal)} /=*`);
  return lines.join('\n');
}

export function InvoicesView({
  uid,
  invoices,
  customers,
  selectedInvoiceId,
  onSelectInvoiceId,
  pendingDraft,
  onClearPendingDraft,
  onOpenCustomerChat,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [draft, setDraft] = useState<EditableInvoiceDraft>(() => buildEmptyInvoiceDraft(uid));
  const [saving, setSaving] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedBill, setCopiedBill] = useState(false);

  useEffect(() => {
    if (pendingDraft) {
      setDraft(pendingDraft);
      setPreviewMode(false);
      setNotice('Pre-filled invoice from deal. Add vehicle #, weight, rates, or charges and save.');
      setErrorMsg(null);
      return;
    }

    const found = selectedInvoiceId
      ? invoices.find((inv) => inv.id === selectedInvoiceId)
      : invoices[0];

    if (found) {
      setDraft(toEditableDraft(found));
    } else if (invoices.length === 0) {
      setDraft(buildEmptyInvoiceDraft(uid));
    }
  }, [pendingDraft, selectedInvoiceId, invoices, uid]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter(
      (inv) =>
        inv.dmNumber.toLowerCase().includes(q) ||
        inv.buyerBillTo.toLowerCase().includes(q) ||
        inv.vehicleNo.toLowerCase().includes(q) ||
        inv.items.some((it) => it.product.toLowerCase().includes(q))
    );
  }, [invoices, search]);

  const totals = useMemo(() => {
    const totalWeight =
      Math.round(
        draft.items.reduce((sum, it) => sum + (Number(it.quantityWeight) || 0), 0) * 100
      ) / 100;
    const subTotal =
      Math.round(draft.items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0) * 100) /
      100;
    const loading = Math.max(0, Number(draft.loadingCharge) || 0);
    const freight = Math.max(0, Number(draft.freightCharge) || 0);
    const grandTotal = Math.round((subTotal + loading + freight) * 100) / 100;
    return { totalWeight, subTotal, grandTotal };
  }, [draft.items, draft.loadingCharge, draft.freightCharge]);

  const linkedCustomer = useMemo(() => {
    if (draft.customerId) {
      const byId = customers.find((c) => c.id === draft.customerId);
      if (byId) return byId;
    }
    const cleanPhone = draft.buyerPhone.replace(/[^\d]/g, '');
    if (cleanPhone) {
      return customers.find((c) => c.phone.replace(/[^\d]/g, '') === cleanPhone) || null;
    }
    return null;
  }, [customers, draft.customerId, draft.buyerPhone]);

  function handleSelectExisting(inv: InvoiceRecord) {
    onClearPendingDraft();
    onSelectInvoiceId(inv.id);
    setNotice(null);
    setErrorMsg(null);
  }

  function handleNewBlankInvoice() {
    onClearPendingDraft();
    onSelectInvoiceId(null);
    setDraft(buildEmptyInvoiceDraft(uid));
    setPreviewMode(false);
    setNotice('Started a new blank Delivery Memo / Invoice.');
    setErrorMsg(null);
  }

  function handleSelectCustomerLink(custId: string) {
    if (!custId) {
      setDraft((prev) => ({ ...prev, customerId: '' }));
      return;
    }
    const cust = customers.find((c) => c.id === custId);
    if (!cust) return;
    setDraft((prev) => ({
      ...prev,
      customerId: cust.id,
      buyerBillTo: cust.company ? `${cust.name} (${cust.company})` : cust.name,
      buyerPhone: cust.phone,
      consigneeShipTo: prev.consigneeShipTo || cust.company || cust.name,
    }));
  }

  function updateItem(index: number, patch: Partial<InvoiceLineItem>) {
    setDraft((prev) => {
      const nextItems = prev.items.map((row, idx) => {
        if (idx !== index) return row;
        const merged: InvoiceLineItem = { ...row, ...patch };
        const weightChanged = 'quantityWeight' in patch;
        const rateChanged = 'rate' in patch;
        const amountChanged = 'amount' in patch;

        if ((weightChanged || rateChanged) && !amountChanged) {
          const w = Number(merged.quantityWeight) || 0;
          const r = Number(merged.rate) || 0;
          if (w > 0) {
            merged.amount = Math.round(w * r * 100) / 100;
          } else if (rateChanged && w === 0 && r > 0 && row.amount === row.rate) {
            merged.amount = r;
          }
        }
        return merged;
      });
      return { ...prev, items: nextItems };
    });
  }

  function handleAddRow() {
    setDraft((prev) => ({
      ...prev,
      items: [...prev.items, createBlankRow('')],
    }));
  }

  function handleRemoveRow(index: number) {
    setDraft((prev) => {
      if (prev.items.length <= 1) {
        return { ...prev, items: [createBlankRow('1')] };
      }
      return {
        ...prev,
        items: prev.items.filter((_, idx) => idx !== index),
      };
    });
  }

  async function handleSave(nextStatus?: InvoiceStatus): Promise<string | null> {
    if (!draft.buyerBillTo.trim()) {
      setErrorMsg('Please enter Buyer (Bill to) name before saving.');
      return null;
    }
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const savedId = await saveInvoice(uid, {
        ...draft,
        status: nextStatus || draft.status,
        subTotal: totals.subTotal,
        grandTotal: totals.grandTotal,
        totalWeight: totals.totalWeight,
      });
      onClearPendingDraft();
      onSelectInvoiceId(savedId);
      setDraft((prev) => ({
        ...prev,
        id: savedId,
        status: nextStatus || prev.status,
        subTotal: totals.subTotal,
        grandTotal: totals.grandTotal,
        totalWeight: totals.totalWeight,
      }));
      setNotice(`Saved invoice ${draft.dmNumber}.`);
      return savedId;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save invoice.');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(status: InvoiceStatus) {
    if (!draft.id) {
      await handleSave(status);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await updateInvoiceStatus(draft.id, status);
      setDraft((prev) => ({ ...prev, status }));
      setNotice(`Invoice ${draft.dmNumber} marked as ${status}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update invoice status.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!draft.id) {
      handleNewBlankInvoice();
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await deleteInvoice(draft.id);
      onClearPendingDraft();
      onSelectInvoiceId(null);
      setNotice(`Deleted invoice ${draft.dmNumber}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete invoice.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendWhatsAppBill() {
    if (!linkedCustomer) {
      setErrorMsg(
        'Link this invoice to a customer chat (using the Buyer dropdown) or use "Copy Bill Text" to share on WhatsApp.'
      );
      return;
    }
    setSendingWa(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const savedId = await handleSave(draft.status === 'draft' ? 'issued' : draft.status);
      if (!savedId) return;
      const msgText = formatWhatsAppInvoiceText(draft, totals);
      await sendOutboundWhatsAppReply(uid, linkedCustomer, msgText);
      setNotice(`Invoice ${draft.dmNumber} sent to ${linkedCustomer.name} on WhatsApp.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send invoice on WhatsApp.');
    } finally {
      setSendingWa(false);
    }
  }

  async function handleCopyBillText() {
    const text = formatWhatsAppInvoiceText(draft, totals);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBill(true);
      setTimeout(() => setCopiedBill(false), 1800);
    } catch {
      setErrorMsg('Clipboard access blocked. Please select and copy manually.');
    }
  }

  const isEditing = !previewMode;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left Sidebar: Saved Invoices List (Hidden when printing) */}
      <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden print:hidden">
        <div className="p-3.5 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Invoices / D.M.</h2>
              <p className="text-[11px] text-slate-500">Delivery memos & bills</p>
            </div>
            <button
              type="button"
              onClick={handleNewBlankInvoice}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Bill
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search DM #, buyer, vehicle..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        {filteredInvoices.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 space-y-1">
            <FileText className="w-5 h-5 mx-auto text-slate-400" />
            <p>No invoices saved yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
            {filteredInvoices.map((inv) => {
              const active = !pendingDraft && draft.id === inv.id;
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => handleSelectExisting(inv)}
                  className={`w-full text-left px-3.5 py-3 transition-colors space-y-1 ${
                    active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {inv.dmNumber}
                    </span>
                    <span
                      className={`text-[11px] font-medium capitalize ${
                        inv.status === 'paid'
                          ? 'text-emerald-700'
                          : inv.status === 'issued'
                            ? 'text-amber-700'
                            : inv.status === 'cancelled'
                              ? 'text-red-700'
                              : 'text-slate-500'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-800 truncate">
                    {inv.buyerBillTo || 'Unnamed Buyer'}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono-tabular">
                      {inv.invoiceDate} {inv.vehicleNo ? `· ${inv.vehicleNo}` : ''}
                    </span>
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {formatAmount(inv.grandTotal)} /=
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right Main Area: Action Toolbar + Authentic Printable Challan Sheet */}
      <div className="xl:col-span-9 space-y-4">
        {/* Action Bar (Hidden when printing) */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewMode((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              {previewMode ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {previewMode ? 'Edit Fields' : 'Print Preview'}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : draft.id ? 'Save Changes' : 'Save Invoice'}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>

            <button
              type="button"
              onClick={() => void handleCopyBillText()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              {copiedBill ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedBill ? 'Copied' : 'Copy Bill Text'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {linkedCustomer && (
              <>
                <button
                  type="button"
                  disabled={sendingWa || saving}
                  onClick={() => void handleSendWhatsAppBill()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingWa ? 'Sending...' : 'Send Bill on WhatsApp'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCustomerChat(linkedCustomer.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chat
                </button>
              </>
            )}

            {draft.status !== 'paid' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleStatusChange('paid')}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                <Check className="w-3.5 h-3.5" />
                Mark Paid
              </button>
            )}

            {draft.id && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between print:hidden">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="font-medium hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {notice && (
          <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between print:hidden">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="font-medium hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Quick Customer Link Bar when editing (Hidden in Preview / Print) */}
        {isEditing && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-slate-700">Link CRM Customer (for WhatsApp bill):</span>
              <select
                value={draft.customerId}
                onChange={(e) => handleSelectCustomerLink(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="">Manual / Walk-in Buyer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
            <div className="text-[11px] text-slate-500">
              Status: <span className="font-semibold text-slate-800 capitalize">{draft.status}</span>
            </div>
          </div>
        )}

        {/* Authentic Printable Delivery Challan / Order / Quotation Sheet */}
        <div
          id="printable-invoice-sheet"
          className="bg-white border-2 border-slate-800 shadow-sm p-5 sm:p-6 text-slate-900"
        >
          {/* Company Header */}
          <div className="text-center space-y-1 pb-2">
            <div className="text-[11px] font-semibold tracking-widest uppercase text-slate-700">
              DELIVERY CHALLAN / ORDER / QUOTATION
            </div>
            {isEditing ? (
              <input
                type="text"
                value={draft.sellerName}
                onChange={(e) => setDraft((p) => ({ ...p, sellerName: e.target.value }))}
                className="w-full text-center text-xl sm:text-2xl font-extrabold tracking-wide uppercase text-[#7f1d1d] bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            ) : (
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide uppercase text-[#7f1d1d]">
                {draft.sellerName}
              </h1>
            )}
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-800">
              <span>GSTIN / UIN :</span>
              {isEditing ? (
                <input
                  type="text"
                  value={draft.sellerGstin}
                  onChange={(e) => setDraft((p) => ({ ...p, sellerGstin: e.target.value }))}
                  className="font-mono-tabular text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-0.5 w-44 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              ) : (
                <span className="font-mono-tabular">{draft.sellerGstin}</span>
              )}
            </div>
          </div>

          {/* Maroon Deals-In Banner */}
          <div className="bg-[#7f1d1d] text-white text-center px-3 py-1.5 text-[11px] sm:text-xs font-bold tracking-wider uppercase">
            {isEditing ? (
              <div className="flex items-center justify-center gap-2">
                <span className="shrink-0">DEALS IN :</span>
                <input
                  type="text"
                  value={draft.sellerDealsIn}
                  onChange={(e) => setDraft((p) => ({ ...p, sellerDealsIn: e.target.value }))}
                  className="w-full max-w-xl bg-white/15 text-white placeholder:text-white/60 text-center rounded px-2 py-0.5 text-xs font-semibold focus:outline-none"
                />
              </div>
            ) : (
              <span>DEALS IN : {draft.sellerDealsIn}</span>
            )}
          </div>

          {/* Metadata Header Box */}
          <div className="border-x border-b border-slate-800 text-xs divide-y divide-slate-800">
            <div className="grid grid-cols-12 divide-x divide-slate-800">
              <div className="col-span-7 px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-bold shrink-0">D.M. NO.:</span>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.dmNumber}
                    onChange={(e) => setDraft((p) => ({ ...p, dmNumber: e.target.value }))}
                    className="font-mono-tabular font-semibold bg-slate-50 border border-slate-200 rounded px-2 py-0.5 w-36 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                ) : (
                  <span className="font-mono-tabular font-semibold">{draft.dmNumber}</span>
                )}
              </div>
              <div className="col-span-5 px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-bold shrink-0">DATE :</span>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.invoiceDate}
                    onChange={(e) => setDraft((p) => ({ ...p, invoiceDate: e.target.value }))}
                    placeholder="DD/MM/YY"
                    className="font-mono-tabular font-semibold bg-slate-50 border border-slate-200 rounded px-2 py-0.5 w-full focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                ) : (
                  <span className="font-mono-tabular font-semibold">{draft.invoiceDate}</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-12 divide-x divide-slate-800">
              <div className="col-span-8 px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-bold shrink-0">Buyer (Bill to) :</span>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.buyerBillTo}
                    onChange={(e) => setDraft((p) => ({ ...p, buyerBillTo: e.target.value }))}
                    placeholder="e.g. Rajesh Bhai"
                    className="w-full font-semibold bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                ) : (
                  <span className="font-semibold">{draft.buyerBillTo}</span>
                )}
              </div>
              <div className="col-span-4 px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-bold shrink-0">Phone :</span>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.buyerPhone}
                    onChange={(e) => setDraft((p) => ({ ...p, buyerPhone: e.target.value }))}
                    placeholder="+91..."
                    className="w-full font-mono-tabular bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                ) : (
                  <span className="font-mono-tabular">{draft.buyerPhone || '—'}</span>
                )}
              </div>
            </div>

            <div className="px-2.5 py-1.5 flex items-center gap-2">
              <span className="font-bold shrink-0">Consignee (Ship to) :</span>
              {isEditing ? (
                <input
                  type="text"
                  value={draft.consigneeShipTo}
                  onChange={(e) => setDraft((p) => ({ ...p, consigneeShipTo: e.target.value }))}
                  placeholder="Delivery site / consignee address"
                  className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              ) : (
                <span>{draft.consigneeShipTo}</span>
              )}
            </div>

            <div className="px-2.5 py-1.5 flex items-center gap-2">
              <span className="font-bold shrink-0">Despatch From :</span>
              {isEditing ? (
                <input
                  type="text"
                  value={draft.despatchFrom}
                  onChange={(e) => setDraft((p) => ({ ...p, despatchFrom: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              ) : (
                <span>{draft.despatchFrom}</span>
              )}
            </div>

            <div className="grid grid-cols-12 divide-x divide-slate-800">
              <div className="col-span-6 px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-bold shrink-0">Vehicle #</span>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.vehicleNo}
                    onChange={(e) => setDraft((p) => ({ ...p, vehicleNo: e.target.value }))}
                    placeholder="e.g. MH49B22286"
                    className="w-full font-mono-tabular font-semibold uppercase bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                ) : (
                  <span className="font-mono-tabular font-semibold uppercase">{draft.vehicleNo}</span>
                )}
              </div>
              <div className="col-span-6 px-2.5 py-1.5 flex items-center gap-2">
                <span className="font-bold shrink-0">Transport :</span>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.transport}
                    onChange={(e) => setDraft((p) => ({ ...p, transport: e.target.value }))}
                    placeholder="Transporter / driver"
                    className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                ) : (
                  <span>{draft.transport}</span>
                )}
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto mt-1">
            <table className="w-full border-collapse border border-slate-800 text-xs">
              <thead>
                <tr className="bg-[#7f1d1d] text-white">
                  <th className="border border-slate-800 px-1.5 py-2 text-center w-10" rowSpan={2}>
                    Sr.
                  </th>
                  <th className="border border-slate-800 px-2 py-2 text-left" rowSpan={2}>
                    Product
                  </th>
                  <th className="border border-slate-800 px-2 py-2 text-left w-20" rowSpan={2}>
                    Colour
                  </th>
                  <th className="border border-slate-800 px-2 py-2 text-left w-24" rowSpan={2}>
                    Company
                  </th>
                  <th className="border border-slate-800 px-2 py-2 text-left w-28" rowSpan={2}>
                    Section Size/Weight
                  </th>
                  <th className="border border-slate-800 px-2 py-1 text-center" colSpan={2}>
                    Quantity
                  </th>
                  <th className="border border-slate-800 px-2 py-2 text-right w-20" rowSpan={2}>
                    Rate
                  </th>
                  <th className="border border-slate-800 px-2 py-2 text-right w-28" rowSpan={2}>
                    Amount
                  </th>
                  {isEditing && (
                    <th
                      className="border border-slate-800 px-1.5 py-2 text-center w-9 print:hidden"
                      rowSpan={2}
                    />
                  )}
                </tr>
                <tr className="bg-[#7f1d1d] text-white text-[10px]">
                  <th className="border border-slate-800 px-1.5 py-1 text-center w-16">B.P.</th>
                  <th className="border border-slate-800 px-1.5 py-1 text-center w-24">Weight</th>
                </tr>
              </thead>

              <tbody>
                {draft.items.map((row, idx) => (
                  <tr key={idx} className="align-middle">
                    <td className="border border-slate-800 px-1.5 py-1.5 text-center font-mono-tabular">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.srNo}
                          onChange={(e) => updateItem(idx, { srNo: e.target.value })}
                          className="w-full text-center bg-slate-50 border border-slate-200 rounded px-1 py-0.5"
                        />
                      ) : (
                        row.srNo
                      )}
                    </td>

                    <td className="border border-slate-800 px-2 py-1.5 font-medium">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.product}
                          onChange={(e) => updateItem(idx, { product: e.target.value })}
                          placeholder="Product name"
                          className="w-full bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
                        />
                      ) : (
                        row.product
                      )}
                    </td>

                    <td className="border border-slate-800 px-2 py-1.5">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.colour}
                          onChange={(e) => updateItem(idx, { colour: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
                        />
                      ) : (
                        row.colour
                      )}
                    </td>

                    <td className="border border-slate-800 px-2 py-1.5">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.company}
                          onChange={(e) => updateItem(idx, { company: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
                        />
                      ) : (
                        row.company
                      )}
                    </td>

                    <td className="border border-slate-800 px-2 py-1.5">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.sectionSizeWeight}
                          onChange={(e) =>
                            updateItem(idx, { sectionSizeWeight: e.target.value })
                          }
                          className="w-full bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
                        />
                      ) : (
                        row.sectionSizeWeight
                      )}
                    </td>

                    <td className="border border-slate-800 px-1.5 py-1.5 text-center font-mono-tabular">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.quantityBp}
                          onChange={(e) => updateItem(idx, { quantityBp: e.target.value })}
                          placeholder="13B"
                          className="w-full text-center bg-slate-50 border border-slate-200 rounded px-1 py-0.5"
                        />
                      ) : (
                        row.quantityBp
                      )}
                    </td>

                    <td className="border border-slate-800 px-1.5 py-1.5 text-right font-mono-tabular">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={row.quantityWeight || ''}
                            onChange={(e) =>
                              updateItem(idx, {
                                quantityWeight: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            placeholder="0"
                            className="w-14 text-right bg-slate-50 border border-slate-200 rounded px-1 py-0.5"
                          />
                          <input
                            type="text"
                            value={row.quantityWeightUnit}
                            onChange={(e) =>
                              updateItem(idx, { quantityWeightUnit: e.target.value })
                            }
                            placeholder="kg"
                            className="w-8 text-center bg-slate-50 border border-slate-200 rounded px-0.5 py-0.5 text-[11px]"
                          />
                        </div>
                      ) : row.quantityWeight > 0 ? (
                        `${row.quantityWeight}${row.quantityWeightUnit ? ` ${row.quantityWeightUnit}` : ''}`
                      ) : (
                        ''
                      )}
                    </td>

                    <td className="border border-slate-800 px-2 py-1.5 text-right font-mono-tabular">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={row.rate || ''}
                          onChange={(e) =>
                            updateItem(idx, {
                              rate: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          placeholder="0"
                          className="w-full text-right bg-slate-50 border border-slate-200 rounded px-1 py-0.5"
                        />
                      ) : row.rate > 0 ? (
                        formatAmount(row.rate)
                      ) : (
                        ''
                      )}
                    </td>

                    <td className="border border-slate-800 px-2 py-1.5 text-right font-mono-tabular font-semibold">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={row.amount || ''}
                          onChange={(e) =>
                            updateItem(idx, {
                              amount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          placeholder="0"
                          className="w-full text-right bg-slate-50 border border-slate-200 rounded px-1 py-0.5 font-semibold"
                        />
                      ) : (
                        formatAmount(row.amount)
                      )}
                    </td>

                    {isEditing && (
                      <td className="border border-slate-800 px-1 py-1 text-center print:hidden">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          title="Remove row"
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}

                {isEditing && (
                  <tr className="print:hidden bg-slate-50/70">
                    <td colSpan={10} className="border border-slate-800 px-2 py-1.5">
                      <button
                        type="button"
                        onClick={handleAddRow}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-900"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Item Row
                      </button>
                    </td>
                  </tr>
                )}

                {/* Total Weight + Subtotal Row */}
                <tr>
                  <td
                    colSpan={6}
                    className="border border-slate-800 px-2 py-1.5 text-right font-semibold text-slate-700"
                  >
                    Total Weight
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-mono-tabular font-bold">
                    {totals.totalWeight > 0 ? formatAmount(totals.totalWeight) : '—'}
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-semibold text-slate-700">
                    Items Total
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-mono-tabular font-semibold">
                    {formatAmount(totals.subTotal)}
                  </td>
                  {isEditing && <td className="border border-slate-800 print:hidden" />}
                </tr>

                {/* Loading (L) Charge */}
                <tr>
                  <td colSpan={7} className="border border-slate-800 px-2 py-1.5" />
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-semibold">
                    Loading (L)
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-mono-tabular">
                    {isEditing ? (
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={draft.loadingCharge || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            loadingCharge: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        placeholder="0"
                        className="w-full text-right bg-slate-50 border border-slate-200 rounded px-1 py-0.5"
                      />
                    ) : (
                      formatAmount(draft.loadingCharge)
                    )}
                  </td>
                  {isEditing && <td className="border border-slate-800 print:hidden" />}
                </tr>

                {/* Freight / Bhada Charge */}
                <tr>
                  <td colSpan={7} className="border border-slate-800 px-2 py-1.5" />
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-semibold">
                    Freight (भाड़ा)
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-mono-tabular">
                    {isEditing ? (
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={draft.freightCharge || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            freightCharge: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        placeholder="0"
                        className="w-full text-right bg-slate-50 border border-slate-200 rounded px-1 py-0.5"
                      />
                    ) : (
                      formatAmount(draft.freightCharge)
                    )}
                  </td>
                  {isEditing && <td className="border border-slate-800 print:hidden" />}
                </tr>

                {/* Jurisdiction & Grand Total Row */}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={6} className="border border-slate-800 px-2.5 py-2 text-left">
                    {isEditing ? (
                      <input
                        type="text"
                        value={draft.jurisdiction}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, jurisdiction: e.target.value }))
                        }
                        className="w-full font-semibold bg-white border border-slate-200 rounded px-2 py-0.5"
                      />
                    ) : (
                      <span>{draft.jurisdiction}</span>
                    )}
                  </td>
                  <td colSpan={2} className="border border-slate-800 px-2 py-2 text-right">
                    Sub Total
                  </td>
                  <td className="border border-slate-800 px-2 py-2 text-right font-mono-tabular text-sm">
                    {formatAmount(totals.grandTotal)} /=
                  </td>
                  {isEditing && <td className="border border-slate-800 print:hidden" />}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Printed Signature Footer */}
          <div className="pt-10 pb-1 flex items-end justify-between text-xs font-semibold text-slate-900">
            <div>Receivers Signature with Stamp</div>
            <div>For, {draft.sellerName || 'USHA SALES CORPORATION'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
