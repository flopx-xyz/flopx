# flopx (Python)

Client for the [FLOPX](https://flopx.xyz) GPU-hour price index. Standard library only, Python 3.9+. No API key needed for reads.

Until the package is on PyPI, install it from the repository:

```sh
pip install "git+https://github.com/flopx-xyz/flopx.git#subdirectory=python"
```

```python
from flopx import Flopx

flopx = Flopx()

flopx.price("H100_SXM")                 # 2.88  (USD per GPU-hour)
flopx.quote("H100_SXM", 8, 24)          # {'usd': 552.96, 'perGpuHour': 2.88, 'rentableNow': 99, ...}
flopx.fit("llama-3.1-70b", "int4")      # cheapest GPU setups for a model
flopx.baskets()                         # Compute / Datacenter / Consumer indices, base 100
flopx.history("H100_SXM", "7d")         # {'points': [[ms, usd], ...]}
flopx.settlement("H100_SXM", "2026-12-05T12:00Z", "1h")  # price at a past moment, with the on-chain proof
flopx.report()                          # last 7 days: movers, hardest to rent, every GPU
```

Into pandas:

```python
import pandas as pd
df = pd.DataFrame(flopx.history("H100_SXM", "30d")["points"], columns=["ms", "usd"])
df["at"] = pd.to_datetime(df["ms"], unit="ms", utc=True)
```

With an API key (free, sign in with a wallet at https://flopx.xyz/account):

```python
import os
flopx = Flopx(api_key=os.environ["FLOPX_KEY"])

flopx.alerts.create("H100_SXM", "https://discord.com/api/webhooks/...", below=2.5)
flopx.alerts.create("B200", "https://example.com/hook", available_above=8)
flopx.ask("Cheapest way to run Llama 70B right now?")
```

Errors are `FlopxError` with `status` and the API's `body`. Responses are plain dicts, exactly what the API returns.
Full API: https://flopx.xyz/docs · OpenAPI: https://flopx.xyz/openapi.json · MIT.

Tests: `python -m unittest discover -s tests` from this folder.
