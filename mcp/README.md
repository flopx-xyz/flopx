# flopx-mcp

MCP server for [FLOPX](https://flopx.xyz), the open GPU-hour price index. Gives any MCP client (Claude, Cursor, agents) live GPU rental prices, availability and model-to-GPU sizing. No API key, no dependencies.

## Tools

| Tool | What it returns |
|---|---|
| `gpu_prices` | Fair $/GPU-hour for every tracked GPU, range, 24h change, rentable now |
| `gpu_price` | One GPU: index, range, per-provider prices, availability |
| `price_history` | Index history for one GPU (24h, 7d, 30d, 90d) |
| `fit_model` | Cheapest 1/2/4/8-GPU setups that can serve a model, at live prices |
| `list_models` | Model ids `fit_model` knows |

## Install

Needs Node 18+. Clone the repo, then add the server to Claude Code:

```
git clone https://github.com/flopx-xyz/flopx
claude mcp add flopx -- node ./flopx/mcp/index.js
```

Any client with a JSON config (Claude Desktop, Cursor, ...):

```json
{
  "mcpServers": {
    "flopx": { "command": "node", "args": ["/path/to/flopx/mcp/index.js"] }
  }
}
```

No key needed. With an API key from [flopx.xyz/account](https://flopx.xyz/account) the rate limit goes from 60 to 120 requests a minute, or 600 for $XFLOP holders: add `"env": { "FLOPX_API_KEY": "fx_..." }` to the config.

## Example

> How much to serve Llama 3.1 70B in int4 right now?

```
llama-3.1-70b int4, ctx 8192, batch 1: needs ~41.8 GB (weights 35.3 + KV cache 2.7 + 10% overhead)
1x L40 (48 GB)  $0.33/h  ~$241/mo  rentable now
2x RTX 3090 (48 GB)  $0.34/h  ~$248/mo  rentable now
...
```

Sizing is an estimate (weights + fp16 KV cache + 10% overhead, 92% of VRAM usable). Prices are the FLOPX index, the median of provider medians, refreshed every 5 minutes. Method: https://flopx.xyz/docs

`FLOPX_API` overrides the API base URL. MIT.
