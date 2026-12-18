import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { VendorRecord } from '../types/crm';

export type VendorSortMode = 'price_asc' | 'lead_asc' | 'name_asc';

interface VendorSelectorListProps {
  activeVendors: VendorRecord[];
  categoryGroups: Array<[string, VendorRecord[]]>;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  selectedVendorIds: string[];
  onChangeSelectedVendorIds: (ids: string[]) => void;
  disabled?: boolean;
  maxHeightClass?: string;
}

export function VendorSelectorList({
  activeVendors,
  categoryGroups,
  selectedCategory,
  onSelectCategory,
  selectedVendorIds,
  onChangeSelectedVendorIds,
  disabled = false,
  maxHeightClass = 'max-h-60',
}: VendorSelectorListProps) {
  const [sortMode, setSortMode] = useState<VendorSortMode>('price_asc');

  const baseVendors = useMemo(() => {
    if (selectedCategory === '__all__') {
      return activeVendors;
    }
    return categoryGroups.find(([cat]) => cat === selectedCategory)?.[1] || [];
  }, [activeVendors, categoryGroups, selectedCategory]);

  const sortedVendors = useMemo(() => {
    const copy = baseVendors.slice();
    copy.sort((a, b) => {
      if (sortMode === 'price_asc') {
        if (a.unitPriceAvg !== b.unitPriceAvg) return a.unitPriceAvg - b.unitPriceAvg;
        return a.leadTimeHours - b.leadTimeHours;
      }
      if (sortMode === 'lead_asc') {
        if (a.leadTimeHours !== b.leadTimeHours) return a.leadTimeHours - b.leadTimeHours;
        return a.unitPriceAvg - b.unitPriceAvg;
      }
      return a.name.localeCompare(b.name);
    });
    return copy;
  }, [baseVendors, sortMode]);

  const lowestPrice = useMemo(() => {
    if (sortedVendors.length === 0) return null;
    return Math.min(...sortedVendors.map((v) => v.unitPriceAvg));
  }, [sortedVendors]);

  const fastestLead = useMemo(() => {
    if (sortedVendors.length === 0) return null;
    return Math.min(...sortedVendors.map((v) => v.leadTimeHours));
  }, [sortedVendors]);

  const selectedSet = useMemo(() => new Set(selectedVendorIds), [selectedVendorIds]);

  function toggleVendor(vendorId: string) {
    if (disabled) return;
    if (selectedSet.has(vendorId)) {
      onChangeSelectedVendorIds(selectedVendorIds.filter((id) => id !== vendorId));
    } else {
      onChangeSelectedVendorIds([...selectedVendorIds, vendorId]);
    }
  }

  function handleSelectAll() {
    if (disabled) return;
    onChangeSelectedVendorIds(sortedVendors.map((v) => v.id));
  }

  function handleSelectCheapest() {
    if (disabled || sortedVendors.length === 0) return;
    const cheapest = sortedVendors.reduce((best, cur) =>
      cur.unitPriceAvg < best.unitPriceAvg ? cur : best
    );
    onChangeSelectedVendorIds([cheapest.id]);
  }

  function handleSelectFastest() {
    if (disabled || sortedVendors.length === 0) return;
    const fastest = sortedVendors.reduce((best, cur) =>
      cur.leadTimeHours < best.leadTimeHours ? cur : best
    );
    onChangeSelectedVendorIds([fastest.id]);
  }

  function handleClear() {
    if (disabled) return;
    onChangeSelectedVendorIds([]);
  }

  return (
    <div className="space-y-2.5 text-xs">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="font-medium text-slate-700">2. Choose vendor category</label>
          <select
            aria-label="Sort vendors"
            value={sortMode}
            disabled={disabled}
            onChange={(e) => setSortMode(e.target.value as VendorSortMode)}
            className="text-[11px] border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="price_asc">Sort: Lowest Price</option>
            <option value="lead_asc">Sort: Fastest Delivery</option>
            <option value="name_asc">Sort: Name A-Z</option>
          </select>
        </div>

        <select
          value={selectedCategory}
          disabled={disabled}
          onChange={(e) => onSelectCategory(e.target.value)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-75"
        >
          {categoryGroups.map(([cat, list]) => (
            <option key={cat} value={cat}>
              {cat} ({list.length} vendor{list.length === 1 ? '' : 's'})
            </option>
          ))}
          <option value="__all__">All Categories ({activeVendors.length} vendors)</option>
        </select>
      </div>

      {/* Vendor multi-select checklist with price & delivery comparison */}
      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-slate-700 font-mono-tabular">
            {selectedVendorIds.length} of {sortedVendors.length} selected
          </span>
          {!disabled && sortedVendors.length > 0 && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSelectCheapest}
                className="font-medium text-emerald-700 hover:underline"
              >
                Cheapest
              </button>
              <button
                type="button"
                onClick={handleSelectFastest}
                className="font-medium text-emerald-700 hover:underline"
              >
                Fastest
              </button>
              <button
                type="button"
                onClick={handleSelectAll}
                className="font-medium text-slate-700 hover:underline"
              >
                All
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="font-medium text-slate-500 hover:underline"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {sortedVendors.length === 0 ? (
          <div className="p-3 text-slate-500">
            No active vendors in this category yet.
          </div>
        ) : (
          <div className={`divide-y divide-slate-100 ${maxHeightClass} overflow-y-auto`}>
            {sortedVendors.map((v) => {
              const isChecked = selectedSet.has(v.id);
              const isCheapest = sortedVendors.length > 1 && lowestPrice !== null && v.unitPriceAvg === lowestPrice;
              const isFastest = sortedVendors.length > 1 && fastestLead !== null && v.leadTimeHours === fastestLead;
              const highlights = [
                isCheapest ? 'Lowest price' : null,
                isFastest ? 'Fastest' : null,
              ].filter(Boolean);

              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleVendor(v.id)}
                  className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors ${
                    isChecked ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                  } disabled:opacity-75`}
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      isChecked
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </span>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 truncate">{v.name}</span>
                      <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                        ${v.unitPriceAvg.toFixed(2)}/unit
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-mono-tabular truncate">
                        {v.whatsappPhone} · {v.leadTimeHours}h delivery
                        {selectedCategory === '__all__' ? ` · ${v.category}` : ''}
                      </span>
                      {highlights.length > 0 && (
                        <span className="font-medium text-emerald-700 shrink-0">
                          {highlights.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
