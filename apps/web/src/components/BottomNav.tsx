export type ViewKey = "mine" | "world" | "economy" | "buildings" | "research" | "market" | "commands" | "reports";

const items: { key: ViewKey; label: string; symbol: string }[] = [
  { key: "mine", label: "Mine", symbol: "◆" },
  { key: "world", label: "World", symbol: "⬡" },
  { key: "economy", label: "Economy", symbol: "◫" },
  { key: "buildings", label: "Buildings", symbol: "▰" },
  { key: "research", label: "Research", symbol: "✦" },
  { key: "market", label: "Market", symbol: "◈" },
  { key: "commands", label: "Commands", symbol: "⚔" },
  { key: "reports", label: "Reports", symbol: "▣" },
];

export function BottomNav({ active, onChange }: { active: ViewKey; onChange: (view: ViewKey) => void }) {
  return (
    <nav className="bottom-nav">
      {items.map((item) => (
        <button className={active === item.key ? "active" : ""} key={item.key} onClick={() => onChange(item.key)}>
          <span>{item.symbol}</span>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
