# Disabled adapters

These adapters work, but they are **not** in `ADAPTERS` (src/collect.js) and must not be enabled without written permission from the provider:

- `vast.js`: Vast.ai Terms of Use (version 2026-09-01) prohibit automated retrieval and using their pricing data to build an index, benchmark or pricing-comparison service, unless there is a separate written agreement.
- `runpod.js`: RunPod Terms of Service (2026-03-24) prohibit accessing the service "through automated or non-human means".

Permission requests: see `docs/outreach/`. Once a provider agrees in writing, keep a copy of that agreement, then add the adapter to `ADAPTERS`.
