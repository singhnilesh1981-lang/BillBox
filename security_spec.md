# Security Specification — BillBox Firestore

## 1. Data Invariants
1. Every document inside `/workspaces/{workspaceId}` MUST carry `ownerUid == workspaceId` and match the authenticated `request.auth.uid` (unless bypassed by a verified `isAdmin()` override).
2. All writes MUST come from verified authenticated users (`request.auth != null && request.auth.token.email_verified == true`).
3. Document IDs (`workspaceId`, `productId`, `purchaseId`, `saleId`, `expenseId`, `customerId`, `staffId`, `configId`) MUST match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
4. `ownerUid` and `createdAt` are immutable once created.
5. `updatedAt` / `createdAt` server timestamp fields on Firestore documents MUST equal `request.time`.
6. Once a `SaleInvoice` transitions to terminal `status == 'returned'`, non-admin updates cannot revert or alter it.
7. Every string and list field is strictly size-bounded to prevent Denial-of-Wallet attacks.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/workspaces/uid1/products/p1`.
2. Verified user `uid2` reading or listing `/workspaces/uid1/sales`.
3. User `uid1` creating a product with `ownerUid: "uid2"` (identity spoofing).
4. User `uid1` creating a product with an extra ghost field `{ isAdmin: true }`.
5. User `uid1` updating a product to change `ownerUid` to `"uid2"`.
6. User `uid1` injecting a 200-char invalid document ID with `/` or spaces.
7. User `uid1` creating a `SaleInvoice` with `status: "hacked"` instead of `"completed"`.
8. User `uid1` reverting a `returned` invoice back to `"completed"`.
9. User `uid1` creating an `Expense` with negative `amount: -500`.
10. User `uid1` creating a `Product` with `createdAt` / `updatedAt` forged in the past instead of `request.time`.
11. Unverified email user (`email_verified: false`) attempting to write a workspace document even if email matches admin.
12. User `uid1` attempting to write to `/admins/{uid1}` to self-escalate privileges.
