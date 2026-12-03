import { requireAdminSession, eventosPermitidos } from "@/lib/require-admin";
import { TIPOS_ESCANEO_OPCIONALES, ETIQUETA_TIPO } from "@/lib/scan";
import { prisma } from "@/lib/prisma";
import { crearEvento, togglePublicado, editarEvento, marcarEventoActivo, eliminarEvento } from "../actions";
import { soloFecha, paraInputDateTime, paraInputDate } from "@/lib/fecha";
import { getEventoActivoSlug } from "@/lib/settings";
import SelectorEventoActivo from "../SelectorEventoActivo";
import ConfirmDelete from "../ConfirmDelete";
import CopiarLink from "../CopiarLink";
import { SITE_URL } from "@/lib/urls";

const MENSAJE_INSCRIPCION_POR_DEFECTO =
  "Ya se llenó el cupo de inscripción para este evento. ¡Gracias por tu interés! Síguenos en redes para enterarte de la próxima edición.";
const MENSAJE_MODALIDAD_POR_DEFECTO = "Ya se llenó el cupo para esta modalidad.";

const MENSAJES: Record<string, { texto: string; ok: boolean }> = {
  creado: { texto: "Evento creado.", ok: true },
  guardado: { texto: "Cambios guardados.", ok: true },
  activo: { texto: "Listo, ese es ahora el evento activo: los formularios públicos y el check-in apuntan a él.", ok: true },
  eventoborrado: { texto: "Evento borrado.", ok: true },
  slug: { texto: "Ese slug ya lo usa otro evento. Elige uno distinto.", ok: false },
  faltan: { texto: "Faltan campos obligatorios (título, slug y fecha).", ok: false },
  noborraractivo: { texto: "No puedes borrar el evento activo. Marca otro como activo primero.", ok: false },
  noborrarcondatos: {
    texto: "Ese evento ya tiene inscritos, ponentes, voluntarios o álbumes — despublícalo en vez de borrarlo.",
    ok: false,
  },
};

