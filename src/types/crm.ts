import type { Timestamp } from 'firebase/firestore';

export type CustomerSegment = 'Enterprise' | 'Retail' | 'Wholesale' | 'VIP' | 'Standard';
export type MessageDirection = 'inbound' | 'outbound';
export type AnalysisStatus = 'pending' | 'detected' | 'ordered' | 'manual_review';
export type OrderUrgency = 'standard' | 'priority' | 'urgent';
export type OrderStatus = 'draft' | 'ordered' | 'confirmed' | 'delivered' | 'cancelled';
export type DispatchChannel = 'whatsapp_cloud' | 'vendor_webhook' | 'crm_auto_ledger' | 'manual';

export interface CustomerRecord {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  company: string;
  segment: CustomerSegment;
  lastMessagePreview: string;
  lastMessageAt: Timestamp | null;
  unreadCount: number;
  totalOrders: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WhatsAppMessageRecord {
  id: string;
  ownerId: string;
  customerId: string;
  direction: MessageDirection;
  senderName: string;
  body: string;
  detectedNeedsSummary: string;
  detectedItems: string[];
  analysisStatus: AnalysisStatus;
  waMessageId: string;
  createdAt: Timestamp | null;
}

export interface VendorRecord {
  id: string;
  ownerId: string;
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
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PurchaseOrderRecord {
  id: string;
  ownerId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vendorId: string;
  vendorName: string;
  vendorPhone: string;
  sourceMessageId: string;
  itemSummary: string;
  quantity: number;
  unit: string;
  estimatedTotal: number;
  urgency: OrderUrgency;
  matchedVendorNames: string[];
  matchReason: string;
  dispatchChannel: DispatchChannel;
  dispatchNote: string;
  status: OrderStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CrmSettingsRecord {
  ownerId: string;
  businessName: string;
  whatsappDisplayNumber: string;
  autoDispatchEnabled: boolean;
  notifyCustomerOnOrder: boolean;
  autoApprovalMaxAmount: number;
  updatedAt: Timestamp | null;
}

export interface DetectedNeedItem {
  itemName: string;
  quantity: number;
  unit: string;
  specifications: string;
  urgency: OrderUrgency;
  matchedVendorId: string;
  matchedVendorName: string;
  matchScore: number;
  matchReason: string;
  estimatedTotal: number;
}

export interface RankedVendorCandidate {
  vendorId: string;
  vendorName: string;
  category: string;
  matchScore: number;
  reason: string;
  canFulfillItems: string[];
}

export interface AnalyzeAndRouteResponse {
  hasProcurementNeed: boolean;
  needsSummary: string;
  suggestedCategory: string;
  extractedRequirementText: string;
  detectedItems: DetectedNeedItem[];
  rankedVendors: RankedVendorCandidate[];
  customerReplyDraft: string;
}

export interface CategoryBroadcastResult {
  category: string;
  sentCount: number;
  totalTargeted: number;
  dispatchChannel: DispatchChannel;
  broadcastBody: string;
  dispatchNote: string;
  results: Array<{
    vendorId: string;
    vendorName: string;
    whatsappPhone: string;
    channel: DispatchChannel;
    status: 'sent' | 'failed';
    detail: string;
  }>;
}

export interface WhatsAppSystemStatus {
  whatsappCloudConfigured: boolean;
  webhookVerifyConfigured: boolean;
  geminiConfigured: boolean;
  webhookUrl: string;
  recentEventCount: number;
}

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'cancelled';

export interface InvoiceLineItem {
  srNo: string;
  product: string;
  colour: string;
  company: string;
  sectionSizeWeight: string;
  quantityBp: string;
  quantityWeight: number;
  quantityWeightUnit: string;
  rate: number;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  dmNumber: string;
  invoiceDate: string;
  customerId: string;
  orderId: string;
  sellerName: string;
  sellerGstin: string;
  sellerDealsIn: string;
  jurisdiction: string;
  buyerBillTo: string;
  buyerPhone: string;
  consigneeShipTo: string;
  despatchFrom: string;
  vehicleNo: string;
  transport: string;
  items: InvoiceLineItem[];
  loadingCharge: number;
  freightCharge: number;
  subTotal: number;
  grandTotal: number;
  totalWeight: number;
  status: InvoiceStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type VendorQuoteDirection = 'inbound_quote' | 'outbound_reply';

export interface VendorQuoteRecord {
  id: string;
  ownerId: string;
  orderId: string;
  vendorId: string;
  vendorName: string;
  vendorPhone: string;
  direction: VendorQuoteDirection;
  quotedPrice: number;
  deliveryTime: string;
  messageText: string;
  selected: boolean;
  createdAt: Timestamp | null;
}


