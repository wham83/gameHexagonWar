export function formatNumber(value: number) {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(value);
}

export function formatCountdown(target: string) {
  const diff = Math.max(0, new Date(target).getTime() - Date.now());
  const seconds = Math.ceil(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const remain = seconds % 60;
  return `${minutes}:${remain.toString().padStart(2, "0")}`;
}
