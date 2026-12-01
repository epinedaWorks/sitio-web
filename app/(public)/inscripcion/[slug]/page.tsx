import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getEventoActivoSlug } from "@/lib/settings";

// Link de inscripción fijo por evento (/inscripcion/<slug>), pensado para
// compartir en redes o afiches: a diferencia de /inscripcion (que siempre
// es "el evento activo, sea cual sea"), este queda apuntando SIEMPRE al
// mismo evento. Mientras ese evento siga siendo el activo, manda derecho al
// formulario real (/inscripcion); si ya se cambió el evento activo, avisa
// en vez de inscribir a la persona al evento equivocado en silencio.
export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const evento = await prisma.event.findUnique({ where: { slug: params.slug } });
  if (!evento) return { title: "Evento no encontrado" };
  return { title: `Inscríbete a ${evento.title}` };
}

export default async function InscripcionEventoPage({ params }: { params: { slug: string } }) {
  const evento = await prisma.event.findUnique({ where: { slug: params.slug } });
  if (!evento || !evento.published) return notFound();

  const activoSlug = await getEventoActivoSlug();
  if (evento.slug === activoSlug) {
    redirect("/inscripcion");
  }

  const yaPaso = evento.date.getTime() < Date.now();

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
