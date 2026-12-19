import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEMO_UID,
  loadDemoDb,
  saveDemoDb,
  subscribeDemoStore,
} from './demoStore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { analyzeMessageLocally } from './offlineAnalyzer';
import type {
  AnalysisStatus,
  AnalyzeAndRouteResponse,
  CategoryBroadcastResult,
  CrmSettingsRecord,
  CustomerRecord,
  CustomerSegment,
  DispatchChannel,
  InvoiceLineItem,
  InvoiceRecord,
  InvoiceStatus,
  OrderStatus,
  OrderUrgency,
  PurchaseOrderRecord,
  VendorQuoteDirection,
  VendorQuoteRecord,
  VendorRecord,
  WhatsAppMessageRecord,
} from '../types/crm';

function clampString(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampStringList(arr: string[], maxItems: number, maxLen: number): string[] {
  return arr
    .map((s) => String(s).trim().slice(0, maxLen))
    .filter((s) => s.length > 0)
    .slice(0, maxItems);
}

function generateOrderNumber(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const suffix = Date.now().toString().slice(-3);
  return `PO-${num}${suffix}`;
}

function generateLeadNumber(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `LEAD-${num}`;
}

function makeDemoId(prefix: string): string {
  return `demo_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isDemoId(id: string): boolean {
  return id.startsWith('demo_');
}

export function subscribeCustomers(
  uid: string,
  onData: (customers: CustomerRecord[]) => void
): Unsubscribe {
  if (uid === DEMO_UID) {
    const emit = () => {
      const data = loadDemoDb().customers.slice().sort((a, b) => {
        const am = a.lastMessageAt?.toMillis() ?? 0;
        const bm = b.lastMessageAt?.toMillis() ?? 0;
        return bm - am;
      });
      onData(data);
    };
    emit();
    return subscribeDemoStore(emit);
  }

  const path = 'customers';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('lastMessageAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: CustomerRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CustomerRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCustomerMessages(
  uid: string,
  customerId: string,
  onData: (messages: WhatsAppMessageRecord[]) => void
): Unsubscribe {
  if (uid === DEMO_UID || isDemoId(customerId)) {
    const emit = () => {
      const msgs = (loadDemoDb().messagesByCustomer[customerId] || []).slice();
      onData(msgs);
    };
    emit();
    return subscribeDemoStore(emit);
  }

  const path = `customers/${customerId}/messages`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: WhatsAppMessageRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<WhatsAppMessageRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeVendors(
  uid: string,
  onData: (vendors: VendorRecord[]) => void
): Unsubscribe {
  if (uid === DEMO_UID) {
    const emit = () => {
      onData(loadDemoDb().vendors.slice());
    };
    emit();
    return subscribeDemoStore(emit);
  }

  const path = 'vendors';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: VendorRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<VendorRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePurchaseOrders(
  uid: string,
  onData: (orders: PurchaseOrderRecord[]) => void
): Unsubscribe {
  if (uid === DEMO_UID) {
    const emit = () => {
      const rows = loadDemoDb().purchaseOrders.slice().sort((a, b) => {
        const am = a.createdAt?.toMillis() ?? 0;
        const bm = b.createdAt?.toMillis() ?? 0;
        return bm - am;
      });
      onData(rows);
    };
    emit();
    return subscribeDemoStore(emit);
  }

  const path = 'purchaseOrders';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: PurchaseOrderRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PurchaseOrderRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeInvoices(
  uid: string,
  onData: (invoices: InvoiceRecord[]) => void
): Unsubscribe {
  if (uid === DEMO_UID) {
    const emit = () => {
      const rows = (loadDemoDb().invoices || []).slice().sort((a, b) => {
        const am = a.createdAt?.toMillis() ?? 0;
        const bm = b.createdAt?.toMillis() ?? 0;
        return bm - am;
      });
      onData(rows);
    };
    emit();
    return subscribeDemoStore(emit);
  }

  const path = 'invoices';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: InvoiceRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<InvoiceRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOrderVendorQuotes(
  uid: string,
  orderId: string,
  onData: (quotes: VendorQuoteRecord[]) => void
): Unsubscribe {
  if (uid === DEMO_UID || isDemoId(orderId)) {
    const emit = () => {
      const list = (loadDemoDb().vendorQuotesByOrder?.[orderId] || []).slice().sort((a, b) => {
        const am = a.createdAt?.toMillis() ?? 0;
        const bm = b.createdAt?.toMillis() ?? 0;
        return am - bm;
      });
      onData(list);
    };
    emit();
    return subscribeDemoStore(emit);
  }

  const path = `purchaseOrders/${orderId}/vendorQuotes`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: VendorQuoteRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<VendorQuoteRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function loadOrCreateCrmSettings(uid: string, businessName: string): Promise<CrmSettingsRecord> {
  if (uid === DEMO_UID) {
    return loadDemoDb().settings;
  }

  const path = `crmSettings/${uid}`;
  try {
    const ref = doc(db, 'crmSettings', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as CrmSettingsRecord;
    }

    const initial: Omit<CrmSettingsRecord, 'updatedAt'> & { updatedAt: ReturnType<typeof serverTimestamp> } = {
      ownerId: uid,
      businessName: clampString(businessName || 'RelayDesk Operations', 120),
      whatsappDisplayNumber: '+1 (415) 555-0140',
      autoDispatchEnabled: false,
      notifyCustomerOnOrder: false,
      autoApprovalMaxAmount: 10000,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, initial);
    return {
      ...initial,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCrmSettings(
  uid: string,
  updates: Pick<
    CrmSettingsRecord,
    'businessName' | 'whatsappDisplayNumber' | 'autoDispatchEnabled' | 'notifyCustomerOnOrder' | 'autoApprovalMaxAmount'
  >
): Promise<void> {
  if (uid === DEMO_UID) {
    const demoDb = loadDemoDb();
    demoDb.settings = {
      ...demoDb.settings,
      businessName: clampString(updates.businessName || 'RelayDesk Demo Workspace', 120),
      whatsappDisplayNumber: clampString(updates.whatsappDisplayNumber, 32),
      autoDispatchEnabled: Boolean(updates.autoDispatchEnabled),
      notifyCustomerOnOrder: Boolean(updates.notifyCustomerOnOrder),
      autoApprovalMaxAmount: Math.max(0, Math.min(10000000, Number(updates.autoApprovalMaxAmount) || 0)),
      updatedAt: Timestamp.now(),
    };
    saveDemoDb(demoDb);
    return;
  }

  const path = `crmSettings/${uid}`;
  try {
    const ref = doc(db, 'crmSettings', uid);
    await updateDoc(ref, {
      businessName: clampString(updates.businessName || 'RelayDesk Operations', 120),
      whatsappDisplayNumber: clampString(updates.whatsappDisplayNumber, 32),
      autoDispatchEnabled: Boolean(updates.autoDispatchEnabled),
      notifyCustomerOnOrder: Boolean(updates.notifyCustomerOnOrder),
      autoApprovalMaxAmount: Math.max(0, Math.min(10000000, Number(updates.autoApprovalMaxAmount) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createOrUpdateVendor(
  uid: string,
  input: {
    id?: string;
    name: string;
    category: string;
    whatsappPhone: string;
    email: string;
    webhookUrl: string;
    catalogItems: string[];
    leadTimeHours: number;
    unitPriceAvg: number;
    autoOrderEnabled: boolean;
    active: boolean;
  }
): Promise<string> {
  const cleanCatalog = clampStringList(input.catalogItems, 30, 120);
  if (cleanCatalog.length === 0) {
    cleanCatalog.push('General Supply');
  }

  if (uid === DEMO_UID) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    if (input.id) {
      demoDb.vendors = demoDb.vendors.map((v) =>
        v.id === input.id
          ? {
              ...v,
              name: clampString(input.name, 120),
              category: clampString(input.category, 80),
              whatsappPhone: clampString(input.whatsappPhone, 32),
              email: clampString(input.email, 160),
              webhookUrl: clampString(input.webhookUrl, 300),
              catalogItems: cleanCatalog,
              leadTimeHours: Math.max(1, Math.min(720, Number(input.leadTimeHours) || 24)),
              unitPriceAvg: Math.max(0, Math.min(1000000, Number(input.unitPriceAvg) || 0)),
              autoOrderEnabled: Boolean(input.autoOrderEnabled),
              active: Boolean(input.active),
              updatedAt: now,
            }
          : v
      );
      saveDemoDb(demoDb);
      return input.id;
    }

    const id = makeDemoId('vendor');
    demoDb.vendors.unshift({
      id,
      ownerId: DEMO_UID,
      name: clampString(input.name, 120),
      category: clampString(input.category, 80),
      whatsappPhone: clampString(input.whatsappPhone, 32),
      email: clampString(input.email, 160),
      webhookUrl: clampString(input.webhookUrl, 300),
      catalogItems: cleanCatalog,
      leadTimeHours: Math.max(1, Math.min(720, Number(input.leadTimeHours) || 24)),
      unitPriceAvg: Math.max(0, Math.min(1000000, Number(input.unitPriceAvg) || 0)),
      autoOrderEnabled: Boolean(input.autoOrderEnabled),
      active: Boolean(input.active),
      createdAt: now,
      updatedAt: now,
    });
    saveDemoDb(demoDb);
    return id;
  }

  if (input.id) {
    const path = `vendors/${input.id}`;
    try {
      await updateDoc(doc(db, 'vendors', input.id), {
        name: clampString(input.name, 120),
        category: clampString(input.category, 80),
        whatsappPhone: clampString(input.whatsappPhone, 32),
        email: clampString(input.email, 160),
        webhookUrl: clampString(input.webhookUrl, 300),
        catalogItems: cleanCatalog,
        leadTimeHours: Math.max(1, Math.min(720, Number(input.leadTimeHours) || 24)),
        unitPriceAvg: Math.max(0, Math.min(1000000, Number(input.unitPriceAvg) || 0)),
        autoOrderEnabled: Boolean(input.autoOrderEnabled),
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
      return input.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const ref = doc(collection(db, 'vendors'));
    const path = `vendors/${ref.id}`;
    try {
      await setDoc(ref, {
        ownerId: uid,
        name: clampString(input.name, 120),
        category: clampString(input.category, 80),
        whatsappPhone: clampString(input.whatsappPhone, 32),
        email: clampString(input.email, 160),
        webhookUrl: clampString(input.webhookUrl, 300),
        catalogItems: cleanCatalog,
        leadTimeHours: Math.max(1, Math.min(720, Number(input.leadTimeHours) || 24)),
        unitPriceAvg: Math.max(0, Math.min(1000000, Number(input.unitPriceAvg) || 0)),
        autoOrderEnabled: Boolean(input.autoOrderEnabled),
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return ref.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function toggleVendorFlags(
  vendorId: string,
  updates: { autoOrderEnabled?: boolean; active?: boolean }
): Promise<void> {
  if (isDemoId(vendorId)) {
    const demoDb = loadDemoDb();
    demoDb.vendors = demoDb.vendors.map((v) =>
      v.id === vendorId ? { ...v, ...updates, updatedAt: Timestamp.now() } : v
    );
    saveDemoDb(demoDb);
    return;
  }

  const path = `vendors/${vendorId}`;
  try {
    await updateDoc(doc(db, 'vendors', vendorId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeVendor(vendorId: string): Promise<void> {
  if (isDemoId(vendorId)) {
    const demoDb = loadDemoDb();
    demoDb.vendors = demoDb.vendors.filter((v) => v.id !== vendorId);
    saveDemoDb(demoDb);
    return;
  }

  const path = `vendors/${vendorId}`;
  try {
    await deleteDoc(doc(db, 'vendors', vendorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrUpdateCustomer(
  uid: string,
  input: {
    id?: string;
    name: string;
    phone: string;
    company: string;
    segment: CustomerSegment;
  }
): Promise<string> {
  if (uid === DEMO_UID) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    if (input.id) {
      demoDb.customers = demoDb.customers.map((c) =>
        c.id === input.id
          ? {
              ...c,
              name: clampString(input.name, 120),
              phone: clampString(input.phone, 32),
              company: clampString(input.company, 120),
              segment: input.segment,
              updatedAt: now,
            }
          : c
      );
      saveDemoDb(demoDb);
      return input.id;
    }

    const id = makeDemoId('cust');
    demoDb.customers.unshift({
      id,
      ownerId: DEMO_UID,
      name: clampString(input.name, 120),
      phone: clampString(input.phone, 32),
      company: clampString(input.company, 120),
      segment: input.segment,
      lastMessagePreview: 'Conversation opened in CRM',
      lastMessageAt: now,
      unreadCount: 0,
      totalOrders: 0,
      createdAt: now,
      updatedAt: now,
    });
    demoDb.messagesByCustomer[id] = [];
    saveDemoDb(demoDb);
    return id;
  }

  if (input.id) {
    const path = `customers/${input.id}`;
    try {
      await updateDoc(doc(db, 'customers', input.id), {
        name: clampString(input.name, 120),
        phone: clampString(input.phone, 32),
        company: clampString(input.company, 120),
        segment: input.segment,
        updatedAt: serverTimestamp(),
      });
      return input.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const ref = doc(collection(db, 'customers'));
    const path = `customers/${ref.id}`;
    try {
      await setDoc(ref, {
        ownerId: uid,
        name: clampString(input.name, 120),
        phone: clampString(input.phone, 32),
        company: clampString(input.company, 120),
        segment: input.segment,
        lastMessagePreview: 'Conversation opened in CRM',
        lastMessageAt: serverTimestamp(),
        unreadCount: 0,
        totalOrders: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return ref.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function markCustomerRead(customerId: string): Promise<void> {
  if (isDemoId(customerId)) {
    const demoDb = loadDemoDb();
    demoDb.customers = demoDb.customers.map((c) =>
      c.id === customerId ? { ...c, unreadCount: 0, updatedAt: Timestamp.now() } : c
    );
    saveDemoDb(demoDb);
    return;
  }

  const path = `customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      unreadCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePurchaseOrderStatus(
  orderId: string,
  status: OrderStatus,
  dispatchChannel?: DispatchChannel,
  dispatchNote?: string
): Promise<void> {
  if (isDemoId(orderId)) {
    const demoDb = loadDemoDb();
    demoDb.purchaseOrders = demoDb.purchaseOrders.map((po) =>
      po.id === orderId
        ? {
            ...po,
            status,
            dispatchChannel: dispatchChannel || po.dispatchChannel,
            dispatchNote: typeof dispatchNote === 'string' ? clampString(dispatchNote, 500) : po.dispatchNote,
            updatedAt: Timestamp.now(),
          }
        : po
    );
    saveDemoDb(demoDb);
    return;
  }

  const path = `purchaseOrders/${orderId}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (dispatchChannel) payload.dispatchChannel = dispatchChannel;
    if (typeof dispatchNote === 'string') payload.dispatchNote = clampString(dispatchNote, 500);
    await updateDoc(doc(db, 'purchaseOrders', orderId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function dispatchDraftOrderToVendor(
  order: PurchaseOrderRecord,
  targetVendor: VendorRecord
): Promise<void> {
  const res = await fetch('/api/vendors/dispatch-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      vendor: {
        id: targetVendor.id,
        name: targetVendor.name,
        whatsappPhone: targetVendor.whatsappPhone,
        email: targetVendor.email,
        webhookUrl: targetVendor.webhookUrl,
      },
      itemSummary: order.itemSummary,
      quantity: order.quantity,
      unit: order.unit,
      estimatedTotal: order.estimatedTotal,
      urgency: order.urgency,
    }),
  });

  const data = (await res.json()) as {
    dispatchChannel?: DispatchChannel;
    status?: OrderStatus;
    dispatchNote?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to dispatch purchase order to vendor.');
  }

  if (isDemoId(order.id) || order.ownerId === DEMO_UID) {
    const demoDb = loadDemoDb();
    demoDb.purchaseOrders = demoDb.purchaseOrders.map((po) =>
      po.id === order.id
        ? {
            ...po,
            vendorId: targetVendor.id,
            vendorName: clampString(targetVendor.name, 120),
            vendorPhone: clampString(targetVendor.whatsappPhone, 32),
            status: data.status || 'ordered',
            dispatchChannel: data.dispatchChannel || 'crm_auto_ledger',
            dispatchNote: clampString(data.dispatchNote || `Dispatched to ${targetVendor.name}`, 500),
            estimatedTotal: order.estimatedTotal || Math.round(order.quantity * targetVendor.unitPriceAvg * 100) / 100,
            updatedAt: Timestamp.now(),
          }
        : po
    );
    saveDemoDb(demoDb);
    return;
  }

  const path = `purchaseOrders/${order.id}`;
  try {
    await updateDoc(doc(db, 'purchaseOrders', order.id), {
      vendorId: targetVendor.id,
      vendorName: clampString(targetVendor.name, 120),
      vendorPhone: clampString(targetVendor.whatsappPhone, 32),
      status: data.status || 'ordered',
      dispatchChannel: data.dispatchChannel || 'crm_auto_ledger',
      dispatchNote: clampString(data.dispatchNote || `Dispatched to ${targetVendor.name}`, 500),
      estimatedTotal: order.estimatedTotal || Math.round(order.quantity * targetVendor.unitPriceAvg * 100) / 100,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function buildEmptyInvoiceDraft(uid: string): Omit<InvoiceRecord, 'id' | 'createdAt' | 'updatedAt'> {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const dmNum = `DM-${Math.floor(1050 + Math.random() * 8900)}`;

  return {
    ownerId: uid,
    dmNumber: dmNum,
    invoiceDate: `${dd}/${mm}/${yy}`,
    customerId: '',
    orderId: '',
    sellerName: 'USHA SALES CORPORATION',
    sellerGstin: '27CZJPM2714D1ZI',
    sellerDealsIn: 'PROFILE SHEET, PLATE, TMT, CEMENT, JALI, WIRES',
    jurisdiction: 'Subject to Nagpur Jurisdiction',
    buyerBillTo: '',
    buyerPhone: '',
    consigneeShipTo: '',
    despatchFrom: 'Nagpur Yard',
    vehicleNo: '',
    transport: '',
    items: [
      {
        srNo: '1',
        product: '',
        colour: '',
        company: '',
        sectionSizeWeight: '',
        quantityBp: '',
        quantityWeight: 0,
        quantityWeightUnit: '',
        rate: 0,
        amount: 0,
      },
    ],
    loadingCharge: 0,
    freightCharge: 0,
    subTotal: 0,
    grandTotal: 0,
    totalWeight: 0,
    status: 'draft',
  };
}

export function buildInvoiceDraftFromOrder(
  uid: string,
  order: PurchaseOrderRecord,
  customer?: CustomerRecord
): Omit<InvoiceRecord, 'id' | 'createdAt' | 'updatedAt'> {
  const base = buildEmptyInvoiceDraft(uid);
  const qty = Math.max(1, Number(order.quantity) || 1);
  const est = Math.max(0, Number(order.estimatedTotal) || 0);
  const unitRate = est > 0 ? Math.round((est / qty) * 100) / 100 : 0;
  const amount = Math.round(qty * unitRate * 100) / 100;

  return {
    ...base,
    customerId: order.customerId,
    orderId: order.id,
    buyerBillTo: clampString(
      customer?.company ? `${order.customerName} (${customer.company})` : order.customerName,
      160
    ),
    buyerPhone: clampString(order.customerPhone, 32),
    consigneeShipTo: clampString(customer?.company || order.customerName, 200),
    items: [
      {
        srNo: '1',
        product: clampString(order.itemSummary, 160),
        colour: '',
        company: '',
        sectionSizeWeight: '',
        quantityBp: `${qty} ${order.unit}`,
        quantityWeight: qty,
        quantityWeightUnit: '',
        rate: unitRate,
        amount,
      },
    ],
    subTotal: amount,
    grandTotal: amount,
    totalWeight: qty,
    status: 'draft',
  };
}

export async function saveInvoice(
  uid: string,
  input: Omit<InvoiceRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const cleanItems: InvoiceLineItem[] = (input.items || [])
    .slice(0, 40)
    .map((item) => ({
      srNo: clampString(item.srNo, 12),
      product: clampString(item.product, 160),
      colour: clampString(item.colour, 40),
      company: clampString(item.company, 60),
      sectionSizeWeight: clampString(item.sectionSizeWeight, 60),
      quantityBp: clampString(item.quantityBp, 32),
      quantityWeight: Math.max(0, Number(item.quantityWeight) || 0),
      quantityWeightUnit: clampString(item.quantityWeightUnit, 16),
      rate: Math.max(0, Number(item.rate) || 0),
      amount: Math.max(0, Number(item.amount) || 0),
    }));

  if (cleanItems.length === 0) {
    cleanItems.push({
      srNo: '1',
      product: 'General Supply',
      colour: '',
      company: '',
      sectionSizeWeight: '',
      quantityBp: '',
      quantityWeight: 0,
      quantityWeightUnit: '',
      rate: 0,
      amount: 0,
    });
  }

  const subTotal = Math.round(cleanItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;
  const totalWeight = Math.round(cleanItems.reduce((s, it) => s + it.quantityWeight, 0) * 100) / 100;
  const loadingCharge = Math.max(0, Number(input.loadingCharge) || 0);
  const freightCharge = Math.max(0, Number(input.freightCharge) || 0);
  const grandTotal = Math.round((subTotal + loadingCharge + freightCharge) * 100) / 100;

  const payload = {
    ownerId: uid,
    dmNumber: clampString(input.dmNumber || 'DM-1001', 40),
    invoiceDate: clampString(input.invoiceDate || new Date().toLocaleDateString('en-GB'), 32),
    customerId: clampString(input.customerId, 128),
    orderId: clampString(input.orderId, 128),
    sellerName: clampString(input.sellerName || 'USHA SALES CORPORATION', 120),
    sellerGstin: clampString(input.sellerGstin, 40),
    sellerDealsIn: clampString(input.sellerDealsIn, 200),
    jurisdiction: clampString(input.jurisdiction, 120),
    buyerBillTo: clampString(input.buyerBillTo, 160),
    buyerPhone: clampString(input.buyerPhone, 32),
    consigneeShipTo: clampString(input.consigneeShipTo, 200),
    despatchFrom: clampString(input.despatchFrom, 160),
    vehicleNo: clampString(input.vehicleNo, 40),
    transport: clampString(input.transport, 120),
    items: cleanItems,
    loadingCharge,
    freightCharge,
    subTotal,
    grandTotal,
    totalWeight,
    status: input.status,
  };

  if (uid === DEMO_UID || (input.id && isDemoId(input.id))) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    if (input.id) {
      demoDb.invoices = (demoDb.invoices || []).map((inv) =>
        inv.id === input.id ? { ...inv, ...payload, updatedAt: now } : inv
      );
      saveDemoDb(demoDb);
      return input.id;
    }
    const id = makeDemoId('inv');
    demoDb.invoices = [
      { id, ...payload, createdAt: now, updatedAt: now },
      ...(demoDb.invoices || []),
    ];
    saveDemoDb(demoDb);
    return id;
  }

  if (input.id) {
    const path = `invoices/${input.id}`;
    try {
      await updateDoc(doc(db, 'invoices', input.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      return input.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const ref = doc(collection(db, 'invoices'));
    const path = `invoices/${ref.id}`;
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return ref.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function updateInvoiceStatus(invoiceId: string, status: InvoiceStatus): Promise<void> {
  if (isDemoId(invoiceId)) {
    const demoDb = loadDemoDb();
    demoDb.invoices = (demoDb.invoices || []).map((inv) =>
      inv.id === invoiceId ? { ...inv, status, updatedAt: Timestamp.now() } : inv
    );
    saveDemoDb(demoDb);
    return;
  }

  const path = `invoices/${invoiceId}`;
  try {
    await updateDoc(doc(db, 'invoices', invoiceId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInvoice(invoiceId: string): Promise<void> {
  if (isDemoId(invoiceId)) {
    const demoDb = loadDemoDb();
    demoDb.invoices = (demoDb.invoices || []).filter((inv) => inv.id !== invoiceId);
    saveDemoDb(demoDb);
    return;
  }

  const path = `invoices/${invoiceId}`;
  try {
    await deleteDoc(doc(db, 'invoices', invoiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function broadcastLeadToVendorCategory(params: {
  order: PurchaseOrderRecord;
  category: string;
  requirementText: string;
  categoryVendors: VendorRecord[];
}): Promise<CategoryBroadcastResult> {
  const { order, category, requirementText, categoryVendors } = params;
  const activeTargets = categoryVendors.filter((v) => v.active);
  if (activeTargets.length === 0) {
    throw new Error(`No active vendors with WhatsApp numbers found in category "${category}".`);
  }

  const cleanRequirement = clampString(requirementText, 500);
  if (!cleanRequirement) {
    throw new Error('Requirement text cannot be empty before sending to vendors.');
  }

  let data: CategoryBroadcastResult;
  try {
    const res = await fetch('/api/vendors/broadcast-category', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: order.orderNumber,
        category,
        requirementText: cleanRequirement,
        customerName: order.customerName,
        urgency: order.urgency,
        vendors: activeTargets.map((v) => ({
          id: v.id,
          name: v.name,
          whatsappPhone: v.whatsappPhone,
          webhookUrl: v.webhookUrl,
        })),
      }),
    });

    const parsed = (await res.json()) as CategoryBroadcastResult & { error?: string };
    if (!res.ok) {
      throw new Error(parsed.error || 'Failed to broadcast requirement to vendor category.');
    }
    data = parsed;
  } catch (err) {
    if (order.ownerId !== DEMO_UID && !isDemoId(order.id)) {
      throw err;
    }
    data = {
      category,
      sentCount: activeTargets.length,
      totalTargeted: activeTargets.length,
      dispatchChannel: 'crm_auto_ledger',
      broadcastBody: cleanRequirement,
      dispatchNote: `Saved offline broadcast to ${activeTargets.length} vendor(s): ${activeTargets
        .map((v) => `${v.name} (${v.whatsappPhone})`)
        .join(', ')}.`,
      results: activeTargets.map((v) => ({
        vendorId: v.id,
        vendorName: v.name,
        whatsappPhone: v.whatsappPhone,
        channel: 'crm_auto_ledger',
        status: 'sent',
        detail: `Queued offline for ${v.whatsappPhone}`,
      })),
    };
  }

  const primaryVendor = activeTargets[0];
  const resolvedCategoryLabel =
    category === '__all__' ? 'Selected Vendors' : category;
  const vendorSummaryName = clampString(
    activeTargets.length === 1
      ? primaryVendor.name
      : `${resolvedCategoryLabel} (${activeTargets.length} vendors)`,
    120
  );
  const avgUnitPrice =
    activeTargets.reduce((sum, v) => sum + (Number(v.unitPriceAvg) || 0), 0) /
    activeTargets.length;
  const nextEstimatedTotal =
    avgUnitPrice > 0 && order.quantity > 0
      ? Math.round(order.quantity * avgUnitPrice * 100) / 100
      : order.estimatedTotal;

  const vendorList = clampStringList(
    activeTargets.map((v) => `${v.name} (${v.whatsappPhone})`),
    10,
    120
  );
  const dispatchNote = clampString(
    data.dispatchNote || `Sent requirement to ${activeTargets.length} vendor(s) in ${resolvedCategoryLabel}.`,
    500
  );

  if (isDemoId(order.id) || order.ownerId === DEMO_UID) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    demoDb.purchaseOrders = demoDb.purchaseOrders.map((po) =>
      po.id === order.id
        ? {
            ...po,
            vendorId: primaryVendor.id,
            vendorName: vendorSummaryName,
            vendorPhone: clampString(primaryVendor.whatsappPhone, 32),
            itemSummary: cleanRequirement,
            matchedVendorNames: vendorList,
            matchReason: clampString(
              category === '__all__' ? primaryVendor.category : category,
              500
            ),
            estimatedTotal: nextEstimatedTotal,
            status: 'ordered',
            dispatchChannel: data.dispatchChannel || 'crm_auto_ledger',
            dispatchNote,
            updatedAt: now,
          }
        : po
    );
    if (order.sourceMessageId && demoDb.messagesByCustomer[order.customerId]) {
      demoDb.messagesByCustomer[order.customerId] = demoDb.messagesByCustomer[order.customerId].map((m) =>
        m.id === order.sourceMessageId ? { ...m, analysisStatus: 'ordered' } : m
      );
    }
    saveDemoDb(demoDb);
    return data;
  }

  const path = `purchaseOrders/${order.id}`;
  try {
    await updateDoc(doc(db, 'purchaseOrders', order.id), {
      vendorId: primaryVendor.id,
      vendorName: vendorSummaryName,
      vendorPhone: clampString(primaryVendor.whatsappPhone, 32),
      itemSummary: cleanRequirement,
      matchedVendorNames: vendorList,
      status: 'ordered',
      dispatchChannel: data.dispatchChannel || 'crm_auto_ledger',
      dispatchNote,
      estimatedTotal: nextEstimatedTotal,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (order.sourceMessageId) {
    await updateDoc(doc(db, `customers/${order.customerId}/messages`, order.sourceMessageId), {
      analysisStatus: 'ordered',
    }).catch(() => undefined);
  }

  return data;
}

export async function sendOutboundWhatsAppReply(
  uid: string,
  customer: CustomerRecord,
  bodyText: string
): Promise<void> {
  const cleanBody = clampString(bodyText, 4000);
  if (!cleanBody) return;

  let waMessageId = `out_${Date.now()}`;
  try {
    const apiRes = await fetch('/api/whatsapp/send-message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toPhone: customer.phone,
        body: cleanBody,
      }),
    });

    const apiData = (await apiRes.json()) as { waMessageId?: string; error?: string };
    if (!apiRes.ok) {
      throw new Error(apiData.error || 'Failed to send WhatsApp reply.');
    }
    if (apiData.waMessageId) {
      waMessageId = apiData.waMessageId;
    }
  } catch (err) {
    if (uid !== DEMO_UID && !isDemoId(customer.id)) {
      throw err;
    }
  }

  if (uid === DEMO_UID || isDemoId(customer.id)) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    const msg: WhatsAppMessageRecord = {
      id: makeDemoId('msg'),
      ownerId: DEMO_UID,
      customerId: customer.id,
      direction: 'outbound',
      senderName: 'RelayDesk CRM',
      body: cleanBody,
      detectedNeedsSummary: '',
      detectedItems: [],
      analysisStatus: 'detected',
      waMessageId: clampString(waMessageId, 128),
      createdAt: now,
    };
    const existingList = demoDb.messagesByCustomer[customer.id] || [];
    demoDb.messagesByCustomer[customer.id] = [...existingList, msg];
    demoDb.customers = demoDb.customers.map((c) =>
      c.id === customer.id
        ? {
            ...c,
            lastMessagePreview: clampString(`You: ${cleanBody}`, 500),
            lastMessageAt: now,
            unreadCount: 0,
            updatedAt: now,
          }
        : c
    );
    saveDemoDb(demoDb);
    return;
  }

  const msgRef = doc(collection(db, `customers/${customer.id}/messages`));
  const msgPath = `customers/${customer.id}/messages/${msgRef.id}`;
  try {
    await setDoc(msgRef, {
      ownerId: uid,
      customerId: customer.id,
      direction: 'outbound',
      senderName: 'RelayDesk CRM',
      body: cleanBody,
      detectedNeedsSummary: '',
      detectedItems: [],
      analysisStatus: 'detected',
      waMessageId: clampString(waMessageId, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }

  const custPath = `customers/${customer.id}`;
  try {
    await updateDoc(doc(db, 'customers', customer.id), {
      lastMessagePreview: clampString(`You: ${cleanBody}`, 500),
      lastMessageAt: serverTimestamp(),
      unreadCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, custPath);
  }
}

export interface PipelineExecutionResult {
  customerId: string;
  messageId: string;
  analysis: AnalyzeAndRouteResponse;
  createdOrders: PurchaseOrderRecord[];
  autoReplySent: boolean;
}

export async function processInboundWhatsAppMessage(params: {
  uid: string;
  customerPhone: string;
  customerName: string;
  customerCompany?: string;
  messageText: string;
  waMessageId?: string;
  existingCustomers: CustomerRecord[];
  vendors: VendorRecord[];
  settings: CrmSettingsRecord;
}): Promise<PipelineExecutionResult> {
  const {
    uid,
    customerPhone,
    customerName,
    customerCompany,
    messageText,
    waMessageId,
    existingCustomers,
    vendors,
    settings,
  } = params;

  const isDemo = uid === DEMO_UID;
  const normalizedPhone = customerPhone.replace(/[^\d+]/g, '');
  let targetCustomer = existingCustomers.find(
    (c) => c.phone.replace(/[^\d]/g, '') === normalizedPhone.replace(/[^\d]/g, '')
  );

  let customerId: string;
  let messageId: string;
  let conversationHistory: Array<{ direction: string; body: string }> = [];

  if (isDemo) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    if (targetCustomer) {
      customerId = targetCustomer.id;
      conversationHistory = (demoDb.messagesByCustomer[customerId] || [])
        .slice(-6)
        .map((m) => ({ direction: m.direction, body: m.body }));
    } else {
      customerId = makeDemoId('cust');
      const newCustomer: CustomerRecord = {
        id: customerId,
        ownerId: DEMO_UID,
        name: clampString(customerName || `WhatsApp ${customerPhone}`, 120),
        phone: clampString(customerPhone, 32),
        company: clampString(customerCompany || 'WhatsApp Inbound', 120),
        segment: 'Standard',
        lastMessagePreview: clampString(messageText, 500),
        lastMessageAt: now,
        unreadCount: 1,
        totalOrders: 0,
        createdAt: now,
        updatedAt: now,
      };
      demoDb.customers.unshift(newCustomer);
      demoDb.messagesByCustomer[customerId] = [];
      targetCustomer = newCustomer;
    }

    messageId = makeDemoId('msg');
    const inboundMsg: WhatsAppMessageRecord = {
      id: messageId,
      ownerId: DEMO_UID,
      customerId,
      direction: 'inbound',
      senderName: clampString(customerName || targetCustomer.name || customerPhone, 120),
      body: clampString(messageText, 4000),
      detectedNeedsSummary: '',
      detectedItems: [],
      analysisStatus: 'pending',
      waMessageId: clampString(waMessageId || `wa_${Date.now()}`, 128),
      createdAt: now,
    };
    demoDb.messagesByCustomer[customerId] = [...(demoDb.messagesByCustomer[customerId] || []), inboundMsg];
    demoDb.customers = demoDb.customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            lastMessagePreview: clampString(messageText, 500),
            lastMessageAt: now,
            unreadCount: c.unreadCount + 1,
            updatedAt: now,
          }
        : c
    );
    saveDemoDb(demoDb);
  } else {
    if (targetCustomer) {
      customerId = targetCustomer.id;
    } else {
      const custRef = doc(collection(db, 'customers'));
      customerId = custRef.id;
      const custPath = `customers/${customerId}`;
      try {
        await setDoc(custRef, {
          ownerId: uid,
          name: clampString(customerName || `WhatsApp ${customerPhone}`, 120),
          phone: clampString(customerPhone, 32),
          company: clampString(customerCompany || 'WhatsApp Inbound', 120),
          segment: 'Standard',
          lastMessagePreview: clampString(messageText, 500),
          lastMessageAt: serverTimestamp(),
          unreadCount: 1,
          totalOrders: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, custPath);
      }
    }

    if (targetCustomer) {
      try {
        const msgSnap = await getDocs(
          query(
            collection(db, `customers/${customerId}/messages`),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(6)
          )
        );
        conversationHistory = msgSnap.docs
          .map((d) => {
            const data = d.data() as WhatsAppMessageRecord;
            return { direction: data.direction, body: data.body };
          })
          .reverse();
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `customers/${customerId}/messages`);
      }
    }

    const msgRef = doc(collection(db, `customers/${customerId}/messages`));
    messageId = msgRef.id;
    const msgPath = `customers/${customerId}/messages/${messageId}`;
    try {
      await setDoc(msgRef, {
        ownerId: uid,
        customerId,
        direction: 'inbound',
        senderName: clampString(customerName || targetCustomer?.name || customerPhone, 120),
        body: clampString(messageText, 4000),
        detectedNeedsSummary: '',
        detectedItems: [],
        analysisStatus: 'pending',
        waMessageId: clampString(waMessageId || `wa_${Date.now()}`, 128),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }

    try {
      await updateDoc(doc(db, 'customers', customerId), {
        lastMessagePreview: clampString(messageText, 500),
        lastMessageAt: serverTimestamp(),
        unreadCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `customers/${customerId}`);
    }
  }

  // Call Gemini backend to detect customer needs & generate ranked vendor shortlist (with offline fallback in Demo Mode)
  let analysis: AnalyzeAndRouteResponse;
  try {
    const analyzeRes = await fetch('/api/crm/analyze-and-route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: customerName || targetCustomer?.name || 'Customer',
        customerPhone,
        messageText,
        conversationHistory,
        vendors,
      }),
    });

    const parsed = (await analyzeRes.json()) as AnalyzeAndRouteResponse & { error?: string };
    if (!analyzeRes.ok) {
      throw new Error(parsed.error || 'Failed to analyze WhatsApp message.');
    }
    analysis = parsed;
  } catch (err) {
    if (isDemo) {
      analysis = analyzeMessageLocally({
        customerName: customerName || targetCustomer?.name || 'Customer',
        messageText,
        vendors: vendors.filter((v) => v.active),
      });
    } else {
      await updateDoc(doc(db, `customers/${customerId}/messages`, messageId), {
        detectedNeedsSummary: 'Analysis paused — check Gemini API configuration',
        detectedItems: [],
        analysisStatus: 'manual_review',
      }).catch(() => undefined);
      throw err instanceof Error ? err : new Error('Failed to analyze WhatsApp message.');
    }
  }

  const detectedItemLabels = clampStringList(
    (analysis.detectedItems || []).map(
      (item) =>
        `${item.quantity} ${item.unit} ${item.itemName}${item.matchedVendorName ? ` -> ${item.matchedVendorName}` : ''}`
    ),
    15,
    200
  );

  const rankedNames = clampStringList(
    (analysis.rankedVendors || []).map((rv) => `${rv.vendorName} (${Math.round(rv.matchScore)}%)`),
    10,
    120
  );

  const createdOrders: PurchaseOrderRecord[] = [];
  const activeVendors = vendors.filter((v) => v.active);

  if (!settings.autoDispatchEnabled) {
    // Manual Vendor Category Broadcast mode:
    // Extract the structured JSON requirement as a Draft Lead ready for manual category broadcast.
    const items = analysis.detectedItems || [];
    const hasNeed = analysis.hasProcurementNeed || items.length > 0;

    if (hasNeed && activeVendors.length > 0) {
      const requestedCategory = String(analysis.suggestedCategory || '').trim();
      const matchedCategoryVendor =
        activeVendors.find((v) => v.category.toLowerCase() === requestedCategory.toLowerCase()) ||
        activeVendors.find((v) => v.id === analysis.rankedVendors?.[0]?.vendorId) ||
        activeVendors[0];

      const chosenCategory = matchedCategoryVendor.category;
      const categoryVendors = activeVendors.filter(
        (v) => v.category.toLowerCase() === chosenCategory.toLowerCase()
      );
      const effectiveCategoryVendors = categoryVendors.length > 0 ? categoryVendors : [matchedCategoryVendor];
      const primaryVendor = effectiveCategoryVendors[0];

      const totalQty = items.reduce((sum, it) => sum + Math.max(1, Number(it.quantity) || 1), 0) || 1;
      const totalEst =
        items.reduce(
          (sum, it) =>
            sum +
            (Number(it.estimatedTotal) > 0
              ? Number(it.estimatedTotal)
              : Math.max(1, Number(it.quantity) || 1) * primaryVendor.unitPriceAvg),
          0
        ) || primaryVendor.unitPriceAvg;

      const extractedText = clampString(
        analysis.extractedRequirementText ||
          analysis.needsSummary ||
          items
            .map((it) => `${it.quantity} ${it.unit} ${it.itemName}${it.specifications ? ` (${it.specifications})` : ''}`)
            .join('; '),
        500
      );
      const primaryUnit = clampString(items[0]?.unit || 'units', 40);
      const highestUrgency: OrderUrgency = items.some((i) => i.urgency === 'urgent')
        ? 'urgent'
        : items.some((i) => i.urgency === 'priority')
          ? 'priority'
          : 'standard';
      const leadNumber = generateLeadNumber();
      const categoryVendorList = clampStringList(
        effectiveCategoryVendors.map((v) => `${v.name} (${v.whatsappPhone})`),
        10,
        120
      );

      const poPayload = {
        ownerId: uid,
        orderNumber: leadNumber,
        customerId,
        customerName: clampString(customerName || targetCustomer?.name || 'Customer', 120),
        customerPhone: clampString(customerPhone, 32),
        vendorId: primaryVendor.id,
        vendorName: clampString(`${chosenCategory} (Ready to send)`, 120),
        vendorPhone: clampString(primaryVendor.whatsappPhone, 32),
        sourceMessageId: messageId,
        itemSummary: extractedText,
        quantity: totalQty,
        unit: primaryUnit,
        estimatedTotal: Math.round(totalEst * 100) / 100,
        urgency: highestUrgency,
        matchedVendorNames: categoryVendorList.length > 0 ? categoryVendorList : rankedNames,
        matchReason: clampString(chosenCategory, 500),
        dispatchChannel: 'manual' as DispatchChannel,
        dispatchNote: 'Ready to send. Pick a vendor category and click Send.',
        status: 'draft' as OrderStatus,
      };

      if (isDemo) {
        const demoDb = loadDemoDb();
        const now = Timestamp.now();
        const poRecord: PurchaseOrderRecord = {
          id: makeDemoId('po'),
          ...poPayload,
          createdAt: now,
          updatedAt: now,
        };
        demoDb.purchaseOrders.unshift(poRecord);
        saveDemoDb(demoDb);
        createdOrders.push(poRecord);
      } else {
        const poRef = doc(collection(db, 'purchaseOrders'));
        const poPath = `purchaseOrders/${poRef.id}`;
        try {
          await setDoc(poRef, {
            ...poPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdOrders.push({
            id: poRef.id,
            ...poPayload,
            createdAt: null,
            updatedAt: null,
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, poPath);
        }
      }
    }
  } else {
    const itemsByVendor = new Map<string, typeof analysis.detectedItems>();

    for (const item of analysis.detectedItems || []) {
      if (!item.matchedVendorId) continue;
      const vendorExists = activeVendors.find((v) => v.id === item.matchedVendorId);
      if (!vendorExists) continue;
      const bucket = itemsByVendor.get(vendorExists.id) || [];
      bucket.push(item);
      itemsByVendor.set(vendorExists.id, bucket);
    }

    for (const [vendorId, items] of itemsByVendor.entries()) {
      const matchedVendor = vendors.find((v) => v.id === vendorId);
      if (!matchedVendor) continue;

      const totalQty = items.reduce((sum, it) => sum + Math.max(1, Number(it.quantity) || 1), 0);
      const totalEst = items.reduce(
        (sum, it) =>
          sum +
          (Number(it.estimatedTotal) > 0
            ? Number(it.estimatedTotal)
            : Math.max(1, Number(it.quantity) || 1) * matchedVendor.unitPriceAvg),
        0
      );
      const itemSummary = clampString(
        items.map((it) => `${it.quantity} ${it.unit} ${it.itemName}${it.specifications ? ` (${it.specifications})` : ''}`).join('; '),
        500
      );
      const primaryUnit = clampString(items[0]?.unit || 'units', 40);
      const highestUrgency: OrderUrgency = items.some((i) => i.urgency === 'urgent')
        ? 'urgent'
        : items.some((i) => i.urgency === 'priority')
          ? 'priority'
          : 'standard';
      const matchReason = clampString(items.map((i) => i.matchReason).filter(Boolean).join(' · ') || 'Catalog match', 500);
      const orderNumber = generateOrderNumber();

      const shouldAutoDispatch =
        matchedVendor.autoOrderEnabled &&
        (settings.autoApprovalMaxAmount === 0 || totalEst <= settings.autoApprovalMaxAmount);

      let dispatchChannel: DispatchChannel = 'manual';
      let dispatchNote = 'Awaiting manual dispatch approval (vendor auto-order disabled or exceeds cap).';
      let orderStatus: OrderStatus = 'draft';

      if (shouldAutoDispatch) {
        const dispatchRes = await fetch('/api/vendors/dispatch-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber,
            customerName: customerName || targetCustomer?.name || 'Customer',
            customerPhone,
            vendor: {
              id: matchedVendor.id,
              name: matchedVendor.name,
              whatsappPhone: matchedVendor.whatsappPhone,
              email: matchedVendor.email,
              webhookUrl: matchedVendor.webhookUrl,
            },
            itemSummary,
            quantity: totalQty,
            unit: primaryUnit,
            estimatedTotal: Math.round(totalEst * 100) / 100,
            urgency: highestUrgency,
          }),
        });
        const dispatchData = (await dispatchRes.json()) as {
          dispatchChannel?: DispatchChannel;
          status?: OrderStatus;
          dispatchNote?: string;
          error?: string;
        };
        if (dispatchRes.ok) {
          dispatchChannel = dispatchData.dispatchChannel || 'crm_auto_ledger';
          dispatchNote = dispatchData.dispatchNote || `Auto-ordered from ${matchedVendor.name}`;
          orderStatus = dispatchData.status || 'ordered';
        } else {
          dispatchNote = dispatchData.error || 'Auto-dispatch failed; saved as draft.';
        }
      }

      const poPayload = {
        ownerId: uid,
        orderNumber,
        customerId,
        customerName: clampString(customerName || targetCustomer?.name || 'Customer', 120),
        customerPhone: clampString(customerPhone, 32),
        vendorId: matchedVendor.id,
        vendorName: clampString(matchedVendor.name, 120),
        vendorPhone: clampString(matchedVendor.whatsappPhone, 32),
        sourceMessageId: messageId,
        itemSummary,
        quantity: totalQty,
        unit: primaryUnit,
        estimatedTotal: Math.round(totalEst * 100) / 100,
        urgency: highestUrgency,
        matchedVendorNames: rankedNames,
        matchReason,
        dispatchChannel,
        dispatchNote: clampString(dispatchNote, 500),
        status: orderStatus,
      };

      if (isDemo) {
        const demoDb = loadDemoDb();
        const now = Timestamp.now();
        const poRecord: PurchaseOrderRecord = {
          id: makeDemoId('po'),
          ...poPayload,
          createdAt: now,
          updatedAt: now,
        };
        demoDb.purchaseOrders.unshift(poRecord);
        saveDemoDb(demoDb);
        createdOrders.push(poRecord);
      } else {
        const poRef = doc(collection(db, 'purchaseOrders'));
        const poPath = `purchaseOrders/${poRef.id}`;
        try {
          await setDoc(poRef, {
            ...poPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdOrders.push({
            id: poRef.id,
            ...poPayload,
            createdAt: null,
            updatedAt: null,
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, poPath);
        }
      }
    }
  }

  const finalStatus: AnalysisStatus =
    createdOrders.some((o) => o.status === 'ordered')
      ? 'ordered'
      : analysis.hasProcurementNeed
        ? createdOrders.length > 0
          ? 'detected'
          : 'manual_review'
        : 'detected';

  const summaryText = clampString(
    analysis.extractedRequirementText || analysis.needsSummary || 'General inquiry',
    1000
  );

  if (isDemo) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    demoDb.messagesByCustomer[customerId] = (demoDb.messagesByCustomer[customerId] || []).map((m) =>
      m.id === messageId
        ? {
            ...m,
            detectedNeedsSummary: summaryText,
            detectedItems: detectedItemLabels,
            analysisStatus: finalStatus,
          }
        : m
    );
    if (createdOrders.length > 0) {
      demoDb.customers = demoDb.customers.map((c) =>
        c.id === customerId
          ? { ...c, totalOrders: c.totalOrders + createdOrders.length, updatedAt: now }
          : c
      );
    }
    saveDemoDb(demoDb);
  } else {
    const msgPath = `customers/${customerId}/messages/${messageId}`;
    try {
      await updateDoc(doc(db, `customers/${customerId}/messages`, messageId), {
        detectedNeedsSummary: summaryText,
        detectedItems: detectedItemLabels,
        analysisStatus: finalStatus,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, msgPath);
    }

    if (createdOrders.length > 0) {
      try {
        await updateDoc(doc(db, 'customers', customerId), {
          totalOrders: increment(createdOrders.length),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `customers/${customerId}`);
      }
    }
  }

  let autoReplySent = false;
  if (settings.notifyCustomerOnOrder && createdOrders.length > 0 && analysis.customerReplyDraft) {
    const customerObj: CustomerRecord = targetCustomer || {
      id: customerId,
      ownerId: uid,
      name: customerName || 'Customer',
      phone: customerPhone,
      company: customerCompany || 'WhatsApp Inbound',
      segment: 'Standard',
      lastMessagePreview: messageText,
      lastMessageAt: null,
      unreadCount: 0,
      totalOrders: createdOrders.length,
      createdAt: null,
      updatedAt: null,
    };
    await sendOutboundWhatsAppReply(uid, customerObj, analysis.customerReplyDraft);
    autoReplySent = true;
  }

  return {
    customerId,
    messageId,
    analysis,
    createdOrders,
    autoReplySent,
  };
}

export async function seedStarterWorkspace(uid: string): Promise<void> {
  if (uid === DEMO_UID) return;
  const starterVendors = [
    {
      name: 'Apex Thermal & Packaging Supply',
      category: 'Packaging & Labels',
      whatsappPhone: '+14155550181',
      email: 'orders@apexpackaging.example',
      webhookUrl: '',
      catalogItems: ['Thermal Shipping Labels 4x6', 'A4 Adhesive Label Boxes', 'Corrugated Shipping Cartons', 'Packing Tape Rolls'],
      leadTimeHours: 18,
      unitPriceAvg: 24,
      autoOrderEnabled: false,
      active: true,
    },
    {
      name: 'Bay Area Box & Label Co.',
      category: 'Packaging & Labels',
      whatsappPhone: '+14155550281',
      email: 'quotes@bayareabox.example',
      webhookUrl: '',
      catalogItems: ['Thermal Shipping Labels 4x6', 'Custom Mailer Boxes', 'Stretch Wrap Film'],
      leadTimeHours: 24,
      unitPriceAvg: 22,
      autoOrderEnabled: false,
      active: true,
    },
    {
      name: 'Northstar Barcode & POS Hardware',
      category: 'Warehouse Hardware',
      whatsappPhone: '+14155550182',
      email: 'dispatch@northstarpos.example',
      webhookUrl: '',
      catalogItems: ['Wireless Barcode Scanners', 'Zebra Thermal Printers', 'POS Receipt Printers', 'RFID Handheld Readers'],
      leadTimeHours: 24,
      unitPriceAvg: 145,
      autoOrderEnabled: false,
      active: true,
    },
    {
      name: 'SignalScan Devices',
      category: 'Warehouse Hardware',
      whatsappPhone: '+14155550282',
      email: 'sales@signalscan.example',
      webhookUrl: '',
      catalogItems: ['Wireless Barcode Scanners', '2D Rugged Scanners', 'USB Scanner Cradles'],
      leadTimeHours: 36,
      unitPriceAvg: 138,
      autoOrderEnabled: false,
      active: true,
    },
    {
      name: 'Vanguard Industrial MRO',
      category: 'Industrial & Electrical',
      whatsappPhone: '+14155550183',
      email: 'fulfillment@vanguardmro.example',
      webhookUrl: '',
      catalogItems: ['Hydraulic Control Valves', '3-Phase Circuit Breakers', 'Heavy-Duty Safety Gloves', 'LED High-Bay Fixtures'],
      leadTimeHours: 36,
      unitPriceAvg: 88,
      autoOrderEnabled: false,
      active: true,
    },
    {
      name: 'Pacific Brew & Pantry Wholesale',
      category: 'Hospitality & Beverage',
      whatsappPhone: '+14155550184',
      email: 'wholesale@pacificbrew.example',
      webhookUrl: '',
      catalogItems: ['Arabica Espresso Beans 5kg', 'Oat Barista Milk Cases', '12oz Compostable Coffee Cups'],
      leadTimeHours: 12,
      unitPriceAvg: 38,
      autoOrderEnabled: false,
      active: true,
    },
  ];

  const createdVendorIds: string[] = [];
  for (const v of starterVendors) {
    const id = await createOrUpdateVendor(uid, v);
    createdVendorIds.push(id);
  }

  const cust1Id = await createOrUpdateCustomer(uid, {
    name: 'Elena Rostova',
    phone: '+14155550129',
    company: 'Harbor Logistics Co.',
    segment: 'Enterprise',
  });

  const cust2Id = await createOrUpdateCustomer(uid, {
    name: 'Marcus Chen',
    phone: '+16505550174',
    company: 'Roast & Foundry Cafe',
    segment: 'Wholesale',
  });

  const msg1Ref = doc(collection(db, `customers/${cust1Id}/messages`));
  await setDoc(msg1Ref, {
    ownerId: uid,
    customerId: cust1Id,
    direction: 'inbound',
    senderName: 'Elena Rostova',
    body: 'Hi team, our Oakland fulfillment bay is running low. Can you arrange 30 boxes of 4x6 thermal shipping labels by tomorrow?',
    detectedNeedsSummary: 'Need 30 boxes of 4x6 Thermal Shipping Labels delivered to Oakland fulfillment bay by tomorrow.',
    detectedItems: ['30 boxes Thermal Shipping Labels 4x6 -> Category: Packaging & Labels'],
    analysisStatus: 'detected',
    waMessageId: 'seed_msg_1',
    createdAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'customers', cust1Id), {
    lastMessagePreview: 'Hi team, our Oakland fulfillment bay is running low. Can you arrange 30 boxes of 4x6 thermal shipping labels...',
    lastMessageAt: serverTimestamp(),
    unreadCount: 1,
    totalOrders: 1,
    updatedAt: serverTimestamp(),
  });

  const leadRef = doc(collection(db, 'purchaseOrders'));
  await setDoc(leadRef, {
    ownerId: uid,
    orderNumber: 'LEAD-4825',
    customerId: cust1Id,
    customerName: 'Elena Rostova',
    customerPhone: '+14155550129',
    vendorId: createdVendorIds[0],
    vendorName: 'Packaging & Labels (Ready to send)',
    vendorPhone: '+14155550181',
    sourceMessageId: msg1Ref.id,
    itemSummary: 'Need 30 boxes of 4x6 Thermal Shipping Labels delivered to Oakland fulfillment bay by tomorrow.',
    quantity: 30,
    unit: 'boxes',
    estimatedTotal: 720,
    urgency: 'priority',
    matchedVendorNames: [
      'Apex Thermal & Packaging Supply (+14155550181)',
      'Bay Area Box & Label Co. (+14155550281)',
    ],
    matchReason: 'Packaging & Labels',
    dispatchChannel: 'manual',
    dispatchNote: 'Extracted from WhatsApp JSON. Pick a vendor category and send manually.',
    status: 'draft',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const msg2Ref = doc(collection(db, `customers/${cust2Id}/messages`));
  await setDoc(msg2Ref, {
    ownerId: uid,
    customerId: cust2Id,
    direction: 'inbound',
    senderName: 'Marcus Chen',
    body: 'Morning! Need 12 bags of Arabica espresso beans (5kg) and 20 cases of oat barista milk for our weekend rush.',
    detectedNeedsSummary: '12 bags Arabica Espresso Beans 5kg + 20 cases Oat Barista Milk',
    detectedItems: [
      '12 bags Arabica Espresso Beans 5kg -> Category: Hospitality & Beverage',
      '20 cases Oat Barista Milk -> Category: Hospitality & Beverage',
    ],
    analysisStatus: 'ordered',
    waMessageId: 'seed_msg_2',
    createdAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'customers', cust2Id), {
    lastMessagePreview: 'Morning! Need 12 bags of Arabica espresso beans (5kg) and 20 cases of oat barista milk...',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    totalOrders: 1,
    updatedAt: serverTimestamp(),
  });

  const poRef = doc(collection(db, 'purchaseOrders'));
  await setDoc(poRef, {
    ownerId: uid,
    orderNumber: 'LEAD-4821',
    customerId: cust2Id,
    customerName: 'Marcus Chen',
    customerPhone: '+16505550174',
    vendorId: createdVendorIds[5],
    vendorName: 'Hospitality & Beverage (1 vendor)',
    vendorPhone: '+14155550184',
    sourceMessageId: msg2Ref.id,
    itemSummary: '12 bags Arabica Espresso Beans (5kg); 20 cases Oat Barista Milk',
    quantity: 32,
    unit: 'units',
    estimatedTotal: 1216,
    urgency: 'priority',
    matchedVendorNames: ['Pacific Brew & Pantry Wholesale (+14155550184)'],
    matchReason: 'Hospitality & Beverage',
    dispatchChannel: 'crm_auto_ledger',
    dispatchNote: 'Sent requirement to 1/1 vendor(s) in Hospitality & Beverage: Pacific Brew & Pantry Wholesale (+14155550184).',
    status: 'ordered',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function addVendorQuoteEntry(params: {
  uid: string;
  orderId: string;
  vendor: { id: string; name: string; whatsappPhone: string };
  direction: VendorQuoteDirection;
  quotedPrice?: number;
  deliveryTime?: string;
  messageText: string;
}): Promise<string> {
  const { uid, orderId, vendor, direction, messageText } = params;
  const cleanText = clampString(messageText, 2000);
  if (!cleanText) {
    throw new Error('Message text is required.');
  }

  const cleanPrice = Math.max(0, Number(params.quotedPrice) || 0);
  const cleanDelivery = clampString(params.deliveryTime, 80);

  // If operator is replying directly to a vendor, dispatch via WhatsApp Cloud API (with offline/demo fallback)
  if (direction === 'outbound_reply') {
    try {
      const res = await fetch('/api/whatsapp/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toPhone: vendor.whatsappPhone,
          body: cleanText,
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Failed to send reply to vendor.');
      }
    } catch (err) {
      if (uid !== DEMO_UID && !isDemoId(orderId)) {
        throw err;
      }
    }
  }

  if (uid === DEMO_UID || isDemoId(orderId)) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    const id = makeDemoId('vq');
    const entry: VendorQuoteRecord = {
      id,
      ownerId: DEMO_UID,
      orderId,
      vendorId: vendor.id,
      vendorName: clampString(vendor.name, 120),
      vendorPhone: clampString(vendor.whatsappPhone, 32),
      direction,
      quotedPrice: direction === 'inbound_quote' ? cleanPrice : 0,
      deliveryTime: direction === 'inbound_quote' ? cleanDelivery : '',
      messageText: cleanText,
      selected: false,
      createdAt: now,
    };
    const current = demoDb.vendorQuotesByOrder || {};
    current[orderId] = [...(current[orderId] || []), entry];
    demoDb.vendorQuotesByOrder = current;
    saveDemoDb(demoDb);
    return id;
  }

  const ref = doc(collection(db, `purchaseOrders/${orderId}/vendorQuotes`));
  const path = `purchaseOrders/${orderId}/vendorQuotes/${ref.id}`;
  try {
    await setDoc(ref, {
      ownerId: uid,
      orderId,
      vendorId: vendor.id,
      vendorName: clampString(vendor.name, 120),
      vendorPhone: clampString(vendor.whatsappPhone, 32),
      direction,
      quotedPrice: direction === 'inbound_quote' ? cleanPrice : 0,
      deliveryTime: direction === 'inbound_quote' ? cleanDelivery : '',
      messageText: cleanText,
      selected: false,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function selectWinningVendorQuote(params: {
  uid: string;
  order: PurchaseOrderRecord;
  quote: VendorQuoteRecord;
  allOrderQuotes: VendorQuoteRecord[];
}): Promise<void> {
  const { uid, order, quote, allOrderQuotes } = params;
  const nextTotal = quote.quotedPrice > 0 ? quote.quotedPrice : order.estimatedTotal;
  const nextStatus: OrderStatus =
    order.status === 'delivered' || order.status === 'cancelled'
      ? order.status
      : 'confirmed';
  const nextNote = clampString(
    `Selected quote from ${quote.vendorName}${quote.quotedPrice > 0 ? ` (${quote.quotedPrice})` : ''}${quote.deliveryTime ? ` · ETA: ${quote.deliveryTime}` : ''}.`,
    500
  );

  if (uid === DEMO_UID || isDemoId(order.id)) {
    const demoDb = loadDemoDb();
    const now = Timestamp.now();
    const existingList = demoDb.vendorQuotesByOrder?.[order.id] || [];
    demoDb.vendorQuotesByOrder = {
      ...(demoDb.vendorQuotesByOrder || {}),
      [order.id]: existingList.map((q) => ({
        ...q,
        selected: q.id === quote.id,
      })),
    };
    demoDb.purchaseOrders = demoDb.purchaseOrders.map((po) =>
      po.id === order.id
        ? {
            ...po,
            vendorId: quote.vendorId,
            vendorName: clampString(quote.vendorName, 120),
            vendorPhone: clampString(quote.vendorPhone, 32),
            estimatedTotal: nextTotal,
            status: nextStatus,
            dispatchNote: nextNote,
            updatedAt: now,
          }
        : po
    );
    saveDemoDb(demoDb);
    return;
  }

  for (const q of allOrderQuotes) {
    const shouldSelect = q.id === quote.id;
    if (q.selected !== shouldSelect) {
      await updateDoc(doc(db, `purchaseOrders/${order.id}/vendorQuotes`, q.id), {
        selected: shouldSelect,
      }).catch(() => undefined);
    }
  }

  const orderPath = `purchaseOrders/${order.id}`;
  try {
    await updateDoc(doc(db, 'purchaseOrders', order.id), {
      vendorId: quote.vendorId,
      vendorName: clampString(quote.vendorName, 120),
      vendorPhone: clampString(quote.vendorPhone, 32),
      estimatedTotal: nextTotal,
      status: nextStatus,
      dispatchNote: nextNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
  }
}

