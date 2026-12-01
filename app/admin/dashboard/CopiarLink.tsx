"use client";

import { useState } from "react";

export default function CopiarLink({ valor }: { valor: string }) {
  const [copiado, setCopiado] = useState(false);

  return (
    <button
      type="button"
      className="pg-btn pg-btn-ghost pg-btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(valor);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 1500);
        } catch {
          // Si el navegador bloquea el portapapeles, el link sigue visible para copiarlo a mano.
        }
      }}
    >
      {copiado ? "✓ Copiado" : "📋 Copiar link"}
    </button>
  );
}
