import { createRoot } from "react-dom/client";
import { ClubChrome } from "@/components/club-ui";
import { TableCanvas } from "@/components/table-canvas";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing game root");

createRoot(root).render(
  <main className="relative h-full w-full overflow-hidden bg-ink text-ivory">
    <TableCanvas />
    <ClubChrome />
  </main>,
);


// No worker on the HMR server or insecure/native file:// origins.
// An initial controlled navigation is required before offline reload is possible.
if (import.meta.env.PROD && window.isSecureContext && "serviceWorker" in navigator) {
  const script = new URL("./sw.js", document.baseURI);
  void navigator.serviceWorker.register(script, {
    scope: new URL("./", script).href,
    updateViaCache: "none",
  }).catch(() => {
    console.warn("Не удалось подготовить автономный кэш игры.");
  });
}
