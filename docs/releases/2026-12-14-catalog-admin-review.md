# Admin review for product publication

Product content decisions now belong to verified Vapmart administrators. The default mode requires admin approval for every future publication; an optional configuration requires review only for keyword-flagged content. There is no automatic approval or publish side effect when changing the mode.

In Admin → Products → Edit, open **Pemeriksaan konten oleh admin**. Save product changes, review the product and every variant (including images), enter a reason, confirm the review, and choose **Setujui konten** or **Tolak konten**. Approval confirms the goods are not prohibited. Approval does not publish: normal publication readiness checks still apply. Rejecting hides the parent listing immediately.

Decisions store reviewer ID, time, notes and an exact content snapshot. Name, description, slug/SKU, attributes/options, primary category, brand, images, product type and parent linkage are covered. Content changes invalidate approval; price, inventory and timestamps do not. To change published content, unpublish, save, review and republish. Existing live listings are not changed by the migration. Their next publication/edit may require a review.

New API routes, under the existing verified AdminGuard:
- GET/PATCH /v1/admin/catalog/content-review-settings
- GET/POST /v1/admin/catalog/products/:id/content-review

Migration 043 replaces product keyword hard-rejections with a database-backed review gate, including enabled variants. SKU/photo/price/dimension/category/warehouse rules remain. Category/brand administration and editorial-content policies remain separate. Archive conversion still creates private drafts; CSV product text may remain in drafts awaiting review. No real products were approved or published as part of the release.

Validation: API unit suite plus an embedded PostgreSQL (PGlite) test applying all 43 migrations; false-positive wording, unreviewed publish rejection, stale versions, rejection, changed content/images/SKU, enabled children, legacy endpoint checks, zero-stock bulk publish after review, settings concurrency, and audit records. Web production build and TypeScript check. Embedded tests are isolated and do not touch the live database.
