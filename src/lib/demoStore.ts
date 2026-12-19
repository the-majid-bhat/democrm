import { Timestamp } from 'firebase/firestore';
import type {
  CrmSettingsRecord,
  CustomerRecord,
  InvoiceRecord,
  PurchaseOrderRecord,
  VendorQuoteRecord,
  VendorRecord,
  WhatsAppMessageRecord,
} from '../types/crm';

export const DEMO_UID = 'demo_workspace';
const STORAGE_KEY = 'relaydesk_demo_workspace_v2';

export interface DemoDatabase {
  customers: CustomerRecord[];
  messagesByCustomer: Record<string, WhatsAppMessageRecord[]>;
  vendors: VendorRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  vendorQuotesByOrder: Record<string, VendorQuoteRecord[]>;
  invoices: InvoiceRecord[];
  settings: CrmSettingsRecord;
}

type Listener = () => void;
const listeners = new Set<Listener>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeDemoStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function minsAgo(minutes: number): Timestamp {
  return Timestamp.fromDate(new Date(Date.now() - minutes * 60 * 1000));
}

function buildInitialDemoData(): DemoDatabase {
  const v1Id = 'demo_vendor_pkg_1';
  const v1bId = 'demo_vendor_pkg_2';
  const v1cId = 'demo_vendor_pkg_3';
  const v2Id = 'demo_vendor_hw_1';
  const v2bId = 'demo_vendor_hw_2';
  const v3Id = 'demo_vendor_ind_1';
  const v3bId = 'demo_vendor_ind_2';
  const v4Id = 'demo_vendor_bev_1';
  const v4bId = 'demo_vendor_bev_2';
  const v5Id = 'demo_vendor_off_1';
  const v5bId = 'demo_vendor_off_2';

  const c1Id = 'demo_cust_elena';
  const c2Id = 'demo_cust_marcus';
  const c3Id = 'demo_cust_priya';

  const vendors: VendorRecord[] = [
    {
      id: v1Id,
      ownerId: DEMO_UID,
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
      createdAt: minsAgo(2400),
      updatedAt: minsAgo(120),
    },
    {
      id: v1bId,
      ownerId: DEMO_UID,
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
      createdAt: minsAgo(2300),
      updatedAt: minsAgo(120),
    },
    {
      id: v1cId,
      ownerId: DEMO_UID,
      name: 'WestCoast PackPro',
      category: 'Packaging & Labels',
      whatsappPhone: '+14155550381',
      email: 'rfq@westcoastpack.example',
      webhookUrl: '',
      catalogItems: ['Bubble Mailers', 'Thermal Labels', 'Heavy Duty Cartons'],
      leadTimeHours: 20,
      unitPriceAvg: 25,
      autoOrderEnabled: false,
      active: true,
      createdAt: minsAgo(2200),
      updatedAt: minsAgo(120),
    },
    {
      id: v2Id,
      ownerId: DEMO_UID,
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
      createdAt: minsAgo(2400),
      updatedAt: minsAgo(120),
    },
    {
      id: v2bId,
      ownerId: DEMO_UID,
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
      createdAt: minsAgo(2100),
      updatedAt: minsAgo(120),
    },
    {
      id: v3Id,
      ownerId: DEMO_UID,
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
      createdAt: minsAgo(2400),
      updatedAt: minsAgo(120),
    },
    {
      id: v3bId,
      ownerId: DEMO_UID,
      name: 'IronGate Valve & Safety',
      category: 'Industrial & Electrical',
      whatsappPhone: '+14155550283',
      email: 'quotes@irongate.example',
      webhookUrl: '',
      catalogItems: ['Hydraulic Control Valves', 'Safety Gloves & PPE', 'Stainless Fastener Kits'],
      leadTimeHours: 28,
      unitPriceAvg: 84,
      autoOrderEnabled: false,
      active: true,
      createdAt: minsAgo(2000),
      updatedAt: minsAgo(120),
    },
    {
      id: v4Id,
      ownerId: DEMO_UID,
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
      createdAt: minsAgo(2400),
      updatedAt: minsAgo(120),
    },
    {
      id: v4bId,
      ownerId: DEMO_UID,
      name: 'Golden Gate Roasters Supply',
      category: 'Hospitality & Beverage',
      whatsappPhone: '+14155550284',
      email: 'orders@ggroasters.example',
      webhookUrl: '',
      catalogItems: ['Arabica Espresso Beans 5kg', 'Oat Milk Cases', 'Matcha Ceremonial Tin', 'Paper Cup Lids'],
      leadTimeHours: 16,
      unitPriceAvg: 36,
      autoOrderEnabled: false,
      active: true,
      createdAt: minsAgo(1900),
      updatedAt: minsAgo(120),
    },
    {
      id: v5Id,
      ownerId: DEMO_UID,
      name: 'Summit Office & IT Equipment',
      category: 'Office & Computing',
      whatsappPhone: '+14155550185',
      email: 'orders@summitoffice.example',
      webhookUrl: '',
      catalogItems: ['27-inch 4K Office Monitors', 'Business Laptops & Docks', 'Laser Printer Toner Cartridges', 'A4 Copy Paper Cartons'],
      leadTimeHours: 24,
      unitPriceAvg: 210,
      autoOrderEnabled: false,
      active: true,
      createdAt: minsAgo(2400),
      updatedAt: minsAgo(120),
    },
    {
      id: v5bId,
      ownerId: DEMO_UID,
      name: 'Metro Workspace Supply',
      category: 'Office & Computing',
      whatsappPhone: '+14155550285',
      email: 'desk@metroworkspace.example',
      webhookUrl: '',
      catalogItems: ['Ergonomic Mesh Chairs', 'A4 Copy Paper Cartons', '27-inch Monitors', 'Toner Cartridges'],
      leadTimeHours: 24,
      unitPriceAvg: 195,
      autoOrderEnabled: false,
      active: true,
      createdAt: minsAgo(1800),
      updatedAt: minsAgo(120),
    },
  ];

  const customers: CustomerRecord[] = [
    {
      id: c1Id,
      ownerId: DEMO_UID,
      name: 'Elena Rostova',
      phone: '+14155550129',
      company: 'Harbor Logistics Co.',
      segment: 'Enterprise',
      lastMessagePreview: 'Hi team, our Oakland fulfillment bay is running low. Can you arrange 30 boxes of 4x6 thermal shipping labels by tomorrow?',
      lastMessageAt: minsAgo(10),
      unreadCount: 1,
      totalOrders: 1,
      createdAt: minsAgo(1200),
      updatedAt: minsAgo(10),
    },
    {
      id: c2Id,
      ownerId: DEMO_UID,
      name: 'Marcus Chen',
      phone: '+16505550174',
      company: 'Roast & Foundry Cafe',
      segment: 'Wholesale',
      lastMessagePreview: 'Morning! Need 12 bags of Arabica espresso beans (5kg) and 20 cases of oat barista milk for our weekend rush.',
      lastMessageAt: minsAgo(42),
      unreadCount: 0,
      totalOrders: 1,
      createdAt: minsAgo(1800),
      updatedAt: minsAgo(42),
    },
    {
      id: c3Id,
      ownerId: DEMO_UID,
      name: 'Priya Nair',
      phone: '+14085550162',
      company: 'Apex Fabrication',
      segment: 'VIP',
      lastMessagePreview: 'Urgent restock: 10 hydraulic control valves and 25 pairs of heavy-duty safety gloves needed on Floor 2.',
      lastMessageAt: minsAgo(135),
      unreadCount: 0,
      totalOrders: 1,
      createdAt: minsAgo(2200),
      updatedAt: minsAgo(135),
    },
  ];

  const messagesByCustomer: Record<string, WhatsAppMessageRecord[]> = {
    [c1Id]: [
      {
        id: 'demo_msg_c1_1',
        ownerId: DEMO_UID,
        customerId: c1Id,
        direction: 'inbound',
        senderName: 'Elena Rostova',
        body: 'Hi team, our Oakland fulfillment bay is running low. Can you arrange 30 boxes of 4x6 thermal shipping labels by tomorrow?',
        detectedNeedsSummary: '30 boxes Thermal Shipping Labels 4x6 (Oakland fulfillment bay)',
        detectedItems: [
          '30 boxes Thermal Shipping Labels 4x6 -> Category: Packaging & Labels',
        ],
        analysisStatus: 'detected',
        waMessageId: 'wamid_demo_101',
        createdAt: minsAgo(10),
      },
    ],
    [c2Id]: [
      {
        id: 'demo_msg_c2_1',
        ownerId: DEMO_UID,
        customerId: c2Id,
        direction: 'inbound',
        senderName: 'Marcus Chen',
        body: 'Morning! Need 12 bags of Arabica espresso beans (5kg) and 20 cases of oat barista milk for our weekend rush.',
        detectedNeedsSummary: '12 bags Arabica Espresso Beans 5kg + 20 cases Oat Barista Milk',
        detectedItems: [
          '12 bags Arabica Espresso Beans 5kg -> Category: Hospitality & Beverage',
          '20 cases Oat Barista Milk -> Category: Hospitality & Beverage',
        ],
        analysisStatus: 'ordered',
        waMessageId: 'wamid_demo_201',
        createdAt: minsAgo(42),
      },
    ],
    [c3Id]: [
      {
        id: 'demo_msg_c3_1',
        ownerId: DEMO_UID,
        customerId: c3Id,
        direction: 'inbound',
        senderName: 'Priya Nair',
        body: 'Urgent restock: 10 hydraulic control valves and 25 pairs of heavy-duty safety gloves needed on Floor 2.',
        detectedNeedsSummary: '10 Hydraulic Control Valves + 25 pairs Heavy-Duty Safety Gloves',
        detectedItems: [
          '10 units Hydraulic Control Valves -> Category: Industrial & Electrical',
          '25 pairs Heavy-Duty Safety Gloves -> Category: Industrial & Electrical',
        ],
        analysisStatus: 'ordered',
        waMessageId: 'wamid_demo_301',
        createdAt: minsAgo(135),
      },
    ],
  };

  const purchaseOrders: PurchaseOrderRecord[] = [
    {
      id: 'demo_po_4825',
      ownerId: DEMO_UID,
      orderNumber: 'LEAD-4825',
      customerId: c1Id,
      customerName: 'Elena Rostova',
      customerPhone: '+14155550129',
      vendorId: v1Id,
      vendorName: 'Packaging & Labels (Ready to send)',
      vendorPhone: '+14155550181',
      sourceMessageId: 'demo_msg_c1_1',
      itemSummary: 'Need 30 boxes of 4x6 Thermal Shipping Labels delivered to Oakland fulfillment bay by tomorrow.',
      quantity: 30,
      unit: 'boxes',
      estimatedTotal: 720,
      urgency: 'priority',
      matchedVendorNames: [
        'Apex Thermal & Packaging Supply (+14155550181)',
        'Bay Area Box & Label Co. (+14155550281)',
        'WestCoast PackPro (+14155550381)',
      ],
      matchReason: 'Packaging & Labels',
      dispatchChannel: 'manual',
      dispatchNote: 'Ready to send. Pick a vendor category and click Send.',
      status: 'draft',
      createdAt: minsAgo(10),
      updatedAt: minsAgo(10),
    },
    {
      id: 'demo_po_4821',
      ownerId: DEMO_UID,
      orderNumber: 'LEAD-4821',
      customerId: c2Id,
      customerName: 'Marcus Chen',
      customerPhone: '+16505550174',
      vendorId: v4Id,
      vendorName: 'Hospitality & Beverage (2 vendors)',
      vendorPhone: '+14155550184',
      sourceMessageId: 'demo_msg_c2_1',
      itemSummary: '12 bags Arabica Espresso Beans (5kg) and 20 cases Oat Barista Milk needed for weekend rush.',
      quantity: 32,
      unit: 'units',
      estimatedTotal: 1216,
      urgency: 'priority',
      matchedVendorNames: [
        'Pacific Brew & Pantry Wholesale (+14155550184)',
        'Golden Gate Roasters Supply (+14155550284)',
      ],
      matchReason: 'Hospitality & Beverage',
      dispatchChannel: 'crm_auto_ledger',
      dispatchNote: 'Sent requirement to 2/2 vendor(s) in Hospitality & Beverage: Pacific Brew & Pantry Wholesale (+14155550184), Golden Gate Roasters Supply (+14155550284).',
      status: 'ordered',
      createdAt: minsAgo(41),
      updatedAt: minsAgo(41),
    },
    {
      id: 'demo_po_4820',
      ownerId: DEMO_UID,
      orderNumber: 'LEAD-4820',
      customerId: c3Id,
      customerName: 'Priya Nair',
      customerPhone: '+14085550162',
      vendorId: v3Id,
      vendorName: 'Industrial & Electrical (2 vendors)',
      vendorPhone: '+14155550183',
      sourceMessageId: 'demo_msg_c3_1',
      itemSummary: '10 Hydraulic Control Valves and 25 pairs Heavy-Duty Safety Gloves needed urgently on Floor 2.',
      quantity: 35,
      unit: 'units',
      estimatedTotal: 1340,
      urgency: 'urgent',
      matchedVendorNames: [
        'Vanguard Industrial MRO (+14155550183)',
        'IronGate Valve & Safety (+14155550283)',
      ],
      matchReason: 'Industrial & Electrical',
      dispatchChannel: 'crm_auto_ledger',
      dispatchNote: 'Sent requirement to 2/2 vendor(s) in Industrial & Electrical: Vanguard Industrial MRO (+14155550183), IronGate Valve & Safety (+14155550283).',
      status: 'confirmed',
      createdAt: minsAgo(134),
      updatedAt: minsAgo(30),
    },
  ];

  const invoices: InvoiceRecord[] = [
    {
      id: 'demo_inv_1041',
      ownerId: DEMO_UID,
      dmNumber: 'DM-1041',
      invoiceDate: '05/12/26',
      customerId: '',
      orderId: '',
      sellerName: 'USHA SALES CORPORATION',
      sellerGstin: '27CZJPM2714D1ZI',
      sellerDealsIn: 'PROFILE SHEET, PLATE, TMT, CEMENT, JALI, WIRES',
      jurisdiction: 'Subject to Nagpur Jurisdiction',
      buyerBillTo: 'Rajesh Bhai',
      buyerPhone: '+919823011220',
      consigneeShipTo: 'Nagpur Site Delivery',
      despatchFrom: 'Nagpur Yard',
      vehicleNo: 'MH49B22286',
      transport: 'Local Truck',
      items: [
        {
          srNo: '1',
          product: 'TMT 8mm',
          colour: '',
          company: '',
          sectionSizeWeight: '8mm',
          quantityBp: '13B',
          quantityWeight: 780,
          quantityWeightUnit: '',
          rate: 54,
          amount: 42120,
        },
        {
          srNo: '',
          product: 'TMT 10mm',
          colour: '',
          company: '',
          sectionSizeWeight: '10mm',
          quantityBp: '7B',
          quantityWeight: 510,
          quantityWeightUnit: '',
          rate: 51.5,
          amount: 26265,
        },
        {
          srNo: '',
          product: 'TMT 12mm',
          colour: '',
          company: '',
          sectionSizeWeight: '12mm',
          quantityBp: '13B',
          quantityWeight: 880,
          quantityWeightUnit: '',
          rate: 51.5,
          amount: 45320,
        },
        {
          srNo: '',
          product: 'TAR',
          colour: '',
          company: '',
          sectionSizeWeight: '',
          quantityBp: '1B',
          quantityWeight: 10,
          quantityWeightUnit: 'kg',
          rate: 75,
          amount: 750,
        },
        {
          srNo: '2',
          product: 'Killa / Chin / Lock',
          colour: '',
          company: '',
          sectionSizeWeight: '',
          quantityBp: '',
          quantityWeight: 0,
          quantityWeightUnit: '',
          rate: 1456,
          amount: 1456,
        },
      ],
      loadingCharge: 600,
      freightCharge: 2600,
      subTotal: 115911,
      grandTotal: 119111,
      totalWeight: 2180,
      status: 'issued',
      createdAt: minsAgo(90),
      updatedAt: minsAgo(90),
    },
  ];

  const vendorQuotesByOrder: Record<string, VendorQuoteRecord[]> = {
    demo_po_4821: [
      {
        id: 'demo_vq_1',
        ownerId: DEMO_UID,
        orderId: 'demo_po_4821',
        vendorId: v4Id,
        vendorName: 'Pacific Brew & Pantry Wholesale',
        vendorPhone: '+14155550184',
        direction: 'inbound_quote',
        quotedPrice: 1220,
        deliveryTime: '12 hrs (Tomorrow 9 AM)',
        messageText: 'Stock ready! Total $1,220 for 12 bags Arabica 5kg + 20 cases oat milk. Can deliver tomorrow 9 AM.',
        selected: false,
        createdAt: minsAgo(35),
      },
      {
        id: 'demo_vq_2',
        ownerId: DEMO_UID,
        orderId: 'demo_po_4821',
        vendorId: v4bId,
        vendorName: 'Golden Gate Roasters Supply',
        vendorPhone: '+14155550284',
        direction: 'inbound_quote',
        quotedPrice: 1140,
        deliveryTime: '16 hrs (Tomorrow Afternoon)',
        messageText: 'Best wholesale quote: $1,140 total including delivery. Fresh roast batch packed today.',
        selected: false,
        createdAt: minsAgo(28),
      },
      {
        id: 'demo_vq_3',
        ownerId: DEMO_UID,
        orderId: 'demo_po_4821',
        vendorId: v4bId,
        vendorName: 'Golden Gate Roasters Supply',
        vendorPhone: '+14155550284',
        direction: 'outbound_reply',
        quotedPrice: 0,
        deliveryTime: '',
        messageText: 'Can you deliver before 11 AM if we confirm right now?',
        selected: false,
        createdAt: minsAgo(20),
      },
    ],
    demo_po_4820: [
      {
        id: 'demo_vq_4',
        ownerId: DEMO_UID,
        orderId: 'demo_po_4820',
        vendorId: v3bId,
        vendorName: 'IronGate Valve & Safety',
        vendorPhone: '+14155550283',
        direction: 'inbound_quote',
        quotedPrice: 1290,
        deliveryTime: 'Same day (4 PM)',
        messageText: 'All 10 hydraulic valves + 25 gloves available in stock. Total $1,290, dispatch today at 4 PM.',
        selected: true,
        createdAt: minsAgo(90),
      },
      {
        id: 'demo_vq_5',
        ownerId: DEMO_UID,
        orderId: 'demo_po_4820',
        vendorId: v3Id,
        vendorName: 'Vanguard Industrial MRO',
        vendorPhone: '+14155550183',
        direction: 'inbound_quote',
        quotedPrice: 1380,
        deliveryTime: '36 hrs',
        messageText: 'We can supply for $1,380 total, dispatch in 36 hours.',
        selected: false,
        createdAt: minsAgo(82),
      },
    ],
  };

  const settings: CrmSettingsRecord = {
    ownerId: DEMO_UID,
    businessName: 'RelayDesk Demo Workspace',
    whatsappDisplayNumber: '+1 (415) 555-0140',
    autoDispatchEnabled: false,
    notifyCustomerOnOrder: false,
    autoApprovalMaxAmount: 10000,
    updatedAt: minsAgo(60),
  };

  return {
    customers,
    messagesByCustomer,
    vendors,
    purchaseOrders,
    vendorQuotesByOrder,
    invoices,
    settings,
  };
}

