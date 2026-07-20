import { useEffect, useRef, useState } from "react";
import type { GameNoticeTone } from "../lib/gameFeedback";

type Notice = { id: number; message: string; tone: GameNoticeTone };

function playTone(tone: GameNoticeTone) {
  const AudioContext = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof window.AudioContext }).webkitAudioContext;
  if (!AudioContext) return;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = tone === "error" ? 180 : tone === "success" ? 620 : 420;
  gain.gain.setValueAtTime(0.045, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.13);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.14);
}

export function GameNotifications() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [soundOn, setSoundOn] = useState(false);
  const nextId = useRef(0);

  useEffect(() => {
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string; tone: GameNoticeTone }>).detail;
      const notice = { id: nextId.current += 1, message: detail.message, tone: detail.tone };
      setNotices((current) => [...current.slice(-2), notice]);
      if (soundOn) playTone(detail.tone);
      window.setTimeout(() => setNotices((current) => current.filter((item) => item.id !== notice.id)), 4_000);
    };
    window.addEventListener("game:notice", onNotice);
    return () => window.removeEventListener("game:notice", onNotice);
  }, [soundOn]);

  return <aside className="game-notifications" aria-live="polite">
    <button className="sound-toggle" aria-label={soundOn ? "Disable game sounds" : "Enable game sounds"} onClick={() => setSoundOn((current) => !current)}>{soundOn ? "🔊" : "🔈"}</button>
    {notices.map((notice) => <p key={notice.id} className={notice.tone}>{notice.message}</p>)}
  </aside>;
}
