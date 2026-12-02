"use client";

import { useState } from "react";

type Evento = {
  id: string;
  slug: string;
  title: string;
  inscripcionAbierta: boolean;
  inscripcionMensaje: string;
  precioQ: number | null;
  precioParqueoQ: number | null;
  precioDescripcion: string | null;
  datosPago: string | null;
  fechaLimitePagoTexto: string | null;
  notasAdicionales: string | null;
};

type Estado = "idle" | "enviando" | "ok";

export default function FormularioPago({ evento }: { evento: Evento }) {
  const [estado, setEstado] = useState<Estado>("idle");
  const [error, setError] = useState("");
  const [quiereBeca, setQuiereBeca] = useState(false);
  const [llevaVehiculo, setLlevaVehiculo] = useState(false);
  const [rol, setRol] = useState("");

  const total = quiereBeca ? null : (evento.precioQ || 0) + (llevaVehiculo ? evento.precioParqueoQ || 0 : 0);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const f = new FormData(e.currentTarget);
    const motivoBeca = String(f.get("motivoBeca") || "").trim();
    const archivo = f.get("comprobante") as File | null;

    if (quiereBeca && !motivoBeca) {
      setError("Cuéntanos por qué te gustaría recibir la beca.");
      return;
    }
    if (!quiereBeca && (!archivo || archivo.size === 0)) {
      setError("Sube tu comprobante de transferencia.");
      return;
    }

    setEstado("enviando");
    try {
      let comprobanteKey = "";
      if (!quiereBeca && archivo) {
        const subida = new FormData();
        subida.append("eventId", evento.id);
        subida.append("comprobante", archivo);
        const subidaRes = await fetch("/api/upload-comprobante", { method: "POST", body: subida });
        const subidaData = await subidaRes.json().catch(() => ({}));
        if (!subidaRes.ok) {
          setError(subidaData.error || "No se pudo subir el comprobante.");
          setEstado("idle");
          return;
        }
        comprobanteKey = subidaData.key;
      }

      const res = await fetch("/api/register-pago", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campo_control: f.get("campo_control"),
          eventSlug: evento.slug,
          nombre: f.get("nombre"),
          correo: f.get("correo"),
          telefono: f.get("telefono"),
          rol: f.get("rol"),
          edad: f.get("edad"),
          universidad: f.get("universidad"),
          semestre: f.get("semestre"),
          experiencia: f.get("experiencia"),
          aniosExperiencia: f.get("aniosExperiencia"),
          comoSeEntero: f.get("comoSeEntero"),
          comentarios: f.get("comentarios"),
          compartirDatos: f.get("compartirDatos") === "on",
          llevaVehiculo,
          quiereBeca,
          motivoBeca,
          comprobanteKey,
        }),
      });
      if (res.ok) {
        setEstado("ok");
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "No se pudo completar la inscripción.");
        setEstado("idle");
      }
    } catch {
      setError("Sin conexión. Intenta de nuevo.");
      setEstado("idle");
    }
  }

  if (!evento.inscripcionAbierta) {
    return (
      <div className="modal-done" style={{ margin: "0 auto", maxWidth: 480 }}>
        <div className="big">🙌</div>
        <h3>Cupo lleno</h3>
        <p>{evento.inscripcionMensaje}</p>
      </div>
    );
  }

  if (estado === "ok") {
    return (
      <div className="modal-done" style={{ margin: "0 auto", maxWidth: 480 }}>
        <div className="big">🎉</div>
        <h3>{quiereBeca ? "¡Solicitud de beca recibida!" : "¡Inscripción recibida!"}</h3>
        <p>
          {quiereBeca
            ? "El equipo core la revisará y te escribirá a tu correo."
            : "Estamos verificando tu comprobante. Te confirmamos por correo en cuanto esté listo."}
        </p>
      </div>
    );
  }

  return (
    <form className="form-grid" onSubmit={enviar} style={{ maxWidth: 560, margin: "0 auto" }}>
      <input
        type="text"
        name="campo_control"
        tabIndex={-1}
        autoComplete="one-time-code"
        aria-hidden="true"
        style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
      />

      <div className="form-field">
        <label htmlFor="pg-nombre">Nombre completo *</label>
        <input id="pg-nombre" name="nombre" required />
        <span className="form-hint">Tal como aparece en tu DPI — te lo pedirán en la garita del club.</span>
      </div>
      <div className="form-row">
        <div className="form-field">
          <label htmlFor="pg-correo">Correo *</label>
          <input id="pg-correo" name="correo" type="email" required />
        </div>
        <div className="form-field">
          <label htmlFor="pg-tel">WhatsApp</label>
          <input id="pg-tel" name="telefono" type="tel" placeholder="Opcional" />
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="pg-rol">Rol actual</label>
        <select id="pg-rol" name="rol" defaultValue="" onChange={(e) => setRol(e.target.value)}>
          <option value="">Prefiero no decir</option>
          <option value="Estudiante">Estudiante</option>
          <option value="Desarrollador(a)">Desarrollador(a)</option>
          <option value="Analista de Datos">Analista de Datos</option>
          <option value="Científico(a) de Datos">Científico(a) de Datos</option>
          <option value="Profesor(a)">Profesor(a)</option>
          <option value="Gerente">Gerente</option>
          <option value="Director(a)">Director(a)</option>
          <option value="Emprendedor(a) / Dueño(a) de negocio">Emprendedor(a) / Dueño(a) de negocio</option>
          <option value="Líder de Proyecto / Product Manager">Líder de Proyecto / Product Manager</option>
          <option value="Consultor(a) de Negocios">Consultor(a) de Negocios</option>
          <option value="Otro">Otro</option>
        </select>
      </div>
      <div className="form-row">
        <div className="form-field">
          <label htmlFor="pg-uni">¿De qué universidad?</label>
          <select id="pg-uni" name="universidad" defaultValue="No aplica">
            <option value="No aplica">No aplica</option>
            <option value="Universidad del Valle de Guatemala (UVG)">Universidad del Valle (UVG)</option>
            <option value="Universidad de San Carlos (USAC)">Universidad de San Carlos (USAC)</option>
            <option value="Universidad Galileo">Universidad Galileo</option>
            <option value="Universidad Mariano Gálvez (UMG)">Universidad Mariano Gálvez (UMG)</option>
            <option value="Universidad Francisco Marroquín (UFM)">Universidad Francisco Marroquín (UFM)</option>
            <option value="Universidad Panamericana (UPANA)">Universidad Panamericana (UPANA)</option>
            <option value="Otra">Otra</option>
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="pg-edad">Tu edad</label>
          <select id="pg-edad" name="edad" defaultValue="">
            <option value="">Prefiero no decir</option>
            <option value="Menos de 18">Menos de 18</option>
            <option value="18 - 24">18 – 24</option>
            <option value="25 - 34">25 – 34</option>
            <option value="35 - 44">35 – 44</option>
            <option value="45 - 54">45 – 54</option>
            <option value="55 o más">55 o más</option>
          </select>
        </div>
      </div>
      {rol === "Estudiante" && (
        <div className="form-field">
          <label htmlFor="pg-sem">¿Qué semestre?</label>
          <select id="pg-sem" name="semestre" defaultValue="">
            <option value="">Elige…</option>
            <option value="1 - 3 semestre">1 – 3 semestre</option>
            <option value="3 - 6 semestre">3 – 6 semestre</option>
            <option value="6 - 8 semestre">6 – 8 semestre</option>
            <option value="8 - 10 semestre">8 – 10 semestre</option>
          </select>
        </div>
      )}
      <div className="form-field">
        <label htmlFor="pg-fuente">¿Cómo te enteraste?</label>
        <select id="pg-fuente" name="comoSeEntero" defaultValue="">
          <option value="">Prefiero no decir</option>
          <option value="Redes Sociales">Redes sociales</option>
          <option value="Recomendación de un amigo">Recomendación de un amigo</option>
          <option value="Boletín informativo">Boletín informativo</option>
          <option value="Anuncio">Anuncio</option>
          <option value="Universidad / Trabajo">Universidad / Trabajo</option>
          <option value="Otro">Otro</option>
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="pg-coment">Comentarios</label>
        <textarea id="pg-coment" name="comentarios" rows={2} placeholder="Opcional" />
      </div>

      <label className="form-check">
        <input
          type="checkbox"
          checked={llevaVehiculo}
          onChange={(e) => setLlevaVehiculo(e.target.checked)}
        />
        <span>¿Llevas carro o moto? {evento.precioParqueoQ ? `(+Q${evento.precioParqueoQ} de parqueo)` : ""}</span>
      </label>

      <label className="form-check">
        <input type="checkbox" name="compartirDatos" />
        <span>
          Marca esta casilla si gustas compartir tus datos de contacto con empresas aliadas de la
          comunidad. Es <b>opcional</b> y no influye en tu inscripción.
        </span>
      </label>

      <div className="form-section">
        {quiereBeca ? "Tu solicitud de beca" : "Tu pago"}
      </div>

      {!quiereBeca && (
        <>
          {(evento.precioQ || evento.precioDescripcion) && (
            <p style={{ fontSize: 14, lineHeight: 1.6 }}>
              {evento.precioQ ? (
                <>
                  Costo: <strong>Q{evento.precioQ}</strong>
                  {llevaVehiculo && evento.precioParqueoQ ? ` + Q${evento.precioParqueoQ} de parqueo` : ""}
                  {llevaVehiculo && evento.precioParqueoQ && total ? (
                    <>
                      {" "}
                      = <strong>Q{total}</strong>
                    </>
                  ) : null}
                  .{" "}
                </>
              ) : null}
              {evento.precioDescripcion}
            </p>
          )}
          {evento.datosPago && (
            <p style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap", background: "#f6f4ef", padding: 12, borderRadius: 8 }}>
              {evento.datosPago}
            </p>
          )}
          {evento.fechaLimitePagoTexto && (
            <p style={{ fontSize: 13, opacity: 0.75 }}>Fecha límite de pago: {evento.fechaLimitePagoTexto}.</p>
          )}
          <div className="form-field">
            <label htmlFor="pg-comprobante">Sube tu comprobante de transferencia (imagen o PDF) *</label>
            <input id="pg-comprobante" name="comprobante" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required />
          </div>
        </>
      )}

      <label className="form-check">
        <input type="checkbox" checked={quiereBeca} onChange={(e) => setQuiereBeca(e.target.checked)} />
        <span>Quiero aplicar a una invitación 100% gratuita (beca) — también tenemos algunos cupos.</span>
      </label>

      {quiereBeca && (
        <div className="form-field">
          <label htmlFor="pg-motivo">¿Por qué te gustaría recibir la beca? *</label>
          <textarea id="pg-motivo" name="motivoBeca" rows={3} required placeholder="Cuéntanos un poco." />
        </div>
      )}

      {evento.notasAdicionales && (
        <p style={{ fontSize: 13, lineHeight: 1.6, opacity: 0.8, whiteSpace: "pre-wrap" }}>{evento.notasAdicionales}</p>
      )}

      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={estado === "enviando"}>
          {estado === "enviando" ? "Enviando…" : quiereBeca ? "Enviar solicitud de beca" : "Confirmar inscripción"}
        </button>
      </div>
    </form>
  );
}
