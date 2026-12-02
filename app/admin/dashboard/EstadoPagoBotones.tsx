"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Estado = "pendiente" | "verificado" | "rechazado";

const OPCIONES: { valor: "verificado" | "rechazado"; texto: string; bg: string; fg: string }[] = [
  { valor: "verificado", texto: "Verificar", bg: "#159d68", fg: "#fff" },
  { valor: "rechazado", texto: "Rechazar", bg: "#c0392b", fg: "#fff" },
];

// Igual que EstadoPonenteBotones pero con 2 estados: verificar o rechazar un
// pago/beca. Manda el correo final al inscrito (ver actualizarEstadoPagoInscrito).
export default function EstadoPagoBotones({
  id,
  estado,
  actualizar,
}: {
  id: string;
  estado: Estado;
  actualizar: (id: string, estado: "verificado" | "rechazado") => Promise<void>;
}) {
  const router = useRouter();
  const [actual, setActual] = useState<Estado>(estado);
  const [guardando, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState(false);

  useEffect(() => setActual(estado), [estado]);

  function cambiar(nuevo: "verificado" | "rechazado") {
    if (nuevo === actual || guardando) return;
    const previo = actual;
    setActual(nuevo);
    setError("");
    setGuardado(false);
    startTransition(async () => {
      try {
        await actualizar(id, nuevo);
        setGuardado(true);
        router.refresh();
      } catch {
        setActual(previo);
        setError("No se pudo guardar. Intenta de nuevo.");
      }
    });
  }

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      {OPCIONES.map((o) => {
        const esActual = actual === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            disabled={guardando || esActual}
            onClick={() => cambiar(o.valor)}
            className="pg-btn pg-btn-sm"
            style={
              esActual
                ? { background: o.bg, color: o.fg, borderColor: o.bg, opacity: 1, cursor: "default" }
                : undefined
            }
          >
            {esActual ? `✓ ${o.valor === "verificado" ? "Verificado" : "Rechazado"}` : o.texto}
          </button>
        );
      })}
      {guardando && <span style={{ fontSize: 13, opacity: 0.7 }}>Guardando…</span>}
      {!guardando && guardado && !error && <span style={{ fontSize: 13, color: "#1b5e20" }}>✓ Guardado, correo enviado</span>}
      {error && <span style={{ fontSize: 13, color: "#c0392b" }}>{error}</span>}
    </div>
  );
}
