// Deploy FlopxOracleV2 from a browser wallet. Opens a page on this computer only (127.0.0.1); the wallet signs, so no
// private key is typed, read or stored. The contract's owner is the wallet that signs; the updater is the one v1 uses now.
// Usage: node scripts/deploy-v2-page.mjs   then open http://127.0.0.1:8799
import fs from "node:fs";
import http from "node:http";
import { encodeDeployData, encodeFunctionData, decodeFunctionResult } from "viem";
import { ORACLE_ABI } from "../src/oracle.js";

const RPC = "https://rpc.mainnet.chain.robinhood.com", V1 = "0xc2d1cacea37a0bc7f25e3396f69608f52cab50d5";
const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxOracleV2.json", import.meta.url), "utf8"));
const read = async (fn) => {
  const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: V1, data: encodeFunctionData({ abi: ORACLE_ABI, functionName: fn }) }, "latest"] }) })).json();
  return decodeFunctionResult({ abi: ORACLE_ABI, functionName: fn, data: r.result });
};
const owner = await read("owner"), updater = await read("updater");
const data = encodeDeployData({ abi, bytecode, args: [updater] });

const page = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Запуск FLOPX Oracle v2</title><style>
*{box-sizing:border-box;margin:0}body{background:#07090b;color:#f4f6f1;font:18px/1.55 system-ui,"Segoe UI",sans-serif;padding:48px 20px}
main{max-width:720px;margin:auto}h1{font-size:40px;line-height:1.1;letter-spacing:-.02em}p{color:#a7aeab;margin:14px 0}
dl{margin:26px 0;border:1px solid #2b3134;border-radius:18px;background:#12161a;padding:8px 24px}dl div{padding:14px 0;border-top:1px solid #242a2d}dl div:first-child{border:0}dt{color:#9aa19f;font-size:16px}dd{font:16px/1.5 Consolas,monospace;word-break:break-all;margin:0}
button{background:#d2f53c;color:#10130a;border:0;border-radius:14px;font:600 19px system-ui;padding:16px 28px;cursor:pointer}button:disabled{opacity:.45;cursor:default}
#log{margin-top:24px;white-space:pre-wrap;word-break:break-word}#log b{color:#d2f53c}.bad{color:#ffb3a1}</style></head><body><main>
<h1>Запуск FLOPX Oracle v2</h1>
<p>Одна транзакция в Robinhood Chain создаёт контракт. Деньги никуда не переводятся, платится только газ, около 0.00005 ETH. Отменить созданный контракт нельзя.</p>
<dl><div><dt>Владелец: подписать должен именно этот кошелёк</dt><dd>${owner}</dd></div><div><dt>Кто будет записывать цены, тот же кошелёк, что и сейчас</dt><dd>${updater}</dd></div><div><dt>Сеть</dt><dd>Robinhood Chain, 4663</dd></div></dl>
<button id="go">Подключить кошелёк</button><div id="log"></div></main><script>
const OWNER=${JSON.stringify(owner.toLowerCase())},UPDATER=${JSON.stringify(updater.toLowerCase())},DATA=${JSON.stringify(data)},CHAIN="0x1237";
const $=(i)=>document.getElementById(i),say=(t,c)=>{const d=document.createElement("div");if(c)d.className=c;d.textContent=t;$("log").append(d)};
let from=null,busy=false,fee=null;const rq=(method,params=[])=>window.ethereum.request({method,params});
async function connect(){
  if(!window.ethereum)return say("Кошелёк в этом браузере не найден. Откройте страницу в браузере, где установлен ваш кошелёк.","bad");
  from=(await rq("eth_requestAccounts"))[0].toLowerCase();
  if(from!==OWNER){say("Подключён "+from+", а нужен кошелёк владельца. Переключите его в кошельке и нажмите ещё раз.","bad");from=null;return}
  if(await rq("eth_chainId")!==CHAIN){try{await rq("wallet_switchEthereumChain",[{chainId:CHAIN}])}catch(e){if(e.code!==4902)throw e;await rq("wallet_addEthereumChain",[{chainId:CHAIN,chainName:"Robinhood Chain",nativeCurrency:{name:"Ether",symbol:"ETH",decimals:18},rpcUrls:["${RPC}"],blockExplorerUrls:["https://robinhoodchain.blockscout.com"]}])}}
  if(await rq("eth_chainId")!==CHAIN)throw new Error("сеть не переключилась");
  const gas=parseInt(await rq("eth_estimateGas",[{from,data:DATA}])),price=parseInt(await rq("eth_gasPrice")),bal=parseInt(await rq("eth_getBalance",[from,"latest"]));
  // some wallets (OKX) cannot estimate a contract creation here and lock their button: give them the limit and the price
  fee={value:"0x0",gas:"0x"+Math.ceil(gas*1.3).toString(16),gasPrice:"0x"+Math.ceil(price*2).toString(16)};
  say("Кошелёк верный. Газ около "+(gas*price/1e18).toFixed(6)+" ETH, на балансе "+(bal/1e18).toFixed(6)+" ETH.");$("go").textContent="Создать контракт";
}
async function deploy(){
  const tx=await rq("eth_sendTransaction",[{from,data:DATA,...fee}]);from=null;$("go").disabled=true;say("Отправлено: "+tx+". Ждём подтверждения.");
  let r=null;for(let i=0;i<90&&!r;i++){await new Promise(s=>setTimeout(s,2000));r=await rq("eth_getTransactionReceipt",[tx])}
  if(!r)return say("Подтверждения пока нет. Не отправляйте второй раз, проверьте транзакцию в обозревателе.","bad");
  if(r.status!=="0x1")return say("Транзакция не прошла, контракт не создан.","bad");
  const a=r.contractAddress,get=async(d)=>"0x"+(await rq("eth_call",[{to:a,data:d},"latest"])).slice(26);
  const o=await get("0x8da5cb5b"),u=await get("0xdf034cd0");
  if(o===OWNER&&u===UPDATER){say("Готово, владелец и отправитель цен верные. Адрес контракта, пришлите его Claude:");const b=document.createElement("b");b.textContent=a;$("log").append(b)}else say("Контракт создан по адресу "+a+", но владелец или отправитель цен не совпал. Пришлите это Claude.","bad");
}
$("go").onclick=async()=>{if(busy)return;busy=true;try{await(from?deploy():connect())}catch(e){say(e.code===4001?"Отменено в кошельке, ничего не отправлено.":"Ошибка: "+(e.message||e),"bad")}busy=false};
</script></body></html>`;
http.createServer((q, s) => { s.writeHead(q.url === "/" ? 200 : 404, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); s.end(q.url === "/" ? page : ""); })
  .listen(8799, "127.0.0.1", () => console.log(`owner ${owner}\nupdater ${updater}\nopen http://127.0.0.1:8799`));
