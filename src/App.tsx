import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Building2,
  ClipboardList,
  FileText,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  RotateCcw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AutomationSetupView } from './components/AutomationSetupView';
import { CustomersView } from './components/CustomersView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InvoicesView, type EditableInvoiceDraft } from './components/InvoicesView';
import { PurchaseOrdersView } from './components/PurchaseOrdersView';
import { SimulateMessageModal } from './components/SimulateMessageModal';
import { VendorsView } from './components/VendorsView';
import { WhatsAppInboxView } from './components/WhatsAppInboxView';
import {
  addVendorQuoteEntry,
  buildInvoiceDraftFromOrder,
  loadOrCreateCrmSettings,
  processInboundWhatsAppMessage,
  seedStarterWorkspace,
  subscribeCustomerMessages,
  subscribeCustomers,
  subscribeInvoices,
  subscribePurchaseOrders,
  subscribeVendors,
} from './lib/crmStore';
import { DEMO_UID, resetDemoWorkspace } from './lib/demoStore';
import { auth, googleProvider } from './lib/firebase';
import type {
  CrmSettingsRecord,
  CustomerRecord,
  InvoiceRecord,
  PurchaseOrderRecord,
  VendorRecord,
  WhatsAppMessageRecord,
  WhatsAppSystemStatus,
} from './types/crm';

type NavTab = 'inbox' | 'orders' | 'invoices' | 'vendors' | 'customers' | 'setup';

const NAV_ITEMS: Array<{ key: NavTab; label: string; icon: typeof MessageSquare }> = [
  { key: 'inbox', label: 'WhatsApp Inbox', icon: MessageSquare },
  { key: 'orders', label: 'Customer Requests', icon: ClipboardList },
  { key: 'invoices', label: 'Invoices', icon: FileText },
  { key: 'vendors', label: 'Vendors', icon: Building2 },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'setup', label: 'WhatsApp Setup', icon: Settings },
];

function WorkspaceShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('inbox');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [simulateOpen, setSimulateOpen] = useState(false);

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>([]);
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [pendingInvoiceDraft, setPendingInvoiceDraft] = useState<EditableInvoiceDraft | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessageRecord[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [settings, setSettings] = useState<CrmSettingsRecord | null>(null);
  const [systemStatus, setSystemStatus] = useState<WhatsAppSystemStatus | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toastNotice, setToastNotice] = useState<string | null>(null);

  const activeUid = user ? user.uid : DEMO_UID;
  const isDemoMode = !user;

  const latestDataRef = useRef({ customers, vendors, purchaseOrders, settings, activeUid });
  latestDataRef.current = { customers, vendors, purchaseOrders, settings, activeUid };
  const processedWebhookIdsRef = useRef(new Set<string>());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setSelectedCustomerId(null);
      setDataLoaded(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;

    void loadOrCreateCrmSettings(
      activeUid,
      user?.displayName ? `${user.displayName}'s CRM` : 'RelayDesk Demo Workspace'
    )
      .then((loaded) => {
        if (active) setSettings(loaded);
      })
      .catch((err) => {
        console.error(err);
      });

    fetch('/api/whatsapp/status')
      .then((res) => res.json())
      .then((status: WhatsAppSystemStatus) => {
        if (active) setSystemStatus(status);
      })
      .catch(() => undefined);

    const unsubCustomers = subscribeCustomers(activeUid, (rows) => {
      setCustomers(rows);
      setDataLoaded(true);
      setSelectedCustomerId((prev) => {
        if (prev && rows.some((r) => r.id === prev)) return prev;
        return rows[0]?.id ?? null;
      });
    });

    const unsubVendors = subscribeVendors(activeUid, setVendors);
    const unsubOrders = subscribePurchaseOrders(activeUid, setPurchaseOrders);
    const unsubInvoices = subscribeInvoices(activeUid, setInvoices);

    return () => {
      active = false;
      unsubCustomers();
      unsubVendors();
      unsubOrders();
      unsubInvoices();
    };
  }, [authReady, activeUid, user?.displayName]);

  useEffect(() => {
    if (!authReady || !selectedCustomerId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeCustomerMessages(activeUid, selectedCustomerId, setMessages);
    return unsub;
  }, [authReady, activeUid, selectedCustomerId]);

  useEffect(() => {
    if (!authReady) return;
    const evtSource = new EventSource('/api/events');

    const handleInbound = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as {
          id: string;
          fromPhone: string;
          senderName: string;
          body: string;
          waMessageId: string;
        };
        if (processedWebhookIdsRef.current.has(payload.waMessageId)) return;
        processedWebhookIdsRef.current.add(payload.waMessageId);

        const state = latestDataRef.current;
        if (!state.settings) return;

        // If inbound WhatsApp number belongs to a CRM vendor, route quote straight into their open enquiry/lead
        const inboundDigits = payload.fromPhone.replace(/[^\d]/g, '');
        const matchedVendor = inboundDigits
          ? state.vendors.find(
              (v) => v.active && v.whatsappPhone.replace(/[^\d]/g, '') === inboundDigits
            )
          : undefined;

        if (matchedVendor) {
          const openOrders = state.purchaseOrders.filter(
            (po) => po.status !== 'delivered' && po.status !== 'cancelled'
          );
          const targetOrder =
            openOrders.find(
              (po) =>
                po.vendorId === matchedVendor.id ||
                po.matchedVendorNames.some((n) =>
                  n.toLowerCase().includes(matchedVendor.name.toLowerCase())
                )
            ) || openOrders[0];

          if (targetOrder) {
            const priceMatch = payload.body.match(/(?:\$|rs\.?|inr|₹)?\s*(\d{2,}(?:[.,]\d{1,2})?)/i);
            const quotedPrice = priceMatch ? Number(priceMatch[1].replace(/,/g, '')) || 0 : 0;
            void addVendorQuoteEntry({
              uid: state.activeUid,
              orderId: targetOrder.id,
              vendor: matchedVendor,
              direction: 'inbound_quote',
              quotedPrice,
              deliveryTime: '',
              messageText: payload.body,
            }).then(() => {
              setFocusedOrderId(targetOrder.id);
              setToastNotice(
                `Vendor quote from ${matchedVendor.name} added to ${targetOrder.orderNumber}.`
              );
            });
            return;
          }
        }

        void processInboundWhatsAppMessage({
          uid: state.activeUid,
          customerPhone: payload.fromPhone,
          customerName: payload.senderName,
          messageText: payload.body,
          waMessageId: payload.waMessageId,
          existingCustomers: state.customers,
          vendors: state.vendors,
          settings: state.settings,
        }).then((res) => {
          setSelectedCustomerId(res.customerId);
          setToastNotice(
            res.createdOrders.length > 0
              ? `Live WhatsApp from ${payload.senderName}: ${res.createdOrders.length} vendor PO(s) created.`
              : `Live WhatsApp received from ${payload.senderName}.`
          );
        });
      } catch (err) {
        console.error('Failed to process live WhatsApp webhook event:', err);
      }
    };

    evtSource.addEventListener('whatsapp_inbound', handleInbound);
    return () => {
      evtSource.removeEventListener('whatsapp_inbound', handleInbound);
      evtSource.close();
    };
  }, [authReady]);

  const unreadTotal = useMemo(
    () => customers.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [customers]
  );

  const activeNavLabel = NAV_ITEMS.find((i) => i.key === activeTab)?.label || 'Workspace';

  async function handleSignIn() {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setToastNotice(err instanceof Error ? err.message : 'Google sign-in cancelled.');
    } finally {
      setSigningIn(false);
    }
  }

  function handleResetDemo() {
    const fresh = resetDemoWorkspace();
    setSelectedCustomerId(fresh.customers[0]?.id ?? null);
    setSelectedInvoiceId(fresh.invoices[0]?.id ?? null);
    setPendingInvoiceDraft(null);
    setSettings(fresh.settings);
    setToastNotice('Demo workspace reset to fresh sample customers, vendors, orders, and invoices.');
  }

  function handleCreateOrOpenInvoice(order: PurchaseOrderRecord) {
    const existing = invoices.find((inv) => inv.orderId === order.id);
    if (existing) {
      setPendingInvoiceDraft(null);
      setSelectedInvoiceId(existing.id);
      setActiveTab('invoices');
      return;
    }
    const linkedCustomer = customers.find((c) => c.id === order.customerId);
    const draft = buildInvoiceDraftFromOrder(activeUid, order, linkedCustomer);
    setPendingInvoiceDraft(draft);
    setSelectedInvoiceId(null);
    setActiveTab('invoices');
  }

  async function handleLoadSampleData() {
    if (!user || seeding) return;
    setSeeding(true);
    try {
      await seedStarterWorkspace(user.uid);
      setToastNotice('Loaded 4 approved vendors, 2 WhatsApp customer threads, and 1 sample purchase order.');
    } catch (err) {
      setToastNotice(err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setSeeding(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading RelayDesk CRM Demo...</div>
      </div>
    );
  }

  const effectiveSettings: CrmSettingsRecord = settings || {
    ownerId: activeUid,
    businessName: isDemoMode ? 'RelayDesk Demo Workspace' : 'RelayDesk Operations',
    whatsappDisplayNumber: '+1 (415) 555-0140',
    autoDispatchEnabled: false,
    notifyCustomerOnOrder: false,
    autoApprovalMaxAmount: 10000,
    updatedAt: null,
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 print:hidden">
        <div className="h-14 px-5 border-b border-slate-200 flex items-center">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            RelayDesk
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-emerald-700' : 'text-slate-400'}`} />
                  {item.label}
                </span>
                {item.key === 'inbox' && unreadTotal > 0 && (
                  <span className="text-xs font-mono-tabular text-emerald-700 font-semibold">
                    {unreadTotal}
                  </span>
                )}
                {item.key === 'orders' && purchaseOrders.length > 0 && (
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {purchaseOrders.length}
                  </span>
                )}
                {item.key === 'invoices' && invoices.length > 0 && (
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {invoices.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          {isDemoMode ? (
            <>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">Interactive Demo</div>
                <div className="text-[11px] text-slate-500">Live AI routing · Local browser state</div>
              </div>
              <button
                type="button"
                onClick={handleResetDemo}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Data
              </button>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing in...' : 'Sign in to Cloud Sync'}
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-900 truncate">
                  {user.displayName || 'CRM Operator'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Switch to Demo / Sign Out
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 flex">
          <div className="w-64 bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">RelayDesk</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-emerald-50 text-emerald-900' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              {isDemoMode ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleResetDemo();
                      setMobileNavOpen(false);
                    }}
                    className="w-full py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Reset Demo Data
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignIn()}
                    className="w-full py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                  >
                    Sign in to Cloud Sync
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="w-full py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Sign Out
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 print:pl-0 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-8 sticky top-0 z-30 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-900 truncate whitespace-nowrap">
              <span className="text-slate-400 font-normal">
                {effectiveSettings.businessName} /{' '}
              </span>
              {activeNavLabel}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSimulateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Test Message
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 print:p-0 space-y-4">
          {toastNotice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-3 print:hidden">
              <span>{toastNotice}</span>
              <button
                type="button"
                onClick={() => setToastNotice(null)}
                className="font-medium text-emerald-800 hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {!isDemoMode && dataLoaded && vendors.length === 0 && customers.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900">
                  Initialize your cloud CRM vendor catalog & WhatsApp test threads
                </h2>
                <p className="text-xs text-slate-600">
                  Load 4 pre-configured suppliers and sample customer WhatsApp threads into Firestore, or add your own vendors.
                </p>
              </div>
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleLoadSampleData()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {seeding ? 'Loading Workspace...' : 'Load Sample Vendors & Chats'}
              </button>
            </div>
          )}

          {activeTab === 'inbox' && (
            <WhatsAppInboxView
              uid={activeUid}
              customers={customers}
              selectedCustomerId={selectedCustomerId}
              onSelectCustomer={setSelectedCustomerId}
              messages={messages}
              vendors={vendors}
              purchaseOrders={purchaseOrders}
              invoices={invoices}
              settings={effectiveSettings}
              onOpenSimulateModal={() => setSimulateOpen(true)}
              onNavigateToOrders={() => setActiveTab('orders')}
              onOpenOrderQuotes={(orderId) => {
                setFocusedOrderId(orderId);
                setActiveTab('orders');
              }}
              onCreateOrOpenInvoice={handleCreateOrOpenInvoice}
            />
          )}

          {activeTab === 'orders' && (
            <PurchaseOrdersView
              uid={activeUid}
              orders={purchaseOrders}
              vendors={vendors}
              invoices={invoices}
              focusedOrderId={focusedOrderId}
              onOpenCustomerChat={(customerId) => {
                setSelectedCustomerId(customerId);
                setActiveTab('inbox');
              }}
              onCreateOrOpenInvoice={handleCreateOrOpenInvoice}
            />
          )}

          {activeTab === 'invoices' && (
            <InvoicesView
              uid={activeUid}
              invoices={invoices}
              customers={customers}
              selectedInvoiceId={selectedInvoiceId}
              onSelectInvoiceId={setSelectedInvoiceId}
              pendingDraft={pendingInvoiceDraft}
              onClearPendingDraft={() => setPendingInvoiceDraft(null)}
              onOpenCustomerChat={(customerId) => {
                setSelectedCustomerId(customerId);
                setActiveTab('inbox');
              }}
            />
          )}

          {activeTab === 'vendors' && (
            <VendorsView uid={activeUid} vendors={vendors} />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              uid={activeUid}
              customers={customers}
              onOpenChat={(customerId) => {
                setSelectedCustomerId(customerId);
                setActiveTab('inbox');
              }}
            />
          )}

          {activeTab === 'setup' && (
            <AutomationSetupView
              uid={activeUid}
              settings={effectiveSettings}
              onSettingsUpdated={setSettings}
              systemStatus={systemStatus}
            />
          )}
        </main>
      </div>

      <SimulateMessageModal
        uid={activeUid}
        open={simulateOpen}
        onClose={() => setSimulateOpen(false)}
        customers={customers}
        vendors={vendors}
        settings={effectiveSettings}
        onCompleted={(result) => {
          setSelectedCustomerId(result.customerId);
          setActiveTab('inbox');
          setToastNotice(
            result.createdOrders.length > 0
              ? `Found what the customer needs: "${result.analysis.needsSummary}". Pick a vendor category on the right to send it.`
              : `Message added: ${result.analysis.needsSummary}`
          );
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}
