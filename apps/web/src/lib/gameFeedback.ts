export type GameNoticeTone = "success" | "error" | "info";

export function notifyGame(message: string, tone: GameNoticeTone = "info") {
  window.dispatchEvent(new CustomEvent("game:notice", { detail: { message, tone } }));
}
