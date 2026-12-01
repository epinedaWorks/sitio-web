import { requireAdminSession } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { crearAlbum, agregarFoto, eliminarFoto, moverFoto } from "../actions";
import SubirFotos from "../SubirFotos";
import SelectorEvento from "../SelectorEvento";
import { getEventoActivoSlug } from "@/lib/settings";
import { resolverEventoSeleccionado } from "@/lib/eventos-visibles";

export default async function GaleriaAdminPage({
  searchParams,
}: {
  searchParams?: { evento?: string };
}) {
  const session = await requireAdminSession();
  const soloLectura = (session.user as { role?: string } | undefined)?.role === "VIEWER";

  const eventoActivoSlug = await getEventoActivoSlug();
  const todosLosEventos = await prisma.event.findMany({ select: { id: true, slug: true } });
  const eventoActivoId = todosLosEventos.find((e) => e.slug === eventoActivoSlug)?.id;
  const { eventos, eventoSel, sinAcceso } = await resolverEventoSeleccionado({
    session,
    eventoSolicitado: searchParams?.evento,
    eventoActivoId,
  });

  const albumes = sinAcceso
    ? []
    : await prisma.album.findMany({
        where: eventoSel !== "todos" ? { eventId: eventoSel } : undefined,
        include: { images: { orderBy: { order: "asc" } }, event: true },
        orderBy: { createdAt: "desc" },
      });

  if (sinAcceso) {
    return (
      <main className="pg-content-narrow">
        <div className="pg-head">
          <h1>Galería</h1>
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
        <h1>Galería</h1>
        <p>Cada evento puede tener varios álbumes (uno por actividad: charlas, talleres, networking, etc.)</p>
      </div>

      <p style={{ margin: "0 0 18px" }}>
        <SelectorEvento eventos={eventos} valor={eventoSel} />
      </p>

      {soloLectura && (
        <p className="pg-notice pg-notice-info">
          Estás en modo solo lectura: puedes ver todo, pero no crear, subir ni cambiar nada aquí.
        </p>
      )}

      <h3 style={{ fontSize: 16 }}>Crear álbum</h3>
      <form action={crearAlbum} className="pg-card" style={{ display: "grid", gap: 10, maxWidth: 480, marginBottom: 32 }}>
        <select name="eventId" required>
          <option value="" disabled selected>
            Selecciona un evento
          </option>
          {eventos.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
        <input name="title" placeholder="Nombre del álbum (ej. Talleres)" required />
        <textarea name="description" placeholder="Descripción (opcional)" rows={2} />
        <button type="submit" className="pg-btn pg-btn-primary" style={{ justifySelf: "start" }}>
          Crear álbum
        </button>
      </form>

      {albumes.length === 0 && (
        <p className="pg-card" style={{ opacity: 0.7 }}>
          Este evento todavía no tiene álbumes.
        </p>
      )}

      {albumes.map((album) => (
        <section key={album.id} className="pg-card" style={{ marginBottom: 16 }}>
          <h4>
            {album.title} <span style={{ opacity: 0.6, fontWeight: 400 }}>· {album.event.title}</span>
          </h4>

          {album.images.length > 0 && (
            <p style={{ fontSize: 12, opacity: 0.65, margin: "10px 0 4px" }}>
              Usa ◀ ▶ para cambiar el orden en que se ven en la web.
            </p>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "8px 0" }}>
            {album.images.map((img, i) => (
              <div key={img.id} style={{ width: 120 }}>
                <img
                  src={img.url}
                  alt={img.caption || ""}
                  style={{ width: "100%", height: 90, objectFit: "cover", borderRadius: 6, background: "#eee" }}
                />
                <div style={{ display: "flex", gap: 4, marginTop: 3 }}>
                  <form
                    action={async () => {
                      "use server";
                      await moverFoto(img.id, "arriba");
                    }}
                  >
                    <button type="submit" style={{ fontSize: 12, padding: "2px 7px" }} disabled={i === 0} title="Mover antes">
                      ◀
                    </button>
                  </form>
                  <form
                    action={async () => {
                      "use server";
                      await moverFoto(img.id, "abajo");
                    }}
                  >
                    <button
                      type="submit"
                      style={{ fontSize: 12, padding: "2px 7px" }}
                      disabled={i === album.images.length - 1}
                      title="Mover después"
                    >
                      ▶
                    </button>
                  </form>
                  <form
                    action={async () => {
                      "use server";
                      await eliminarFoto(img.id);
                    }}
                    style={{ marginLeft: "auto" }}
                  >
                    <button type="submit" style={{ fontSize: 12, padding: "2px 7px", color: "#c0392b" }} title="Eliminar">
                      ✕
                    </button>
                  </form>
                </div>
              </div>
            ))}
            {album.images.length === 0 && <p style={{ opacity: 0.6, fontSize: 14 }}>Aún no hay fotos.</p>}
          </div>

          <SubirFotos albumId={album.id} />

          <form action={agregarFoto} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input type="hidden" name="albumId" value={album.id} />
            <input name="url" placeholder="…o pega una URL de imagen" required style={{ flex: 1, minWidth: 220 }} />
            <input name="caption" placeholder="Descripción (opcional)" />
            <button type="submit">Agregar por URL</button>
          </form>
        </section>
      ))}
    </main>
  );
}
