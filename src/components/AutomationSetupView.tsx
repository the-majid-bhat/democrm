import React, { useEffect, useState } from 'react';
import { Check, Copy, Save } from 'lucide-react';
import { saveCrmSettings } from '../lib/crmStore';
import type { CrmSettingsRecord, WhatsAppSystemStatus } from '../types/crm';

interface AutomationSetupViewProps {
  uid: string;
  settings: CrmSettingsRecord;
  onSettingsUpdated: (next: CrmSettingsRecord) => void;
  systemStatus: WhatsAppSystemStatus | null;
}

export function AutomationSetupView({
  uid,
  settings,
  onSettingsUpdated,
  systemStatus,
}: AutomationSetupViewProps) {
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [whatsappDisplayNumber, setWhatsappDisplayNumber] = useState(settings.whatsappDisplayNumber);
  const [autoDispatchEnabled, setAutoDispatchEnabled] = useState(settings.autoDispatchEnabled);
  const [notifyCustomerOnOrder, setNotifyCustomerOnOrder] = useState(settings.notifyCustomerOnOrder);
  const [autoApprovalMaxAmount, setAutoApprovalMaxAmount] = useState(String(settings.autoApprovalMaxAmount));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setBusinessName(settings.businessName);
    setWhatsappDisplayNumber(settings.whatsappDisplayNumber);
    setAutoDispatchEnabled(settings.autoDispatchEnabled);
    setNotifyCustomerOnOrder(settings.notifyCustomerOnOrder);
    setAutoApprovalMaxAmount(String(settings.autoApprovalMaxAmount));
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(false);
    try {
      const nextValues = {
        businessName: businessName.trim() || 'RelayDesk Operations',
        whatsappDisplayNumber: whatsappDisplayNumber.trim(),
        autoDispatchEnabled,
        notifyCustomerOnOrder,
        autoApprovalMaxAmount: Math.max(0, Number(autoApprovalMaxAmount) || 0),
      };
      await saveCrmSettings(uid, nextValues);
      onSettingsUpdated({
        ...settings,
        ...nextValues,
      });
      setSavedNotice(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyWebhook() {
    if (!systemStatus?.webhookUrl) return;
    await navigator.clipboard.writeText(systemStatus.webhookUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Auto-Order & Routing Rules */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            01. How Requests Are Handled
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            By default, incoming customer messages are summarized into Customer Requests so you choose the vendor category and send manually.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {errorMsg}
          </div>
        )}
        {savedNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            Settings saved.
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Business Name</span>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Your WhatsApp Number</span>
              <input
                type="text"
                value={whatsappDisplayNumber}
                onChange={(e) => setWhatsappDisplayNumber(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDispatchEnabled}
                onChange={(e) => setAutoDispatchEnabled(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <div>
                <div className="font-medium text-slate-900">
                  Send vendor orders automatically (optional — off by default)
                </div>
                <div className="text-slate-500">
                  Keep this unchecked if you want to review each request and manually send it to a vendor category.
                </div>
              </div>
            </label>

            {autoDispatchEnabled && (
              <label className="block space-y-1 pl-6">
                <span className="font-medium text-slate-700">
                  Auto-Send Max Amount ($ USD, 0 = no limit)
                </span>
                <input
                  type="number"
                  min={0}
                  step="10"
                  value={autoApprovalMaxAmount}
                  onChange={(e) => setAutoApprovalMaxAmount(e.target.value)}
                  className="w-full max-w-xs px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </label>
            )}

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyCustomerOnOrder}
                onChange={(e) => setNotifyCustomerOnOrder(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <div>
                <div className="font-medium text-slate-900">
                  Automatically reply to customer on WhatsApp
                </div>
                <div className="text-slate-500">
                  Send a quick confirmation message back to the customer as soon as their request is received.
                </div>
              </div>
            </label>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Right: Meta WhatsApp Cloud API Webhook Info */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            02. Meta WhatsApp Business Cloud Webhook
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Connect your Meta WhatsApp Business Cloud API app to stream live customer messages directly into this CRM.
          </p>
        </div>

        <div className="space-y-2 text-xs">
          <div className="font-medium text-slate-700">Callback URL (Meta Developer Portal)</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono-tabular text-[11px] text-slate-800 truncate">
              {systemStatus?.webhookUrl || 'Loading webhook URL...'}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyWebhook()}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 shrink-0"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-2.5 text-xs">
          <div className="font-medium text-slate-700">Server Integration Readiness</div>
          <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
            <span className="text-slate-600">Need Detection & Vendor Matching Engine</span>
            <span className={systemStatus?.geminiConfigured ? 'font-medium text-emerald-700' : 'font-medium text-amber-700'}>
              {systemStatus?.geminiConfigured ? 'Ready' : 'Secret Required'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
            <span className="text-slate-600">WhatsApp Outbound Cloud API</span>
            <span className={systemStatus?.whatsappCloudConfigured ? 'font-medium text-emerald-700' : 'font-medium text-slate-600'}>
              {systemStatus?.whatsappCloudConfigured ? 'Live Connected' : 'CRM Ledger Mode'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1.5">
            <span className="text-slate-600">Webhook Verification Token</span>
            <span className={systemStatus?.webhookVerifyConfigured ? 'font-medium text-emerald-700' : 'font-medium text-slate-600'}>
              {systemStatus?.webhookVerifyConfigured ? 'Configured' : 'Optional'}
            </span>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-[11px] text-slate-600 space-y-1.5 leading-relaxed">
          <div className="font-semibold text-slate-800">Connecting Live WhatsApp</div>
          <p>
            1. Add <code className="font-mono-tabular">WHATSAPP_ACCESS_TOKEN</code>, <code className="font-mono-tabular">WHATSAPP_PHONE_NUMBER_ID</code>, and <code className="font-mono-tabular">WHATSAPP_VERIFY_TOKEN</code> in <strong>Settings &gt; Secrets</strong>.
          </p>
          <p>
            2. Point your Meta WhatsApp webhook subscription (<code className="font-mono-tabular">messages</code> field) to the Callback URL above.
          </p>
          <p>
            3. Even without Meta tokens, you can test the entire auto-detection and vendor ordering flow live inside the WhatsApp Inbox.
          </p>
        </div>
      </section>
    </div>
  );
}
