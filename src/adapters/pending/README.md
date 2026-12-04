# Disabled adapters

These adapters work, but they are **not** in `ADAPTERS` (src/collect.js) and must not be enabled without written permission from the provider:

- `vast.js`: Vast.ai Terms of Use (version 2026-09-01) prohibit automated retrieval and using their pricing data to build an index, benchmark or pricing-comparison service, unless there is a separate written agreement.
- `runpod.js`: RunPod Terms of Service (2026-03-24) prohibit accessing the service "through automated or non-human means".
- `verda.js`: Verda (DataCrunch) publishes GET /v1/instance-types as an open endpoint, but its Terms of Service (2026-10-30) forbid customers to distribute "Information" about the Service. We are not a customer; we still ask first because an on-chain feed cannot be taken back.

Checked on 2026-12-04 and not written as adapters yet:
- Vultr: Terms of Service (modified 2024-03-28) forbid republishing or distributing "Materials or content on the Services" without Vultr's authorization. Public endpoint: GET https://api.vultr.com/v2/plans?type=vcg.
- Scaleway: the Legal Notice forbids any reproduction of the website's contents, "including data", without authorisation. Public endpoint: GET https://api.scaleway.com/product-catalog/v2alpha1/public-catalog/products.
- Lambda: the instance-types API needs an API key (a customer account).
- CUDO Compute: its public on-demand platform closed on 2026-03-31; not a live price source.

Permission requests are sent privately (letter drafts are kept out of the repository). Once a provider agrees in writing, keep a copy of that agreement, then add the adapter to `ADAPTERS`.
