import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getEventoActivoSlug } from "@/lib/settings";
import { soloFecha, soloHora } from "@/lib/fecha";
import FormularioPago from "./FormularioPago";

// Fotos de la edición anterior para ambientar la página de un evento con
// costo (ver más abajo) — por slug, porque son recuerdos de ESE evento
// puntual, no algo que tenga sentido editar como texto desde el admin.
const FOTOS_RECUERDO: Record<string, string[]> = {
  "pyvivio-2026": [
    "/assets/img/eventos/pyvivio-2026/terraza.webp",
    "/assets/img/eventos/pyvivio-2026/loteria.webp",
    "/assets/img/eventos/pyvivio-2026/jenga.png",
    "/assets/img/eventos/pyvivio-2026/tamales.webp",
    "/assets/img/eventos/pyvivio-2026/risas.webp",
    "/assets/img/eventos/pyvivio-2026/dados.png",
  ],
};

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

    // Para que la página cuente de qué se trata sin texto fijo en el código,
    // la "bajada" se arma con los campos propios del evento (todos editables
    // desde /admin/dashboard/eventos): la descripción general, y si aplica,
    // de qué trata el costo.
    const fotosRecuerdo = FOTOS_RECUERDO[evento.slug];

    return (
      <main>
        <section className="section-pad pago-festivo" style={{ paddingTop: 140 }}>
          <div className="container" style={{ maxWidth: 620, marginInline: "auto" }}>
            <div style={{ textAlign: "center", marginBottom: 30 }}>
              <span className="pago-badge">🎄 Edición de fin de año</span>
              <span className="eyebrow" style={{ display: "block" }}>{evento.title}</span>
              <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: "16px 0 14px" }}>Inscríbete</h1>
              <p style={{ color: "var(--gold)", fontFamily: "var(--font-head)", fontWeight: 700, marginBottom: 14 }}>
                {soloFecha(evento.date, "full")} · {soloHora(evento.date)} · {evento.location}
              </p>
              {evento.description && (
                <p style={{ color: "var(--soft)", fontSize: "1.05rem" }}>{evento.description}</p>
              )}
            </div>

            {fotosRecuerdo && (
              <div className="pago-recuerdos">
                <p className="cap">Así se vivió nuestra última edición 📸</p>
                <div className="pago-tira">
                  {fotosRecuerdo.map((src) => (
                    <img key={src} src={src} alt={`Recuerdo de ${evento.title}`} loading="lazy" />
                  ))}
                </div>
              </div>
            )}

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