function serializeTimestamp(ts: Timestamp | null): number | null {
  if (!ts || typeof ts.toMillis !== 'function') return null;
  return ts.toMillis();
}

function deserializeTimestamp(ms: unknown): Timestamp | null {
  if (typeof ms === 'number' && Number.isFinite(ms)) {
    return Timestamp.fromMillis(ms);
  }
  return Timestamp.now();
}

export function loadDemoDb(): DemoDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = buildInitialDemoData();
      saveDemoDb(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as {
      customers: Array<Omit<CustomerRecord, 'lastMessageAt' | 'createdAt' | 'updatedAt'> & { lastMessageAt: number | null; createdAt: number | null; updatedAt: number | null }>;
      messagesByCustomer: Record<string, Array<Omit<WhatsAppMessageRecord, 'createdAt'> & { createdAt: number | null }>>;
      vendors: Array<Omit<VendorRecord, 'createdAt' | 'updatedAt'> & { createdAt: number | null; updatedAt: number | null }>;
      purchaseOrders: Array<Omit<PurchaseOrderRecord, 'createdAt' | 'updatedAt'> & { createdAt: number | null; updatedAt: number | null }>;
      vendorQuotesByOrder?: Record<string, Array<Omit<VendorQuoteRecord, 'createdAt'> & { createdAt: number | null }>>;
      invoices?: Array<Omit<InvoiceRecord, 'createdAt' | 'updatedAt'> & { createdAt: number | null; updatedAt: number | null }>;
      settings: Omit<CrmSettingsRecord, 'updatedAt'> & { updatedAt: number | null };
    };

    const hydratedInvoices: InvoiceRecord[] = Array.isArray(parsed.invoices)
      ? parsed.invoices.map((inv) => ({
          ...inv,
          createdAt: deserializeTimestamp(inv.createdAt),
          updatedAt: deserializeTimestamp(inv.updatedAt),
        }))
      : buildInitialDemoData().invoices;

    const hydratedVendorQuotes: Record<string, VendorQuoteRecord[]> = parsed.vendorQuotesByOrder
      ? Object.fromEntries(
          Object.entries(parsed.vendorQuotesByOrder).map(([oid, list]) => [
            oid,
            (list || []).map((q) => ({
              ...q,
              createdAt: deserializeTimestamp(q.createdAt),
            })),
          ])
        )
      : buildInitialDemoData().vendorQuotesByOrder;

    return {
      customers: parsed.customers.map((c) => ({
        ...c,
        lastMessageAt: deserializeTimestamp(c.lastMessageAt),
        createdAt: deserializeTimestamp(c.createdAt),
        updatedAt: deserializeTimestamp(c.updatedAt),
      })),
      messagesByCustomer: Object.fromEntries(
        Object.entries(parsed.messagesByCustomer || {}).map(([cid, list]) => [
          cid,
          list.map((m) => ({
            ...m,
            createdAt: deserializeTimestamp(m.createdAt),
          })),
        ])
      ),
      vendors: parsed.vendors.map((v) => ({
        ...v,
        createdAt: deserializeTimestamp(v.createdAt),
        updatedAt: deserializeTimestamp(v.updatedAt),
      })),
      purchaseOrders: parsed.purchaseOrders.map((po) => ({
        ...po,
        createdAt: deserializeTimestamp(po.createdAt),
        updatedAt: deserializeTimestamp(po.updatedAt),
      })),
      vendorQuotesByOrder: hydratedVendorQuotes,
      invoices: hydratedInvoices,
      settings: {
        ...parsed.settings,
        updatedAt: deserializeTimestamp(parsed.settings?.updatedAt),
      },
    };
  } catch {
    const fresh = buildInitialDemoData();
    saveDemoDb(fresh);
    return fresh;
  }
}

