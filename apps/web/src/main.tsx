import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");

createRoot(root).render(
  <StrictMode>
    <main className="grid min-h-screen place-items-center p-6">
      <section className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight">Alumnx AI</h1>
        <p className="mt-3 text-sm text-slate-600">
          The chat workspace is being set up.
        </p>
      </section>
    </main>
  </StrictMode>,
);
