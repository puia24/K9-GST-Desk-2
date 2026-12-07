# K9 GST Desk — Security Specification (Phase 0)

## 1. Data Invariants
1. **Consultant-Only Portal Operations**: Only the verified Consultant Admin (`puia4mlbb@gmail.com`, `email_verified == true`, or `/admins/{uid}`) may read/write `shops/{shopId}/private/{docId}` (GST Portal credentials and fee amount), `challans`, `feeRecords`, `settings`, `shopGrants` mutations, and `PURCHASE_B2B` invoices.
2. **Shop Isolation for Clients**: An authenticated, email-verified user who is NOT the Consultant Admin can read a `shops/{shopId}` document and read/create `SALES_B2B`/`SALES_B2C` `invoices` ONLY if an active `shopGrants/{shopId}__{emailKey}` document exists with `active == true` and `email == request.auth.token.email.lower()`.
3. **Invoice Integrity & Attribution**: Any invoice created by an approved client MUST have `source == 'CLIENT'`, `category in ['SALES_B2B', 'SALES_B2C']`, `createdByUid == request.auth.uid`, `createdByEmail == request.auth.token.email.lower()`, `exists(/databases/$(database)/documents/shops/$(incoming().shopId))`, and `createdAt == request.time`.
4. **Immutable Ownership & Timestamps**: Once created, `id`, `shopId`, `createdAt`, and `createdByUid` on invoices cannot be altered. `updatedAt` must always equal `request.time`.
5. **No Shadow Fields or Resource Exhaustion**: Every collection enforces strict `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, `isValidId()` regex guards on path variables, bounded strings, and bounded arrays (`lineItems.size() <= 50`, `taxSlabs.size() <= 20`).

## 2. "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Request with `auth.token.email = "puia4mlbb@gmail.com"` and `email_verified = false` trying to read `/shops` or write `/invoices`.
2. **Client Reading Portal Passwords**: Approved client trying to `get` `/shops/shop-aizawl-1/private/credentials`.
3. **Client Listing All Shops**: Approved client running `list` on `/shops` without targeting only their granted shop.
4. **Client Querying Another Shop's Invoices**: Approved client for `shop-aizawl-1` querying `/invoices` with `where('shopId', '==', 'shop-lunglei-2')`.
5. **Client Forging Purchase ITC Invoice**: Approved client trying to create `/invoices/inv-hack` with `category: "PURCHASE_B2B"` to manipulate GSTR-3B ITC.
6. **Client Forging Creator Identity**: Approved client creating `/invoices/inv-spoof` with `createdByUid: "other-uid"` or `source: "CONSULTANT"`.
7. **Shadow Field Injection**: Approved client creating `/invoices/inv-shadow` with an extra ghost field `isAdminApproved: true`.
8. **Orphaned Invoice Write**: Authenticated user creating `/invoices/inv-orphan` referencing a non-existent `shopId: "non-existent-shop"`.
9. **Client Self-Granting Access**: Non-admin user creating `/shopGrants/shop-aizawl-1__hacker_gmail_com` with `active: true`.
10. **Client Deleting or Modifying Consultant Ledger**: Approved client trying to `update` or `delete` an existing `/invoices/{id}` document.
11. **Oversized Array / String Poisoning**: Creating an invoice with `lineItems` length > 50 or `description` > 500 chars or a 1KB malformed `invoiceId` containing `$` / spaces.
12. **Client Timestamp Forgery**: Creating an invoice with a client-supplied past `createdAt` timestamp instead of `request.time`.
