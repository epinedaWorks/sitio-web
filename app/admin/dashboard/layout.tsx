import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEventoActivo } from "@/lib/settings";
import AdminShell from "./AdminShell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  const rol = (session?.user as { role?: string } | undefined)?.role;

  const eventoActivo = await getEventoActivo();
  // El badge de "pendientes" en el menú es del evento activo, para que
  // coincida con lo que se ve al entrar a Ponentes (que por defecto también
  // filtra por el evento activo) — Contacto no tiene concepto de evento.
  // El de Pagos no se filtra por evento activo (Pyvivio corre en paralelo,
  // nunca es el evento activo) — solo lo ve ADMIN, así que se calcula para
  // cualquier rol pero solo se muestra en el menú si corresponde.
  const [pendientes, sinAtender, pagosPendientes] = await Promise.all([
    prisma.speakerSubmission
      .count({ where: { status: "PENDIENTE", ...(eventoActivo ? { eventId: eventoActivo.id } : {}) } })
      .catch(() => 0),
    prisma.contactMessage.count({ where: { atendido: false } }).catch(() => 0),
    prisma.attendeeRegistration.count({ where: { estadoPago: "pendiente" } }).catch(() => 0),
  ]);

  return (
    <AdminShell
      rol={rol}
      eventoActivoTitulo={eventoActivo?.title ?? null}
      pendientes={pendientes}
      sinAtender={sinAtender}
      pagosPendientes={pagosPendientes}
    >
      {children}
    </AdminShell>
  );
}
