import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import Albumes, { type Album } from "@/app/components/Albumes";
import { getEventoActivoSlug } from "@/lib/settings";
import { soloFecha } from "@/lib/fecha";

export const revalidate = 3600;

async function getEvento(slug: string) {
  return prisma.event.findUnique({
    where: { slug },
    include: {
      albums: {
        include: {
          images: { orderBy: { order: "asc" }, select: { url: true, caption: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const e = await getEvento(params.slug);
  if (!e || !e.published) return { title: "Evento no encontrado" };
  const foto = e.albums.flatMap((a) => a.images)[0]?.url;
  const fecha = soloFecha(e.date);
  return {
    title: e.title,
    description: `${e.title} · ${fecha} · ${e.location}. ${e.description}`.slice(0, 300),
    openGraph: {
      title: e.title,
      description: e.description.slice(0, 200),
      images: foto ? [foto] : undefined,
    },
  };
}

export default async function EventoDetallePage({
  params,
}: {
  params: { slug: string };
}) {
  const e = await getEvento(params.slug);
  if (!e || !e.published) return notFound();

  const eventoActivoSlug = await getEventoActivoSlug();
  const esProximo = e.date.getTime() >= Date.now();
  const albums: Album[] = e.albums
    .map((a) => ({ id: a.id, title: a.title, description: a.description, images: a.images }))
    .filter((a) => a.images.length > 0);

  return (
    <main>
      <section className="section-pad" style={{ paddingTop: 140 }}>
        <div className="container">
          <div className="section-head reveal" style={{ maxWidth: 820 }}>
            <span className="eyebrow">{esProximo ? "Próximo evento" : "Edición pasada"}</span>
            <h1 style={{ fontSize: "clamp(2rem, 4.6vw, 3.4rem)", margin: "18px 0 14px", lineHeight: 1.02 }}>
              {e.title}
            </h1>
            <p style={{ color: "var(--gold)", fontFamily: "var(--font-head)", fontWeight: 700, marginBottom: 14 }}>
              {soloFecha(e.date, "full")} · {e.location}
            </p>
            <p style={{ color: "var(--soft)", fontSize: "1.08rem" }}>{e.description}</p>

            {esProximo && e.slug === eventoActivoSlug && (
              <div className="hero-cta" style={{ marginTop: 24 }}>
                <a className="btn btn-yellow js-inscribir" href="/inscripcion">
                  Inscríbete como asistente →
                </a>
                <a className="btn btn-primary js-ponente" href="/conferencistas">
                  Ser conferencista, tallerista o expositor
                </a>
                <a className="btn btn-primary js-voluntario" href="/voluntarios">
                  Ser voluntario(a)
                </a>
              </div>
            )}

            {/* Un evento con costo (ej. Pyvivio) corre en paralelo al activo —
                no pasa por el bloque de arriba, así que tiene su propio botón
                a su link de inscripción fijo (/inscripcion/<slug>). */}
            {esProximo && e.slug !== eventoActivoSlug && e.requierePago && (
              <div className="hero-cta" style={{ marginTop: 24 }}>
                <a className="btn btn-yellow js-inscribir" href={`/inscripcion/${e.slug}`}>
                  Inscríbete →
                </a>
              </div>
            )}
          </div>

          {albums.length > 0 ? (
            <Albumes
              albums={albums}
              heading={`Galería · ${e.title}`}
              sub="Momentos capturados por la comunidad · haz clic para ampliar"
            />
          ) : (
            <p style={{ color: "var(--dim)", marginTop: 20 }}>
              {esProximo
                ? "Las fotos se publicarán después del evento."
                : "Aún no hay fotos de este evento."}
            </p>
          )}

          <p style={{ marginTop: 40 }}>
            <a className="eu-link" href="/eventos">
              ← Ver todos los eventos
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
