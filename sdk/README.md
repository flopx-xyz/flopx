# flopx

Typed client for the [FLOPX](https://flopx.xyz) GPU-hour price index. No dependencies. Works in Node 18+, browsers and Workers. No API key needed for reads.

```sh
npm install flopx
```

```ts
import { Flopx } from "flopx";

const flopx = new Flopx();

await flopx.price("H100_SXM");                 // 2.88  (USD per GPU-hour)
await flopx.quote("H100_SXM", 8, 24);          // { usd: 552.96, perGpuHour: 2.88, rentableNow: 99, ... }
await flopx.fit("llama-3.1-70b", "int4");      // cheapest GPU setups for a model
await flopx.baskets();                         // Compute / Datacenter / Consumer indices, base 100
await flopx.history("H100_SXM", "7d");         // [[ms, usd], ...]
```

With an API key (free, sign in with a wallet at https://flopx.xyz/account):

```ts
const flopx = new Flopx({ apiKey: process.env.FLOPX_KEY });

await flopx.alerts.create("H100_SXM", { below: 2.5 }, "https://discord.com/api/webhooks/...");
await flopx.alerts.create("B200", { availableAbove: 8 }, "https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>");
await flopx.alerts.create("IDX_DATACENTER", { below: 95 }, "https://example.com/hook");
await flopx.ask("Cheapest way to run Llama 70B right now?");
```

Errors are `FlopxError` with `status` and the API's `body`. Full API: https://flopx.xyz/docs · OpenAPI: https://flopx.xyz/openapi.json · MIT.