export function saveDemoDb(dbData: DemoDatabase): void {
  try {
    const serializable = {
      customers: dbData.customers.map((c) => ({
        ...c,
        lastMessageAt: serializeTimestamp(c.lastMessageAt),
        createdAt: serializeTimestamp(c.createdAt),
        updatedAt: serializeTimestamp(c.updatedAt),
      })),
      messagesByCustomer: Object.fromEntries(
        Object.entries(dbData.messagesByCustomer).map(([cid, list]) => [
          cid,
          list.map((m) => ({
            ...m,
            createdAt: serializeTimestamp(m.createdAt),
          })),
        ])
      ),
      vendors: dbData.vendors.map((v) => ({
        ...v,
        createdAt: serializeTimestamp(v.createdAt),
        updatedAt: serializeTimestamp(v.updatedAt),
      })),
      purchaseOrders: dbData.purchaseOrders.map((po) => ({
        ...po,
        createdAt: serializeTimestamp(po.createdAt),
        updatedAt: serializeTimestamp(po.updatedAt),
      })),
      vendorQuotesByOrder: Object.fromEntries(
        Object.entries(dbData.vendorQuotesByOrder || {}).map(([oid, list]) => [
          oid,
          (list || []).map((q) => ({
            ...q,
            createdAt: serializeTimestamp(q.createdAt),
          })),
        ])
      ),
      invoices: (dbData.invoices || []).map((inv) => ({
        ...inv,
        createdAt: serializeTimestamp(inv.createdAt),
        updatedAt: serializeTimestamp(inv.updatedAt),
      })),
      settings: {
        ...dbData.settings,
        updatedAt: serializeTimestamp(dbData.settings.updatedAt),
      },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch (err) {
    console.error('Failed to persist demo workspace to localStorage:', err);
  }
  emitChange();
}

export function resetDemoWorkspace(): DemoDatabase {
  const fresh = buildInitialDemoData();
  saveDemoDb(fresh);
  return fresh;
}
