# Security Specification & Invariants

## 1. Data Invariants
1. **Strict Workspace Isolation**: Every `Customer`, `WhatsAppMessage`, `Vendor`, `PurchaseOrder`, and `CrmSettings` document belongs to a single verified `ownerId` matching `request.auth.uid`. No cross-tenant reads or list queries are permitted.
2. **Master Gate on Subcollections**: `/customers/{customerId}/messages/{messageId}` verifies ownership via `get(/databases/$(database)/documents/customers/$(customerId)).data.ownerId == request.auth.uid` and enforces `incoming().customerId == customerId`.
3. **Referential Integrity on Purchase Orders**: Creating a `PurchaseOrder` verifies that both the referenced `customerId` and `vendorId` documents exist in Firestore and belong to `request.auth.uid`.
4. **Immutable Ownership & Temporal Integrity**: `ownerId` and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
5. **Terminal State Locking**: Once a `PurchaseOrder` reaches `'delivered'` or `'cancelled'`, client updates are blocked.
6. **Verified Email Mandate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Customer Create**: `ownerId: "other_user_uid"` when `auth.uid == "user_a"`.
2. **Shadow Field Injection on Vendor Create**: Adding undeclared `"isAdminApproved": true` alongside valid vendor fields.
3. **Unverified Email Write**: Authenticated token with `email_verified: false` creating a customer.
4. **Blanket List Query Scraping**: Querying `/customers` without `where('ownerId', '==', auth.uid)`.
5. **Path Variable Poisoning**: Writing to `/vendors/invalid$id*123` or ID longer than 128 chars.
6. **Orphaned Purchase Order**: Creating `/purchaseOrders/po_1` referencing a non-existent `vendorId` or a vendor owned by another user.
7. **Timestamp Forgery**: Creating a message with backdated `createdAt` != `request.time`.
8. **Immutable Field Mutation**: Updating `ownerId` or `createdAt` on an existing `PurchaseOrder`.
9. **Terminal State Bypass**: Updating a `PurchaseOrder` from `status: "delivered"` back to `"ordered"`.
10. **Array Flood Attack**: Creating a `Vendor` with 500 `catalogItems` or non-string first element `[12345]`.
11. **Oversized String DoS**: Sending a `body` string exceeding 4,000 characters in a `WhatsAppMessage`.
12. **Subcollection Cross-Customer Write**: Writing a message under `/customers/cust_a/messages/msg_1` with `customerId: "cust_b"`.
