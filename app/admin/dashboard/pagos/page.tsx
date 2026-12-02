import { requireAdminRole } from "@/lib/require-admin";
import { prisma } from "@/lib/prisma";
import { actualizarEstadoPagoInscrito } from "../actions";
import Buscador from "../Buscador";
import FilaExpandible from "../FilaExpandible";
import EstadoPagoBotones from "../EstadoPagoBotones";
import { fechaHora } from "@/lib/fecha";

const COLSPAN = 7;

// Página APARTE de Inscritos, a propósito: solo ADMIN la ve (es dinero real
// de la comunidad) — ver actualizarEstadoPagoInscrito. Lista inscripciones
// de TODOS los eventos con costo (ver Event.requierePago), no solo el
// activo, porque un evento con costo (ej. Pyvivio) corre en paralelo.
export default async function PagosAdminPage() {
  await requireAdminRole();

  const registrations = await prisma.attendeeRegistration.findMany({
    where: { event: { requierePago: true } },
    orderBy: { createdAt: "desc" },
    include: { event: true },
  });

  const pendientes = registrations.filter((r) => r.estadoPago === "pendiente").length;
  const verificados = registrations.filter((r) => r.estadoPago === "verificado").length;
  const rechazados = registrations.filter((r) => r.estadoPago === "rechazado").length;

  return (
    <main>
      <div className="pg-head">
        <h1>Pagos y becas</h1>
        <p>Verifica los comprobantes de transferencia o revisa las solicitudes de beca de los eventos con costo.</p>
      </div>

      <div className="pg-stats" style={{ marginBottom: 18 }}>
        <div className="pg-stat">
          <span className="n">{registrations.length}</span>
          <span className="l">Total</span>
        </div>
        <div className="pg-stat">
          <span className="n">{pendientes}</span>
          <span className="l">Pendientes</span>
        </div>
        <div className="pg-stat">
          <span className="n">{verificados}</span>
          <span className="l">Verificados / aprobados</span>
        </div>
        <div className="pg-stat">
          <span className="n">{rechazados}</span>
          <span className="l">Rechazados</span>
        </div>
      </div>

      {registrations.length === 0 ? (
        <p className="pg-card" style={{ opacity: 0.7 }}>
          Aún no hay inscripciones a eventos con costo.
        </p>
      ) : (
        <>
          <Buscador selector="[data-buscar]" placeholder="Buscar por nombre, correo o evento…" />
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th></th>
                  <th>Nombre</th>
                  <th>Evento</th>
                  <th>Tipo</th>
                  <th>Inscrito</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {registrations.map((r) => {
                  const totalQ = r.quiereBeca ? null : (r.event.precioQ || 0) + (r.llevaVehiculo ? r.event.precioParqueoQ || 0 : 0);
                  return (
                    <FilaExpandible
                      key={r.id}
                      colSpan={COLSPAN}
                      destacada={r.estadoPago === "verificado"}
                      buscar={[r.nombre, r.correo, r.telefono, r.event.title].filter(Boolean).join(" ").toLowerCase()}
                      resumen={
                        <>
                          <td>
                            <div style={{ fontWeight: 600 }}>{r.nombre}</div>
                            <div style={{ opacity: 0.6, fontSize: 12 }}>{r.correo}</div>
                          </td>
                          <td>{r.event.title}</td>
                          <td>
                            {r.quiereBeca ? (
                              <span className="pg-badge pg-badge-info">Beca</span>
                            ) : (
                              <span className="pg-badge pg-badge-neutral">Pago{totalQ ? ` · Q${totalQ}` : ""}</span>
                            )}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>{fechaHora(r.createdAt)}</td>
                          <td>
                            {r.estadoPago === "verificado" && <span className="pg-badge pg-badge-success">✓ Verificado</span>}
                            {r.estadoPago === "rechazado" && <span className="pg-badge pg-badge-danger">✕ Rechazado</span>}
                            {r.estadoPago === "pendiente" && <span className="pg-badge pg-badge-warn">Pendiente</span>}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <EstadoPagoBotones
                              id={r.id}
                              estado={(r.estadoPago as "pendiente" | "verificado" | "rechazado") || "pendiente"}
                              actualizar={actualizarEstadoPagoInscrito}
                            />
                          </td>
                        </>
                      }
                      detalle={
                        <dl style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: "4px 12px", margin: 0, fontSize: 13.5 }}>
                          <Field k="Correo" v={r.correo} />
                          <Field k="WhatsApp" v={r.telefono} />
                          <Field k="Rol" v={r.rol} />
                          <Field k="¿Lleva vehículo?" v={r.llevaVehiculo ? "Sí" : "No"} />
                          {r.quiereBeca ? (
                            <Field k="Motivo de la beca" v={r.motivoBeca} pre />
                          ) : (
                            <Field
                              k="Comprobante"
                              v={r.comprobanteKey ? "Ver comprobante" : null}
                              href={r.comprobanteKey ? `/api/admin/comprobante/${r.comprobanteKey}` : undefined}
                            />
                          )}
                          <Field k="Comentarios" v={r.comentarios} pre />
                        </dl>
                      }
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}

function Field({ k, v, pre, href }: { k: string; v?: string | null; pre?: boolean; href?: string }) {
  if (!v) return null;
  return (
    <>
      <dt style={{ fontWeight: 600, opacity: 0.7 }}>{k}</dt>
      <dd style={{ margin: 0, whiteSpace: pre ? "pre-wrap" : "normal" }}>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {v} ↗
          </a>
        ) : (
          v
        )}
      </dd>
    </>
  );
}
