import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function PwaStatus() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onUpdate = () => setUpdateAvailable(true);
    window.addEventListener("beforeinstallprompt", onInstall);
    window.addEventListener("pwa:update-available", onUpdate);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstall);
      window.removeEventListener("pwa:update-available", onUpdate);
    };
  }, []);

  if (!installPrompt && !updateAvailable) return null;

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  return (
    <aside className="pwa-toast" role="status">
      <span>{updateAvailable ? "A new command build is ready." : "Install Hexagon War for faster access."}</span>
      {updateAvailable ? <button onClick={() => window.location.reload()}>Update</button> : <button onClick={install}>Install</button>}
      <button className="secondary" aria-label="Dismiss PWA notice" onClick={() => { setInstallPrompt(null); setUpdateAvailable(false); }}>×</button>
    </aside>
  );
}
