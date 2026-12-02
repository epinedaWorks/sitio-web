import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendPagoRecibidoEmail } from "@/lib/email";
import { soloFecha } from "@/lib/fecha";

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

const ES_CORREO = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;

// Inscripción pública a un evento CON COSTO (ver Event.requierePago) — o
// sube su comprobante de transferencia (ya subido antes vía
// /api/upload-comprobante, que devuelve una clave), o aplica a una beca
// contando por qué. A diferencia de /api/register (gratuito, siempre al
// evento activo), este SIEMPRE necesita un eventSlug explícito, y el evento
// no tiene que ser el activo.
export async function POST(req: Request) {
  try {
    const body = await req.json();

    if (str(body.campo_control)) return NextResponse.json({ ok: true }); // honeypot

    const nombre = str(body.nombre);
    const correo = str(body.correo);
    const eventSlug = str(body.eventSlug);
    const quiereBeca = body.quiereBeca === true;
    const motivoBeca = str(body.motivoBeca);
    const comprobanteKey = str(body.comprobanteKey);

    if (!nombre || !correo || !eventSlug) {
      return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
    }
    if (!ES_CORREO(correo)) {
      return NextResponse.json({ error: "El correo no es válido" }, { status: 400 });
    }
    if (nombre.length > 200) {
      return NextResponse.json({ error: "Nombre demasiado largo" }, { status: 400 });
    }
    if (quiereBeca ? !motivoBeca : !comprobanteKey) {
      return NextResponse.json(
        { error: quiereBeca ? "Cuéntanos por qué te gustaría recibir la beca" : "Falta tu comprobante de pago" },
        { status: 400 }
      );
    }

    const event = await prisma.event.findUnique({ where: { slug: eventSlug } });
    if (!event) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    if (!event.requierePago) {
      return NextResponse.json({ error: "Este evento no requiere pago" }, { status: 400 });
    }
    if (!event.inscripcionAbierta) {
      return NextResponse.json({ error: event.inscripcionMensaje }, { status: 403 });
    }

    const universidad = str(body.universidad) || "No aplica";

    const registration = await prisma.attendeeRegistration.create({
      data: {
        nombre,
        correo,
        telefono: str(body.telefono) || null,
        rol: str(body.rol) || null,
        edad: str(body.edad) || null,
        universidad,
        semestre: str(body.semestre) || null,
        experiencia: str(body.experiencia) || null,
        aniosExperiencia: str(body.aniosExperiencia) || null,
        comoSeEntero: str(body.comoSeEntero) || null,
        comentarios: str(body.comentarios) || null,
        compartirDatos: body.compartirDatos === true,
        llevaVehiculo: body.llevaVehiculo === true,
        quiereBeca,
        motivoBeca: quiereBeca ? motivoBeca : null,
        comprobanteKey: quiereBeca ? null : comprobanteKey,
        estadoPago: "pendiente",
        checkinToken: randomBytes(9).toString("base64url"),
        eventId: event.id,
      },
    });

    await sendPagoRecibidoEmail({
      nombre: registration.nombre,
      correo: registration.correo,
      eventoTitulo: event.title,
      fechaLugar: `${soloFecha(event.date, "full")} · ${event.location}`,
      quiereBeca,
      llevaVehiculo: registration.llevaVehiculo,
      precioQ: event.precioQ,
      precioParqueoQ: event.precioParqueoQ,
      fechaLimitePago: event.fechaLimitePago,
      notasAdicionales: event.notasAdicionales,
    });

    return NextResponse.json({ ok: true, id: registration.id });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "Este correo ya está inscrito a este evento" }, { status: 409 });
    }
    console.error(err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
