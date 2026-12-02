import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getEventoActivoSlug } from "@/lib/settings";
import { soloFecha, soloHora } from "@/lib/fecha";
import FormularioPago from "./FormularioPago";

// Link de inscripción fijo por evento (/inscripcion/<slug>), pensado para
// compartir en redes o afiches: a diferencia de /inscripcion (que siempre
// es "el evento activo, sea cual sea"), este queda apuntando SIEMPRE al
// mismo evento. Mientras ese evento siga siendo el activo, manda derecho al
// formulario real (/inscripcion); si ya se cambió el evento activo, avisa
// en vez de inscribir a la persona al evento equivocado en silencio.
//
// Si el evento tiene costo (ej. Pyvivio, ver Event.requierePago), corre en
// paralelo al evento activo: nunca redirige a /inscripcion y muestra el
// formulario de pago/beca en vez del de siempre.
export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const evento = await prisma.event.findUnique({ where: { slug: params.slug } });
  if (!evento) return { title: "Evento no encontrado" };
  return { title: `Inscríbete a ${evento.title}` };
}

export default async function InscripcionEventoPage({ params }: { params: { slug: string } }) {
  const evento = await prisma.event.findUnique({ where: { slug: params.slug } });
  if (!evento || !evento.published) return notFound();

  const yaPaso = evento.date.getTime() < Date.now();

  if (evento.requierePago) {
    if (yaPaso) {
      return (
        <main>
          <section className="section-pad" style={{ paddingTop: 140 }}>
            <div className="container" style={{ maxWidth: 560, marginInline: "auto", textAlign: "center" }}>
              <span className="eyebrow">{evento.title}</span>
              <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: "16px 0 14px" }}>Este evento ya pasó</h1>
              <p style={{ color: "var(--soft)", fontSize: "1.05rem" }}>¡Gracias a quienes nos acompañaron!</p>
            </div>
          </section>
        </main>
      );
    }

    return (
      <main>
        <section className="section-pad" style={{ paddingTop: 140 }}>
          <div className="container" style={{ maxWidth: 560, marginInline: "auto" }}>
            <div style={{ textAlign: "center", marginBottom: 36 }}>
              <span className="eyebrow">{evento.title}</span>
              <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: "16px 0 14px" }}>Inscríbete</h1>
              <p style={{ color: "var(--soft)", fontSize: "1.05rem" }}>
                {soloFecha(evento.date, "full")} · {soloHora(evento.date)} · {evento.location}
              </p>
            </div>
            <FormularioPago
              evento={{
                id: evento.id,
                slug: evento.slug,
                title: evento.title,
                inscripcionAbierta: evento.inscripcionAbierta,
                inscripcionMensaje: evento.inscripcionMensaje,
                precioQ: evento.precioQ,
                precioParqueoQ: evento.precioParqueoQ,
                precioDescripcion: evento.precioDescripcion,
                datosPago: evento.datosPago,
                fechaLimitePagoTexto: evento.fechaLimitePago ? soloFecha(evento.fechaLimitePago, "full") : null,
                notasAdicionales: evento.notasAdicionales,
              }}
            />
          </div>
        </section>
      </main>
    );
  }

  const activoSlug = await getEventoActivoSlug();
  if (evento.slug === activoSlug) {
    redirect("/inscripcion");
  }

  return (
    <main>
      <section className="section-pad" style={{ paddingTop: 140 }}>
        <div className="container" style={{ maxWidth: 560, marginInline: "auto", textAlign: "center" }}>
          <span className="eyebrow">{evento.title}</span>
          <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: "16px 0 14px" }}>
            {yaPaso ? "Este evento ya pasó" : "Este enlace de inscripción ya no está activo"}
          </h1>
          <p style={{ color: "var(--soft)", fontSize: "1.05rem" }}>
            Mira cuál es nuestro evento actual y las inscripciones abiertas ahí.
          </p>
          <p style={{ marginTop: 28, display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
            <a className="btn btn-primary" href="/inscripcion">
              Ir a inscripción actual →
            </a>
            <a className="btn btn-ghost" href={`/eventos/${evento.slug}`}>
              Ver «{evento.title}» →
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
