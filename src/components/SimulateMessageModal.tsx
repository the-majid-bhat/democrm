import React, { useEffect, useMemo, useState } from 'react';
import { Play, RefreshCw, Shuffle, X } from 'lucide-react';
import { processInboundWhatsAppMessage, type PipelineExecutionResult } from '../lib/crmStore';
import type { CrmSettingsRecord, CustomerRecord, VendorRecord } from '../types/crm';

interface SimulateMessageModalProps {
  uid: string;
  open: boolean;
  onClose: () => void;
  customers: CustomerRecord[];
  vendors: VendorRecord[];
  settings: CrmSettingsRecord;
  onCompleted: (result: PipelineExecutionResult) => void;
}

const SAMPLE_PROMPTS = [
  {
    label: 'Labels & Scanners',
    text: 'Hi, we urgently need 40 boxes of thermal shipping labels 4x6 and 6 wireless barcode scanners for our Oakland dock.',
  },
  {
    label: 'Valves & Gloves',
    text: 'Hello! Can you order 15 heavy-duty safety gloves and 8 hydraulic control valves by Thursday?',
  },
  {
    label: 'Coffee & Milk',
    text: 'Need 25 cases of oat barista milk and 10 bags of Arabica espresso beans 5kg ASAP.',
  },
];

const DEMO_CONTACTS = [
  { name: 'Juraid Khan', company: 'Metro Supply Co.' },
  { name: 'Aisha Verma', company: 'Horizon Retail' },
  { name: 'Liam OConnor', company: 'Crestline Logistics' },
  { name: 'Sofia Alvarez', company: 'Bayside Hospitality' },
  { name: 'Noah Takahashi', company: 'Northwind Works' },
  { name: 'Maya Lin', company: 'Redwood Industrial' },
  { name: 'Omar Farooq', company: 'Summit Freight' },
  { name: 'Claire Dubois', company: 'Harbor Bistro Group' },
];

function generateUniqueFakeContact(existingCustomers: CustomerRecord[]) {
  const usedPhones = new Set(existingCustomers.map((c) => c.phone.replace(/[^\d]/g, '')));
  const usedNames = new Set(existingCustomers.map((c) => c.name.trim().toLowerCase()));
  const unused = DEMO_CONTACTS.filter((d) => !usedNames.has(d.name.toLowerCase()));
  const pool = unused.length > 0 ? unused : DEMO_CONTACTS;
  const pick = pool[Math.floor(Math.random() * pool.length)];

  let phone = '';
  for (let i = 0; i < 20; i += 1) {
    const digits = Math.floor(2000 + Math.random() * 7999);
    const candidate = `+1415555${digits}`;
    if (!usedPhones.has(candidate.replace(/[^\d]/g, ''))) {
      phone = candidate;
      break;
    }
  }
  if (!phone) {
    phone = `+1415${Date.now().toString().slice(-7)}`;
  }

  return {
    name: pick.name,
    phone,
    company: pick.company,
  };
}

export function SimulateMessageModal({
  uid,
  open,
  onClose,
  customers,
  vendors,
  settings,
  onCompleted,
}: SimulateMessageModalProps) {
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [messageText, setMessageText] = useState(SAMPLE_PROMPTS[0].text);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const simulatedExists = useMemo(
    () => customers.some((c) => c.phone.replace(/[^\d]/g, '') === '14155550199'),
    [customers]
  );

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (!simulatedExists) {
      setSelectedExistingId('__simulated__');
      setCustomerName('Jordan Patel');
      setCustomerPhone('+14155550199');
      setCustomerCompany('Pacific Distribution LLC');
    } else {
      const next = generateUniqueFakeContact(customers);
      setSelectedExistingId('');
      setCustomerName(next.name);
      setCustomerPhone(next.phone);
      setCustomerCompany(next.company);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const phoneMatch = useMemo(() => {
    const clean = customerPhone.replace(/[^\d]/g, '');
    if (clean.length < 7) return null;
    return customers.find((c) => c.phone.replace(/[^\d]/g, '') === clean) || null;
  }, [customers, customerPhone]);

  if (!open) return null;

  function handlePickExisting(customerId: string) {
    setSelectedExistingId(customerId);
    if (customerId === '__simulated__') {
      setCustomerName('Jordan Patel');
      setCustomerPhone('+14155550199');
      setCustomerCompany('Pacific Distribution LLC');
      return;
    }
    if (!customerId) {
      const next = generateUniqueFakeContact(customers);
      setCustomerName(next.name);
      setCustomerPhone(next.phone);
      setCustomerCompany(next.company);
      return;
    }
    const found = customers.find((c) => c.id === customerId);
    if (!found) return;
    setCustomerName(found.name);
    setCustomerPhone(found.phone);
    setCustomerCompany(found.company);
  }

  function handleGenerateFakeContact() {
    setSelectedExistingId('');
    const next = generateUniqueFakeContact(customers);
    setCustomerName(next.name);
    setCustomerPhone(next.phone);
    setCustomerCompany(next.company);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim() || !messageText.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await processInboundWhatsAppMessage({
        uid,
        customerPhone: customerPhone.trim(),
        customerName: customerName.trim(),
        customerCompany: customerCompany.trim(),
        messageText: messageText.trim(),
        existingCustomers: customers,
        vendors,
        settings,
      });
      onCompleted(result);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process WhatsApp message.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Test a Customer WhatsApp Message
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              See how RelayDesk pulls out what the customer needs so you can send it to a vendor category.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">Customer Source</span>
              <button
                type="button"
                onClick={handleGenerateFakeContact}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
              >
                <Shuffle className="w-3 h-3" />
                Fill Random Contact
              </button>
            </div>
            <select
              value={selectedExistingId}
              onChange={(e) => handlePickExisting(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {!simulatedExists && (
                <option value="__simulated__">
                  Simulated Contact: Jordan Patel (+14155550199)
                </option>
              )}
              <option value="">Create new customer with custom name & number</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  Existing: {c.name} ({c.phone}) — {c.company}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Customer Name *</span>
              <input
                type="text"
                required
                placeholder="e.g. Juraid Khan"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">WhatsApp Number *</span>
              <input
                type="text"
                required
                placeholder="e.g. +14155550177"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>
          </div>

          {phoneMatch && !selectedExistingId && phoneMatch.name.toLowerCase() !== customerName.trim().toLowerCase() && (
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
              Note: {phoneMatch.phone} already belongs to <strong>{phoneMatch.name}</strong>. Use a different phone number if you want a separate chat thread.
            </div>
          )}

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Company</span>
            <input
              type="text"
              placeholder="e.g. Acme Supplies (optional)"
              value={customerCompany}
              onChange={(e) => setCustomerCompany(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">Customer WhatsApp Message *</span>
              <div className="flex items-center gap-2">
                {SAMPLE_PROMPTS.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setMessageText(sample.text)}
                    className="text-[11px] text-emerald-700 hover:underline"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={3}
              required
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Reading Message...
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Find What Customer Needs
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
