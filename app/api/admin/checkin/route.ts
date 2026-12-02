import { requireScanSession, puedeVerEvento } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { tokenDeQR } from "@/lib/urls";
import { TIPOS_ESCANEO, CAMPOS_ESCANEO, tiposPermitidos, puestosDelEvento, type TipoEscaneo } from "@/lib/scan";
import { getEventoActivoSlug } from "@/lib/settings";

// Registra la asistencia de una persona a partir del QR (o de un correo), en
// uno de los puestos del día del evento al que corresponde (no todos los
// eventos tienen los mismos, ver puestosHabilitados en Event / lib/scan.ts)
// — todos con el mismo QR de la persona.
// Respuestas: { status: "ok" | "repetido" | "noexiste" | "sin_permiso" | "sin_permiso_evento" | "puesto_no_disponible" | "falta_requisito", ... }
export async function POST(req: Request) {
  const session = await requireScanSession(); // marcar asistencia es escribir datos: solo ADMIN, EDITOR y ESCANEO
  const quien = (session.user as { email?: string } | undefined)?.email ?? null;

  const body = await req.json().catch(() => ({}));
  const tipoRaw = String(body.tipo || "entrada");
  const tipo: TipoEscaneo = (TIPOS_ESCANEO as readonly string[]).includes(tipoRaw)
    ? (tipoRaw as TipoEscaneo)
    : "entrada";

  if (!tiposPermitidos(session).includes(tipo)) {
    return Response.json({ status: "sin_permiso", tipo });
  }

  const codigo = tokenDeQR(String(body.codigo || body.token || ""));
  const correo = String(body.correo || "").trim().toLowerCase();
  // Evento elegido en la página de check-in (ver app/admin/dashboard/checkin).
  // Si no llega ninguno (llamada vieja o sin elegir), cae al evento activo.
  let eventoId = String(body.eventoId || "").trim() || null;
  let eventoElegido: { id: string; puestosHabilitados: string[] } | null = null;
  if (eventoId) {
    eventoElegido = await prisma.event.findUnique({ where: { id: eventoId }, select: { id: true, puestosHabilitados: true } });
    eventoId = eventoElegido?.id ?? null;
  } else {
    const eventoActivoSlug = await getEventoActivoSlug();
    eventoElegido = eventoActivoSlug
      ? await prisma.event.findUnique({ where: { slug: eventoActivoSlug }, select: { id: true, puestosHabilitados: true } })
      : null;
    eventoId = eventoElegido?.id ?? null;
  }

  // Si esta cuenta está limitada a ciertos eventos (ver eventosPermitidos en
  // lib/require-admin.ts) y el evento elegido no es uno de los suyos, no se
  // busca nada — ni siquiera por correo, para no filtrar datos de un evento
  // que no le corresponde.
  if (eventoId && !puedeVerEvento(session, eventoId)) {
    return Response.json({ status: "sin_permiso_evento", tipo });
  }

  // No todos los eventos tienen los mismos puestos (ver puestosHabilitados
  // en Event / lib/scan.ts) — si el elegido no tiene este puesto, no se
  // busca ni se registra nada.
  if (eventoElegido && !puestosDelEvento(eventoElegido).includes(tipo)) {
    return Response.json({ status: "puesto_no_disponible", tipo });
  }

  // La búsqueda por QR (checkinToken) es inequívoca: el token es único por
  // persona sin importar el evento, así que no se filtra por evento — si la
  // persona resulta ser de otro evento, se avisa (ver "otroEvento" abajo) en
  // vez de decir "no existe". La búsqueda por correo sí puede ser ambigua si
  // alguien se inscribió a más de un evento, así que esa sí se limita al
  // evento elegido.
  const reg = codigo
    ? await prisma.attendeeRegistration.findUnique({
        where: { checkinToken: codigo },
        include: { event: true },
      })
    : correo
      ? await prisma.attendeeRegistration.findFirst({
          where: {
            correo: { equals: correo, mode: "insensitive" },
            ...(eventoId ? { eventId: eventoId } : {}),
          },
          include: { event: true },
          orderBy: { createdAt: "desc" },
        })
      : null;

  if (!reg) return Response.json({ status: "noexiste", tipo });

  // El QR no se filtra por evento (ver comentario arriba), así que puede
  // traer a alguien de un evento fuera de lo que esta cuenta tiene permitido
  // — en ese caso no se registra nada ni se muestran sus datos.
  if (!puedeVerEvento(session, reg.eventId)) {
    return Response.json({ status: "sin_permiso_evento", tipo });
  }

  // Por la misma razón (el QR trajo a alguien de otro evento), ese evento
  // puede no tener este puesto aunque el elegido en pantalla sí lo tenga.
  if (!puestosDelEvento(reg.event).includes(tipo)) {
    return Response.json({ status: "puesto_no_disponible", tipo });
  }

  const base = {
    id: reg.id,
    nombre: reg.nombre,
    correo: reg.correo,
    rol: reg.rol,
    asistira: reg.asistira,
    evento: reg.event.title,
    otroEvento: eventoId ? reg.eventId !== eventoId : false,
    tipo,
  };

  // Cada puesto lleva su propia marca de tiempo y quién la registró.
  const campo = CAMPOS_ESCANEO[tipo];
  const regAny = reg as unknown as Record<string, Date | string | null>;
  const yaTenia = regAny[campo.at] as Date | null;
  const porQuien = regAny[campo.by] as string | null;

  if (yaTenia) {
    return Response.json({
      ...base,
      status: "repetido",
      checkedInAt: yaTenia.toISOString(),
      checkedInBy: porQuien,
    });
  }

  // Para dar almuerzo, ya debe tener registrada la entrada y, si este evento
  // tiene exposición de proyectos, haber pasado por ahí también.
  if (tipo === "almuerzo") {
    const puestosEvento = puestosDelEvento(reg.event);
    const falta: string[] = [];
    if (!reg.checkedInAt) falta.push("no ha registrado su entrada");
    if (puestosEvento.includes("proyectos") && !reg.proyectosAt) {
      falta.push("no ha pasado a ver la exposición de proyectos");
    }
    if (falta.length) {
      return Response.json({ ...base, status: "falta_requisito", motivo: falta.join(" y ") });
    }
  }

  const data = { [campo.at]: new Date(), [campo.by]: quien } as Record<string, unknown>;
  const actualizado = await prisma.attendeeRegistration.update({
    where: { id: reg.id },
    data,
  });

  const nuevaMarca = (actualizado as unknown as Record<string, Date | null>)[campo.at];

  return Response.json({
    ...base,
    status: "ok",
    checkedInAt: nuevaMarca?.toISOString() ?? null,
  });
}
