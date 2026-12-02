import Link from "next/link";
import { requireAdminSession } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { ETIQUETA_TIPO, CAMPOS_ESCANEO, tiposPermitidos, puestosDelEvento } from "@/lib/scan";
import { getEventoActivoSlug } from "@/lib/settings";
import SelectorEvento from "../SelectorEvento";
import { resolverEventoSeleccionado } from "@/lib/eventos-visibles";
import Scanner from "./Scanner";

export const dynamic = "force-dynamic";

export default async function CheckinPage({
  searchParams,
}: {
  searchParams?: { evento?: string };
}) {
  const session = await requireAdminSession({ permiteSoloEscaneo: true });
  const rol = (session.user as { role?: string } | undefined)?.role;
  const soloLectura = rol === "VIEWER";
  const soloEscaneo = rol === "ESCANEO";
  const permitidos = tiposPermitidos(session);

  const eventoActivoSlug = await getEventoActivoSlug();
  const todosLosEventos = await prisma.event.findMany({ select: { id: true, slug: true } });
  const eventoActivoId = todosLosEventos.find((e) => e.slug === eventoActivoSlug)?.id;
  // Por defecto se toma el evento activo, pero se puede escanear para
  // cualquier otro evento (de los que esta cuenta tenga permitidos)
  // eligiéndolo aquí — útil si se hace check-in de una edición que ya no es
  // la activa, o antes de activar la siguiente.
  const { eventos, eventoSel, sinAcceso } = await resolverEventoSeleccionado({
    session,
    eventoSolicitado: searchParams?.evento,
    eventoActivoId,
  });
  const eventoElegido = eventoSel !== "todos" ? eventos.find((e) => e.id === eventoSel) : null;
  // Los contadores (y el escaneo por correo, ver /api/admin/checkin) se
  // limitan al evento elegido para no mezclar asistencia de ediciones
  // distintas.
  const whereEvento = eventoElegido ? { eventId: eventoElegido.id } : {};

  // Qué puestos tiene el evento elegido (o el activo, si no se eligió
  // ninguno) — no todos los eventos tienen los mismos (ver lib/scan.ts).
  const eventoParaPuestos = await prisma.event.findUnique({
    where: { id: eventoElegido?.id ?? eventoActivoId ?? "" },
    select: { puestosHabilitados: true },
  });
  const tiposDelEvento = puestosDelEvento(eventoParaPuestos);

  const [total, ...conteos] = await Promise.all([
    prisma.attendeeRegistration.count({ where: whereEvento }),
    ...tiposDelEvento.map((t) =>
      prisma.attendeeRegistration.count({
        where: { ...whereEvento, [CAMPOS_ESCANEO[t].at]: { not: null } } as any,
      })
    ),
  ]);
  const conteo: Record<string, number> = Object.fromEntries(tiposDelEvento.map((t, i) => [t, conteos[i]]));

  if (sinAcceso) {
    return (
      <main className="pg-content-narrow">
        <div className="pg-head">
          <h1>Tomar asistencia</h1>
        </div>
        <p className="pg-notice pg-notice-warn">
          Tu cuenta no tiene acceso a ningún evento. Pide a un Admin que te asigne uno en Usuarios.
        </p>
      </main>
    );
  }

  return (
    <main className="pg-content-narrow">
      <div className="pg-head">
        <h1>Tomar asistencia</h1>
        <p>
          Apunta la cámara al QR de la persona. También puedes buscar por correo si no lo tiene. El mismo
          QR sirve para todos los puestos de este evento (abajo se muestran solo los que tiene).
        </p>
      </div>

      <p style={{ margin: "0 0 14px" }}>
        <SelectorEvento eventos={eventos} valor={eventoSel} />
      </p>

      {eventoElegido ? (
        <p className="pg-notice pg-notice-info">
          Contando y escaneando para <strong>{eventoElegido.title}</strong>
          {eventoElegido.id === eventoActivoId ? " (el evento activo)" : ""}.
        </p>
      ) : (
        <p className="pg-notice pg-notice-warn">
          Elige un evento arriba — mientras no elijas uno, los contadores de abajo cuentan TODOS los
          eventos juntos.
        </p>
      )}

      <div className="pg-stats">
        {tiposDelEvento.map((t) => (
          <div key={t} className="pg-stat">
            <span className="n">
              {conteo[t]}
              <span style={{ fontSize: 14, opacity: 0.5, fontWeight: 600 }}> / {total}</span>
            </span>
            <span className="l">{ETIQUETA_TIPO[t]}</span>
          </div>
        ))}
      </div>
      <p style={{ marginTop: 8 }}>
        <Link href={`/admin/dashboard/checkin${eventoSel !== "todos" ? `?evento=${eventoSel}` : ""}`} style={{ fontSize: 13 }}>
          actualizar
        </Link>
      </p>

      <div style={{ marginTop: 18 }}>
        {soloLectura ? (
          <p className="pg-notice pg-notice-info">
            Estás en modo solo lectura: no puedes registrar asistencia. Pide a un Admin o Editor que
            escanee, o consulta la lista de inscritos.
          </p>
        ) : permitidos.length === 0 ? (
          <p className="pg-notice pg-notice-warn">
            Tu cuenta no tiene ningún puesto de escaneo habilitado. Pide a un Admin que te lo asigne en
            Usuarios.
          </p>
        ) : permitidos.filter((t) => tiposDelEvento.includes(t)).length === 0 ? (
          <p className="pg-notice pg-notice-warn">
            Ninguno de tus puestos de escaneo aplica a este evento.
          </p>
        ) : (
          <Scanner
            tipos={permitidos.filter((t) => tiposDelEvento.includes(t))}
            eventoId={eventoElegido?.id}
            eventoTitulo={eventoElegido?.title}
          />
        )}
      </div>

      <p style={{ marginTop: 24, fontSize: 13 }}>
        {soloEscaneo ? (
          <Link href="/admin/dashboard/cuenta">Cambiar mi contraseña →</Link>
        ) : (
          <Link href="/admin/dashboard/inscritos">Ver la lista completa de inscritos →</Link>
        )}
      </p>
    </main>
  );
}
