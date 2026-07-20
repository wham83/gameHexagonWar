import { useEffect, useState } from "react";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatNumber } from "../../lib/format";
import { notifyGame } from "../../lib/gameFeedback";

const resources = ["gold", "iron", "stone", "food", "crystal"] as const;
type Resource = (typeof resources)[number];

type Cargo = Record<Resource, number> & { regionId: string; regionName: string; mainResource: string; capacity: number; used: number };
type MarketOrder = {
  id: string;
  sellerId: string;
  seller: { nickname: string };
  originRegion: { name: string };
  resource: Resource;
  unitPriceGold: number;
  amountTotal: number;
  amountRemaining: number;
  status: string;
  expiresAt?: string | null;
};
type TradeHistory = { id: string; role: "PURCHASE" | "SALE"; resource: Resource; amount: number; totalGold: number; counterparty: string; deliveryRegion: string; createdAt: string };
type MarketState = { orders: MarketOrder[]; mine: MarketOrder[]; history: TradeHistory[]; brokerFeeRate: number };

export function MarketPanel() {
  const [market, setMarket] = useState<MarketState>({ orders: [], mine: [], history: [], brokerFeeRate: 0.03 });
  const [cargo, setCargo] = useState<Cargo[]>([]);
  const [offer, setOffer] = useState({ originRegionId: "", resource: "iron" as Resource, amount: 50, unitPriceGold: 2 });
  const [delivery, setDelivery] = useState<Record<string, { regionId: string; amount: number }>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"price" | "amount" | "newest">("price");

  const load = async () => {
    const [nextMarket, nextCargo] = await Promise.all([
      apiGet<MarketState>("/api/market/orders"),
      apiGet<Cargo[]>("/api/world/cargo"),
    ]);
    setMarket(nextMarket);
    setCargo(nextCargo);
    setOffer((current) => current.originRegionId || !nextCargo[0] ? current : { ...current, originRegionId: nextCargo[0].regionId });
  };

  useEffect(() => { load().catch(() => setMessage("Market network unavailable")); }, []);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      await load();
      window.dispatchEvent(new Event("game:resources-changed"));
      setMessage(success);
      notifyGame(success, "success");
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Market action failed";
      setMessage(failure);
      notifyGame(failure, "error");
    } finally {
      setBusy(false);
    }
  }

  const selectedOrigin = cargo.find((item) => item.regionId === offer.originRegionId);
  const visibleOrders = market.orders
    .filter((order) => `${order.resource} ${order.seller.nickname} ${order.originRegion.name}`.toLowerCase().includes(search.toLowerCase()))
    .sort((left, right) => sort === "price" ? left.unitPriceGold - right.unitPriceGold : sort === "amount" ? right.amountRemaining - left.amountRemaining : right.id.localeCompare(left.id));

  return (
    <section className="panel-screen market-screen">
      <div className="section-title">
        <h1>Frontier Market</h1>
        <p>Orders escrow cargo at the origin sector. Purchases deliver directly to your selected sector.</p>
      </div>

      <div className="market-layout">
        <section className="market-form">
          <h2>Create sell order</h2>
          <label>Origin sector<select value={offer.originRegionId} onChange={(event) => setOffer({ ...offer, originRegionId: event.target.value })}>{cargo.map((item) => <option key={item.regionId} value={item.regionId}>{item.regionName}</option>)}</select></label>
          <div className="trade-grid">
            <label>Resource<select value={offer.resource} onChange={(event) => setOffer({ ...offer, resource: event.target.value as Resource })}>{resources.map((resource) => <option key={resource}>{resource}</option>)}</select></label>
            <label>Quantity<input type="number" min="1" max={selectedOrigin?.[offer.resource] ?? 0} value={offer.amount} onChange={(event) => setOffer({ ...offer, amount: Math.max(1, Number(event.target.value)) })} /></label>
          </div>
          <label>Gold per unit<input type="number" min="1" value={offer.unitPriceGold} onChange={(event) => setOffer({ ...offer, unitPriceGold: Math.max(1, Number(event.target.value)) })} /></label>
          <div className="trade-quote"><span>Available in sector</span><strong>{formatNumber(selectedOrigin?.[offer.resource] ?? 0)} {offer.resource}</strong><span>Potential value</span><strong>{formatNumber(offer.amount * offer.unitPriceGold)} gold</strong></div>
          <button disabled={busy || !offer.originRegionId || offer.amount > (selectedOrigin?.[offer.resource] ?? 0)} onClick={() => run(() => apiPost("/api/market/orders", offer), "Sell order listed; cargo is now in market escrow.")}>List sell order</button>
        </section>

        <section className="market-inventory">
          <h2>Your sector cargo</h2>
          {cargo.map((item) => <article key={item.regionId} className="cargo-row"><div><strong>{item.regionName}</strong><small>{formatNumber(item.used)} / {formatNumber(item.capacity)} capacity</small></div><span>{resources.map((resource) => <i key={resource}>{resource[0].toUpperCase()} {formatNumber(item[resource])}</i>)}</span></article>)}
        </section>
      </div>

      <div className="market-toolbar"><h2 className="market-heading">Open orders</h2><input aria-label="Search market" placeholder="Search resource, seller, sector" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Sort market" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="price">Lowest price</option><option value="amount">Largest quantity</option><option value="newest">Newest</option></select></div>
      <div className="market-order-list">
        {visibleOrders.map((order) => {
          const purchase = delivery[order.id] ?? { regionId: cargo[0]?.regionId ?? "", amount: Math.min(10, order.amountRemaining) };
          const mine = market.mine.some((item) => item.id === order.id);
          const gross = purchase.amount * order.unitPriceGold;
          const brokerFee = Math.max(1, Math.ceil(gross * market.brokerFeeRate));
          return <article className="market-order" key={order.id}>
            <div className={`resource-gem ${order.resource}`} />
            <div className="market-order-main"><strong>{formatNumber(order.amountRemaining)} {order.resource}</strong><span>{order.seller.nickname} · {order.originRegion.name}</span><small>{formatNumber(order.unitPriceGold)} gold each · {order.amountRemaining === order.amountTotal ? "new offer" : `${formatNumber(order.amountTotal - order.amountRemaining)} filled`}{order.expiresAt ? ` · expires ${new Date(order.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</small></div>
            {mine ? <button className="secondary" disabled={busy} onClick={() => run(() => apiPost(`/api/market/orders/${order.id}/cancel`), "Order cancelled; remaining cargo returned to origin storage.")}>Cancel</button> : <div className="market-buy"><select value={purchase.regionId} onChange={(event) => setDelivery({ ...delivery, [order.id]: { ...purchase, regionId: event.target.value } })}>{cargo.map((item) => <option key={item.regionId} value={item.regionId}>{item.regionName}</option>)}</select><input type="number" min="1" max={order.amountRemaining} value={purchase.amount} onChange={(event) => setDelivery({ ...delivery, [order.id]: { ...purchase, amount: Math.min(order.amountRemaining, Math.max(1, Number(event.target.value))) } })} /><button disabled={busy || !purchase.regionId} onClick={() => run(() => apiPost(`/api/market/orders/${order.id}/purchase`, { deliveryRegionId: purchase.regionId, amount: purchase.amount }), `${purchase.amount} ${order.resource} purchased · ${gross + brokerFee} gold including ${brokerFee} broker fee.`)}>Buy · {formatNumber(gross + brokerFee)} G</button></div>}
          </article>;
        })}
        {visibleOrders.length === 0 && <p className="panel-note">No orders match this search. Store cargo in a sector to list the first one.</p>}
      </div>
      <h2 className="market-heading">Trade history</h2>
      <div className="market-history">{market.history.map((trade) => <article key={trade.id} className="command-row"><div><strong>{trade.role === "PURCHASE" ? "Purchased" : "Sold"} {formatNumber(trade.amount)} {trade.resource}</strong><span>{trade.counterparty} · delivery: {trade.deliveryRegion}</span></div><em className={trade.role === "PURCHASE" ? "completed" : "running"}>{formatNumber(trade.totalGold)} GOLD</em><time>{new Date(trade.createdAt).toLocaleString()}</time></article>)}{market.history.length === 0 && <p className="panel-note">Your completed purchases and sales will appear here.</p>}</div>
      {message && <p className={message === "Market network unavailable" ? "form-error" : "panel-note"}>{message}</p>}
    </section>
  );
}
