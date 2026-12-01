"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

// A qué eventos tiene acceso este usuario (Inscritos, Ponentes, Voluntarios,
// Galería, check-in, editar/publicar). Ninguna casilla marcada = sin
// restricción (ve y trabaja todos los eventos); marcar uno o más lo limita
// a esos — mismo criterio que ScanTiposSelector, para los puestos de escaneo.
export default function EventosPermitidosSelector({
  id,
  eventos,
  permitidos,
  actualizar,
}: {
  id: string;
  eventos: { id: string; title: string }[];
  permitidos: string[];
  actualizar: (id: string, eventos: string[]) => Promise<void>;
}) {
  const router = useRouter();
  const [actual, setActual] = useState<string[]>(permitidos);
  const [guardando, startTransition] = useTransition();
  const [error, setError] = useState("");

  useEffect(() => setActual(permitidos), [permitidos]);

  function toggle(eventId: string) {
    if (guardando) return;
    const previo = actual;
    const nuevo = actual.includes(eventId) ? actual.filter((x) => x !== eventId) : [...actual, eventId];
    setActual(nuevo);
    setError("");
    startTransition(async () => {
      try {
        await actualizar(id, nuevo);
        router.refresh();
      } catch {
        setActual(previo);
        setError("No se pudo cambiar.");
      }
    });
  }

  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
      {eventos.map((e) => (
        <label key={e.id} style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4, opacity: guardando ? 0.6 : 1 }}>
          <input type="checkbox" checked={actual.includes(e.id)} disabled={guardando} onChange={() => toggle(e.id)} />
          {e.title}
        </label>
      ))}
      {actual.length === 0 && <span style={{ fontSize: 11, opacity: 0.6 }}>(sin marcar = puede ver y trabajar todos los eventos)</span>}
      {guardando && <span style={{ fontSize: 12, opacity: 0.7 }}>Guardando…</span>}
      {error && <span style={{ fontSize: 12, color: "#c0392b" }}>{error}</span>}
    </span>
  );
}
