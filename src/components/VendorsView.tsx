import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { createOrUpdateVendor, removeVendor, toggleVendorFlags } from '../lib/crmStore';
import type { VendorRecord } from '../types/crm';

interface VendorsViewProps {
  uid: string;
  vendors: VendorRecord[];
}

interface VendorFormState {
  id?: string;
  name: string;
  category: string;
  whatsappPhone: string;
  email: string;
  webhookUrl: string;
  catalogText: string;
  leadTimeHours: string;
  unitPriceAvg: string;
  autoOrderEnabled: boolean;
  active: boolean;
}

const EMPTY_FORM: VendorFormState = {
  name: '',
  category: '',
  whatsappPhone: '+1',
  email: '',
  webhookUrl: '',
  catalogText: '',
  leadTimeHours: '24',
  unitPriceAvg: '50',
  autoOrderEnabled: false,
  active: true,
};

export function VendorsView({ uid, vendors }: VendorsViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [form, setForm] = useState<VendorFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of vendors) {
      const cat = v.category.trim() || 'Uncategorized';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [vendors]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => {
      if (selectedCategory !== 'all' && v.category.trim() !== selectedCategory) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.whatsappPhone.toLowerCase().includes(q) ||
        v.catalogItems.some((item) => item.toLowerCase().includes(q))
      );
    });
  }, [vendors, search, selectedCategory]);

  function openCreate() {
    setForm({
      ...EMPTY_FORM,
      category: selectedCategory !== 'all' ? selectedCategory : '',
    });
    setShowAdvanced(false);
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEdit(vendor: VendorRecord) {
    setForm({
      id: vendor.id,
      name: vendor.name,
      category: vendor.category,
      whatsappPhone: vendor.whatsappPhone,
      email: vendor.email,
      webhookUrl: vendor.webhookUrl,
      catalogText: vendor.catalogItems.join(', '),
      leadTimeHours: String(vendor.leadTimeHours),
      unitPriceAvg: String(vendor.unitPriceAvg),
      autoOrderEnabled: vendor.autoOrderEnabled,
      active: vendor.active,
    });
    setShowAdvanced(Boolean(vendor.email || vendor.webhookUrl));
    setErrorMsg(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.category.trim() || !form.whatsappPhone.trim()) {
      setErrorMsg('Vendor name, category, and WhatsApp number are required.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const catalogItems = form.catalogText
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);

      await createOrUpdateVendor(uid, {
        id: form.id,
        name: form.name,
        category: form.category,
        whatsappPhone: form.whatsappPhone,
        email: form.email,
        webhookUrl: form.webhookUrl,
        catalogItems,
        leadTimeHours: Number(form.leadTimeHours) || 24,
        unitPriceAvg: Number(form.unitPriceAvg) || 0,
        autoOrderEnabled: form.autoOrderEnabled,
        active: form.active,
      });
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save vendor.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Group suppliers under categories with their WhatsApp numbers. Sending a customer request to a category messages every active vendor in that group.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Vendor
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor name, WhatsApp #, items..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        {categoryCounts.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 border ${
                selectedCategory === 'all'
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              All ({vendors.length})
            </button>
            {categoryCounts.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 border ${
                  selectedCategory === cat
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {cat} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">No vendors found</p>
          <p className="text-xs text-slate-500">
            Add vendor WhatsApp numbers to a category so you can reach all of them at once.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add First Vendor
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 px-4">Vendor</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">WhatsApp Number</th>
                  <th className="py-2.5 px-4">Items Supplied</th>
                  <th className="py-2.5 px-4 text-right">Avg Price</th>
                  <th className="py-2.5 px-4 text-right">Delivery</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((vendor) => (
                  <tr key={vendor.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{vendor.name}</div>
                      {vendor.email && <div className="text-[11px] text-slate-500">{vendor.email}</div>}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                      {vendor.category}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-800 whitespace-nowrap">
                      {vendor.whatsappPhone}
                    </td>
                    <td className="py-3 px-4 max-w-sm text-slate-600">
                      {vendor.catalogItems.join(' · ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                      ${vendor.unitPriceAvg.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {vendor.leadTimeHours}h
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          void toggleVendorFlags(vendor.id, {
                            active: !vendor.active,
                          })
                        }
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                          vendor.active
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        {vendor.active ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(vendor)}
                          aria-label={`Edit ${vendor.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeVendor(vendor.id)}
                          aria-label={`Delete ${vendor.name}`}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {form.id ? 'Edit Vendor' : 'Add Vendor to Category'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Vendor Name *</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Apex Supply Co."
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Category *</span>
                  <input
                    type="text"
                    required
                    list="vendor-category-options"
                    placeholder="e.g. Packaging & Labels"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <datalist id="vendor-category-options">
                    {categoryCounts.map(([cat]) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-1">
                  <span className="font-medium text-slate-700">WhatsApp Number *</span>
                  <input
                    type="text"
                    required
                    placeholder="+14155550190"
                    value={form.whatsappPhone}
                    onChange={(e) => setForm({ ...form, whatsappPhone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Avg Price ($/unit)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.unitPriceAvg}
                    onChange={(e) => setForm({ ...form, unitPriceAvg: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Delivery (hours)</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={form.leadTimeHours}
                    onChange={(e) => setForm({ ...form, leadTimeHours: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">What they supply (optional)</span>
                <textarea
                  rows={2}
                  placeholder="Thermal Labels 4x6, Corrugated Boxes, Packing Tape"
                  value={form.catalogText}
                  onChange={(e) => setForm({ ...form, catalogText: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
              >
                {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {showAdvanced ? 'Hide optional details' : 'More details (email, webhook)'}
              </button>

              {showAdvanced && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Email</span>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Vendor Webhook URL</span>
                    <input
                      type="url"
                      placeholder="https://api.vendor.example/rfq"
                      value={form.webhookUrl}
                      onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </label>
                </div>
              )}

              <div className="pt-1">
                <label className="inline-flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  Include this vendor when sending to {form.category || 'this category'}
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Add Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
