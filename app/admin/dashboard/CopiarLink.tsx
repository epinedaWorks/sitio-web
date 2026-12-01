"use client";

import { useState } from "react";

// El método clásico (seleccionar un <textarea> oculto + execCommand) hay que
// llamarlo de forma SÍNCRONA, en el mismo clic — en cuanto se hace un
// `await` antes (como al probar primero la API moderna del portapapeles),
// el navegador deja de reconocer el clic como una acción directa de la
// persona y este respaldo también falla. Por eso va primero y sin async.
function copiarConExecCommand(texto: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = texto;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export default function CopiarLink({ valor }: { valor: string }) {
  const [estado, setEstado] = useState<"idle" | "copiado" | "error">("idle");

  return (
    <button
      type="button"
      className="pg-btn pg-btn-ghost pg-btn-sm"
      onClick={() => {
        const ok = copiarConExecCommand(valor);
        setEstado(ok ? "copiado" : "error");
        setTimeout(() => setEstado("idle"), ok ? 1500 : 4000);
        // Si el método clásico falló, se intenta también la API moderna
        // (por si el navegador sí la permite) — sin bloquear el resultado
        // que ya se mostró arriba.
        if (!ok && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(valor).then(
            () => setEstado("copiado"),
            () => {}
          );
        }
      }}
      title={estado === "error" ? "No se pudo copiar automáticamente — selecciona el link y cópialo a mano" : undefined}
    >
      {estado === "copiado" ? "✓ Copiado" : estado === "error" ? "No se pudo copiar, selecciónalo" : "📋 Copiar link"}
    </button>
  );
}