export default async function EventosAdminPage({
  searchParams,
}: {
  searchParams?: { msg?: string };
}) {
  const session = await requireAdminSession();
  const rol = (session.user as { role?: string } | undefined)?.role;
  const soloLectura = rol === "VIEWER";
  const esAdmin = rol === "ADMIN";
  const permitidos = eventosPermitidos(session);
  const restringido = permitidos !== null;
  const todosLosEventos = await prisma.event.findMany({ orderBy: { date: "desc" } });
  // Una cuenta limitada a ciertos eventos solo ve (y solo puede editar) esos
  // en esta página — ni los demás eventos ni el formulario para crear uno
  // nuevo, que de todas formas bloquea crearEvento() para esas cuentas.
  const eventos = restringido ? todosLosEventos.filter((e) => permitidos!.includes(e.id)) : todosLosEventos;
  const eventoActivoSlug = await getEventoActivoSlug();
  const eventoActivoId = todosLosEventos.find((e) => e.slug === eventoActivoSlug)?.id;
  const aviso = searchParams?.msg ? MENSAJES[searchParams.msg] : null;

  return (
    <main className="pg-content-narrow">
      <div className="pg-head">
        <h1>Eventos</h1>
        <p>
          El evento marcado como <strong>activo</strong> es al que apuntan la portada, la inscripción, las
          postulaciones de ponentes/voluntarios, el check-in y las estadísticas del panel. Solo puede haber
          uno activo a la vez, y cambiarlo actualiza todo eso de inmediato.
        </p>
      </div>

      {esAdmin ? (
        <div className="pg-card" style={{ background: "#fff8e1", borderColor: "#ffe29a", marginBottom: 24 }}>
          <SelectorEventoActivo eventos={eventos} activoId={eventoActivoId} action={marcarEventoActivo} />
        </div>
      ) : (
        <p className="pg-notice pg-notice-info">Solo una cuenta ADMIN puede cambiar el evento activo.</p>
      )}

      {soloLectura && (
        <p className="pg-notice pg-notice-info">
          Estás en modo solo lectura: puedes ver todo, pero no crear ni cambiar nada aquí.
        </p>
      )}

      {aviso && <p className={`pg-notice ${aviso.ok ? "pg-notice-ok" : "pg-notice-err"}`}>{aviso.texto}</p>}

      {restringido && (
        <p className="pg-notice pg-notice-info">
          Tu cuenta solo puede ver y editar los eventos que tiene asignados — no crear eventos nuevos ni ver
          los demás.
        </p>
      )}

      {!restringido && (
        <>
      <h2 style={{ fontSize: 16, marginTop: 24 }}>Crear evento</h2>
      <form action={crearEvento} className="pg-card" style={{ display: "grid", gap: 10, maxWidth: 480, marginBottom: 36 }}>
        <input name="title" placeholder="Título (ej. Python eXposition Day 2027)" required />
        <input name="slug" placeholder="slug (ej. xpday-2027)" required />
        <input name="date" type="datetime-local" required />
        <input name="location" placeholder="Ubicación" />
        <textarea name="description" placeholder="Descripción" rows={3} />
        <label style={{ fontSize: 14 }}>
          <input type="checkbox" name="published" /> Publicado (visible en el sitio)
        </label>

        <fieldset style={{ border: "1px solid #e7e3d8", borderRadius: 10, padding: 12, margin: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 700, padding: "0 6px" }}>Cupos de este evento</legend>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input type="checkbox" name="inscripcionAbierta" defaultChecked /> Inscripción de asistentes abierta
          </label>
          <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
            Mensaje si está cerrada
            <textarea
              name="inscripcionMensaje"
              defaultValue={MENSAJE_INSCRIPCION_POR_DEFECTO}
              rows={2}
              style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
            />
          </label>
          <p style={{ fontSize: 12, fontWeight: 600, opacity: 0.6, margin: "12px 0 4px" }}>Ponentes, por modalidad</p>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" name="charlaAbierta" defaultChecked /> Charlas
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" name="tallerAbierta" defaultChecked /> Talleres
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" name="proyectoAbierta" defaultChecked /> Proyectos
            </label>
          </div>
          <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
            Mensaje para una modalidad cerrada
            <textarea
              name="modalidadMensaje"
              defaultValue={MENSAJE_MODALIDAD_POR_DEFECTO}
              rows={2}
              style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
            />
          </label>
        </fieldset>

        <fieldset style={{ border: "1px solid #e7e3d8", borderRadius: 10, padding: 12, margin: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 700, padding: "0 6px" }}>Puestos de check-in</legend>
          <p style={{ fontSize: 12, opacity: 0.6, margin: "0 0 8px" }}>
            "Entrada" siempre está. Marca los demás que este evento sí tendrá el día del evento.
          </p>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {TIPOS_ESCANEO_OPCIONALES.map((t) => (
              <label key={t} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input type="checkbox" name={`puesto_${t}`} defaultChecked /> {ETIQUETA_TIPO[t]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset style={{ border: "1px solid #e7e3d8", borderRadius: 10, padding: 12, margin: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 700, padding: "0 6px" }}>Inscripción con costo (ej. Pyvivio)</legend>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input type="checkbox" name="requierePago" /> Este evento cobra entrada (pide comprobante o beca en vez
            del formulario gratuito)
          </label>
          <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, flex: 1, minWidth: 120 }}>
              Precio (Q)
              <input name="precioQ" type="number" min={0} style={{ width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12, flex: 1, minWidth: 120 }}>
              Parqueo (Q)
              <input name="precioParqueoQ" type="number" min={0} style={{ width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
              Fecha límite de pago
              <input name="fechaLimitePago" type="date" style={{ width: "100%", marginTop: 4 }} />
            </label>
          </div>
          <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
            Qué incluye el precio (texto libre)
            <textarea
              name="precioDescripcion"
              placeholder="Ej. Los Q100 cubren tu entrada, desayuno y un recuerdo de la comunidad."
              rows={2}
              style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
            />
          </label>
          <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
              Banco
              <input name="banco" placeholder="Ej. Banco Industrial" style={{ width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
              Tipo de cuenta
              <input
                name="tipoCuenta"
                placeholder="Ej. Cuenta de ahorros en Quetzales"
                style={{ width: "100%", marginTop: 4 }}
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
              Número de cuenta
              <input name="numeroCuenta" placeholder="Ej. 3703052" style={{ width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
              A nombre de
              <input name="titularCuenta" placeholder="Ej. Erick Pineda" style={{ width: "100%", marginTop: 4 }} />
            </label>
          </div>
          <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
            Nota adicional sobre el pago (opcional, aparece debajo de la cuenta)
            <textarea
              name="datosPago"
              placeholder="Ej. Envía tu comprobante para apartar tu lugar."
              rows={2}
              style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
            />
          </label>
          <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
            Notas adicionales (se muestran en el formulario y en los correos)
            <textarea
              name="notasAdicionales"
              placeholder="Ej. Lleva tu DPI, te lo pedirán en la garita. Habrá fútbol, basket y caminata."
              rows={3}
              style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
            />
          </label>
        </fieldset>

        <button type="submit" className="pg-btn pg-btn-primary" style={{ justifySelf: "start" }}>
          Crear evento
        </button>
      </form>
        </>
      )}

      <h2 style={{ fontSize: 16 }}>Eventos ({eventos.length})</h2>
      <p style={{ opacity: 0.7, fontSize: 13, marginTop: 0 }}>
        Haz clic en un evento para editar su fecha, lugar, descripción, cupos o slug, o para copiar su
        link de inscripción. Ese link siempre es de ese evento específico — aunque después cambies cuál
        es el evento activo, no empieza a inscribir gente al nuevo por accidente.
      </p>

      <div style={{ display: "grid", gap: 12 }}>
        {eventos.map((e) => (
          <div key={e.id} className="pg-card">
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 600, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <span>{e.title}</span>
                <span style={{ opacity: 0.65, fontWeight: 400 }}>{soloFecha(e.date)}</span>
                <code style={{ fontSize: 12, background: "#f2f2f2", padding: "1px 6px", borderRadius: 4 }}>
                  /eventos/{e.slug}
                </code>
                <span className={`pg-badge ${e.published ? "pg-badge-success" : "pg-badge-neutral"}`}>
                  {e.published ? "Publicado" : "Borrador"}
                </span>
                {e.slug === eventoActivoSlug && <span className="pg-badge pg-badge-gold">★ Activo</span>}
              </summary>

              {e.published && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                    margin: "12px 0",
                    padding: "10px 12px",
                    background: "#f6f4ef",
                    borderRadius: 8,
                  }}
                >
                  <span style={{ fontSize: 12, opacity: 0.65 }}>Link de inscripción para compartir:</span>
                  <code style={{ fontSize: 12, background: "#fff", padding: "4px 8px", borderRadius: 6, wordBreak: "break-all" }}>
                    {SITE_URL}/inscripcion/{e.slug}
                  </code>
                  <CopiarLink valor={`${SITE_URL}/inscripcion/${e.slug}`} />
                </div>
              )}

              <form
                action={editarEvento.bind(null, e.id)}
                style={{ display: "grid", gap: 8, maxWidth: 480, margin: "14px 0 6px" }}
              >
                <label style={{ fontSize: 13 }}>
                  Título
                  <input name="title" defaultValue={e.title} required style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 13 }}>
                  Slug (parte final de la URL)
                  <input name="slug" defaultValue={e.slug} required style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 13 }}>
                  Fecha y hora
                  <input
                    name="date"
                    type="datetime-local"
                    defaultValue={paraInputDateTime(e.date)}
                    required
                    style={{ width: "100%" }}
                  />
                </label>
                <label style={{ fontSize: 13 }}>
                  Ubicación
                  <input name="location" defaultValue={e.location} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 13 }}>
                  Descripción
                  <textarea name="description" defaultValue={e.description} rows={3} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 14 }}>
                  <input type="checkbox" name="published" defaultChecked={e.published} /> Publicado (visible en el sitio)
                </label>

                <fieldset style={{ border: "1px solid #e7e3d8", borderRadius: 10, padding: 12, margin: 0 }}>
                  <legend style={{ fontSize: 13, fontWeight: 700, padding: "0 6px" }}>Cupos de este evento</legend>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                    <input type="checkbox" name="inscripcionAbierta" defaultChecked={e.inscripcionAbierta} />{" "}
                    Inscripción de asistentes abierta
                  </label>
                  <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
                    Mensaje si está cerrada
                    <textarea
                      name="inscripcionMensaje"
                      defaultValue={e.inscripcionMensaje}
                      rows={2}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
                    />
                  </label>
                  <p style={{ fontSize: 12, fontWeight: 600, opacity: 0.6, margin: "12px 0 4px" }}>
                    Ponentes, por modalidad
                  </p>
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                      <input type="checkbox" name="charlaAbierta" defaultChecked={e.charlaAbierta} /> Charlas
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                      <input type="checkbox" name="tallerAbierta" defaultChecked={e.tallerAbierta} /> Talleres
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                      <input type="checkbox" name="proyectoAbierta" defaultChecked={e.proyectoAbierta} /> Proyectos
                    </label>
                  </div>
                  <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
                    Mensaje para una modalidad cerrada
                    <textarea
                      name="modalidadMensaje"
                      defaultValue={e.modalidadMensaje}
                      rows={2}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
                    />
                  </label>
                </fieldset>

                <fieldset style={{ border: "1px solid #e7e3d8", borderRadius: 10, padding: 12, margin: 0 }}>
                  <legend style={{ fontSize: 13, fontWeight: 700, padding: "0 6px" }}>Puestos de check-in</legend>
                  <p style={{ fontSize: 12, opacity: 0.6, margin: "0 0 8px" }}>
                    "Entrada" siempre está. Marca los demás que este evento sí tiene.
                  </p>
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                    {TIPOS_ESCANEO_OPCIONALES.map((t) => (
                      <label key={t} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          name={`puesto_${t}`}
                          defaultChecked={e.puestosHabilitados.length === 0 || e.puestosHabilitados.includes(t)}
                        />{" "}
                        {ETIQUETA_TIPO[t]}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <fieldset style={{ border: "1px solid #e7e3d8", borderRadius: 10, padding: 12, margin: 0 }}>
                  <legend style={{ fontSize: 13, fontWeight: 700, padding: "0 6px" }}>
                    Inscripción con costo (ej. Pyvivio)
                  </legend>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                    <input type="checkbox" name="requierePago" defaultChecked={e.requierePago} /> Este evento cobra
                    entrada (pide comprobante o beca en vez del formulario gratuito)
                  </label>
                  <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 120 }}>
                      Precio (Q)
                      <input
                        name="precioQ"
                        type="number"
                        min={0}
                        defaultValue={e.precioQ ?? ""}
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 120 }}>
                      Parqueo (Q)
                      <input
                        name="precioParqueoQ"
                        type="number"
                        min={0}
                        defaultValue={e.precioParqueoQ ?? ""}
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
                      Fecha límite de pago
                      <input
                        name="fechaLimitePago"
                        type="date"
                        defaultValue={e.fechaLimitePago ? paraInputDate(e.fechaLimitePago) : ""}
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                  </div>
                  <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
                    Qué incluye el precio (texto libre)
                    <textarea
                      name="precioDescripcion"
                      defaultValue={e.precioDescripcion ?? ""}
                      rows={2}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
                    />
                  </label>
                  <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
                      Banco
                      <input
                        name="banco"
                        defaultValue={e.banco ?? ""}
                        placeholder="Ej. Banco Industrial"
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
                      Tipo de cuenta
                      <input
                        name="tipoCuenta"
                        defaultValue={e.tipoCuenta ?? ""}
                        placeholder="Ej. Cuenta de ahorros en Quetzales"
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                  </div>
                  <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
                      Número de cuenta
                      <input
                        name="numeroCuenta"
                        defaultValue={e.numeroCuenta ?? ""}
                        placeholder="Ej. 3703052"
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                    <label style={{ fontSize: 12, flex: 1, minWidth: 150 }}>
                      A nombre de
                      <input
                        name="titularCuenta"
                        defaultValue={e.titularCuenta ?? ""}
                        placeholder="Ej. Erick Pineda"
                        style={{ width: "100%", marginTop: 4 }}
                      />
                    </label>
                  </div>
                  <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
                    Nota adicional sobre el pago (opcional, aparece debajo de la cuenta)
                    <textarea
                      name="datosPago"
                      defaultValue={e.datosPago ?? ""}
                      rows={2}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
                    />
                  </label>
                  <label style={{ display: "block", fontSize: 12, marginTop: 8 }}>
                    Notas adicionales (se muestran en el formulario y en los correos)
                    <textarea
                      name="notasAdicionales"
                      defaultValue={e.notasAdicionales ?? ""}
                      rows={3}
                      style={{ display: "block", width: "100%", marginTop: 4, padding: 8, fontSize: 13 }}
                    />
                  </label>
                </fieldset>

                <button type="submit" className="pg-btn pg-btn-sm" style={{ justifySelf: "start" }}>
                  Guardar cambios
                </button>
              </form>

              <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 13 }}>
                <form
                  action={async () => {
                    "use server";
                    await togglePublicado(e.id, !e.published);
                  }}
                >
                  <button type="submit" className="pg-btn pg-btn-ghost pg-btn-sm">
                    {e.published ? "Despublicar" : "Publicar ahora"}
                  </button>
                </form>
                {e.published && (
                  <a href={`/eventos/${e.slug}`} target="_blank" rel="noopener noreferrer">
                    Ver página pública →
                  </a>
                )}
                {esAdmin && e.slug !== eventoActivoSlug && (
                  <ConfirmDelete
                    compact
                    label="Borrar evento"
                    mensaje={`¿Borrar "${e.title}"? Solo se puede si no tiene inscritos, ponentes, voluntarios ni álbumes. Esta acción no se puede deshacer.`}
                    action={async () => {
                      "use server";
                      await eliminarEvento(e.id);
                    }}
                  />
                )}
              </div>
            </details>
          </div>
        ))}
        {eventos.length === 0 && <p style={{ opacity: 0.7 }}>Aún no hay eventos.</p>}
      </div>
    </main>
  );
}
