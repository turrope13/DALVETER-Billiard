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
