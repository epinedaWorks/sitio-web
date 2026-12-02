import { getListaCorreos, SETTING_TEAM_EMAIL, SETTING_EMAIL_BCC } from "./settings";
import { entradaUrl, qrUrl } from "./urls";
import { soloFecha } from "./fecha";

// El remitente y la API key siguen por variable de entorno (dependen de Resend).
const API_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM || "Comunidad Python Guatemala <no-reply@pythonguatemala.dev>";
const ADMIN_URL = process.env.ADMIN_URL || "http://localhost:3000/admin/dashboard";

// Los correos del equipo y la copia oculta se editan desde el panel
// (/admin/dashboard/ajustes); la variable de entorno es el respaldo.
export const getCorreosEquipo = () => getListaCorreos(SETTING_TEAM_EMAIL, process.env.TEAM_EMAIL);
const getBccGlobal = () => getListaCorreos(SETTING_EMAIL_BCC, process.env.EMAIL_BCC);

let avisado = false;
function sinConfig() {
  if (!avisado) {
    console.warn("[email] RESEND_API_KEY no configurada — no se envían correos.");
    avisado = true;
  }
}

// Nunca lanza: si el correo falla, la inscripción/postulación igual queda guardada.
// Llamada directa a la API de Resend con charset UTF-8 explícito para que los
// acentos y emojis no lleguen como "�" en algunos clientes de correo.
export type Adjunto = { filename: string; url: string };

async function enviar(opts: {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string | string[];
  bcc?: string[]; // copia oculta extra para este envío (además de EMAIL_BCC)
  attachments?: Adjunto[]; // Resend las descarga él mismo desde la URL (no viajan en esta petición)
}) {
  if (!API_KEY) {
    sinConfig();
    return;
  }
  // Junta la BCC global (ajuste del panel) con la de este envío, sin duplicar
  // ni meter en CCO a alguien que ya está en el "Para".
  const destinatarios = new Set(
    (Array.isArray(opts.to) ? opts.to : [opts.to]).map((s) => s.toLowerCase())
  );
  const bcc = [...new Set([...(await getBccGlobal()), ...(opts.bcc || [])])].filter(
    (b) => !destinatarios.has(b.toLowerCase())
  );
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        from: FROM,
        to: Array.isArray(opts.to) ? opts.to : [opts.to],
        subject: opts.subject,
        html: opts.html,
        ...(opts.replyTo && opts.replyTo.length ? { reply_to: opts.replyTo } : {}),
        ...(bcc.length ? { bcc } : {}),
        ...(opts.attachments?.length
          ? { attachments: opts.attachments.map((a) => ({ filename: a.filename, path: a.url })) }
          : {}),
      }),
    });
    if (!res.ok) {
      console.error("[email] Resend respondió", res.status, await res.text().catch(() => ""));
    }
  } catch (err) {
    console.error("[email] no se pudo enviar:", err);
  }
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function layout(titulo: string, cuerpo: string) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8" />
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /></head>
<body style="margin:0;background:#f4f4f4;padding:20px 16px">
  <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a">
    <div style="background:#0a1310;color:#f4eee1;padding:22px 24px;border-radius:14px 14px 0 0;border-bottom:3px solid #ffc23c">
      <strong style="font-size:17px;letter-spacing:0.01em">&#128013; Comunidad Python Guatemala</strong>
    </div>
    <div style="background:#fff;border:1px solid #e5e5e5;border-top:none;padding:26px 24px;border-radius:0 0 14px 14px;box-shadow:0 1px 3px rgba(0,0,0,0.04)">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0a1310">${esc(titulo)}</h2>
      ${cuerpo}
    </div>
    <p style="text-align:center;color:#999;font-size:12px;margin:18px 0 0">
      Comunidad Python Guatemala ·
      <a href="https://pythonguatemala.dev" style="color:#159d68;text-decoration:none">pythonguatemala.dev</a>
    </p>
  </div>
</body></html>`;
}

function filas(pares: [string, string | null | undefined][]) {
  return `<table style="border-collapse:collapse;font-size:14px;width:100%">${pares
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#666;vertical-align:top;white-space:nowrap">${esc(
          k
        )}</td><td style="padding:4px 0">${esc(String(v))}</td></tr>`
    )
    .join("")}</table>`;
}

// ---------- Inscripción de asistente ----------
export type DatosInscripcion = {
  nombre: string;
  correo: string;
  telefono?: string | null;
  asistira?: string | null;
  rol?: string | null;
  edad?: string | null;
  universidad?: string | null;
  semestre?: string | null;
  experiencia?: string | null;
  aniosExperiencia?: string | null;
  comoSeEntero?: string | null;
  comentarios?: string | null;
  compartirDatos?: boolean;
  eventoTitulo: string;
  checkinToken?: string | null;
};

// Correo al participante con su QR de entrada. Se usa tanto al inscribirse
// como para reenviar la entrada si alguien reporta que no le llegó o no la ve.
export async function sendTicketEmail(d: DatosInscripcion) {
  const TEAM_LIST = await getCorreosEquipo();
  await enviar({
    to: d.correo,
    subject: `Inscripción recibida · ${d.eventoTitulo}`,
    html: layout(
      `¡Gracias por inscribirte, ${esc(d.nombre.split(" ")[0])}!`,
      `<p style="font-size:14px;line-height:1.6">Recibimos tu inscripción al <strong>${esc(
        d.eventoTitulo
      )}</strong>. Te esperamos. Si tienes dudas, responde a este correo.</p>
       ${
         d.checkinToken
           ? `<p style="font-size:14px;line-height:1.6;margin-top:16px"><strong>Tu entrada</strong> — muestra este código QR en la entrada del evento:</p>
              <p style="text-align:center;margin:12px 0"><img src="${qrUrl(
                d.checkinToken
              )}" alt="Código QR de tu entrada" width="220" height="220" style="border:6px solid #fff;border-radius:10px" /></p>
              <p style="text-align:center;font-size:13px"><a href="${entradaUrl(
                d.checkinToken
              )}" style="color:#159d68">Abrir mi entrada</a> (guárdala o toma una captura)</p>`
           : ""
       }
       <p style="font-size:13px;color:#666;margin-top:16px">Resumen de lo que enviaste:</p>
       ${filas([
         ["¿Asistirá?", d.asistira],
         ["Rol", d.rol],
         ["Edad", d.edad],
         ["Universidad", d.universidad],
         ["Semestre", d.semestre],
         ["Experiencia con Python", d.experiencia],
         ["Años de experiencia en tecnología", d.aniosExperiencia],
       ])}`
    ),
    replyTo: TEAM_LIST[0],
    bcc: TEAM_LIST, // el equipo recibe copia oculta de lo que se le manda a la persona
  });
}

export async function sendRegistrationEmails(d: DatosInscripcion) {
  const TEAM_LIST = await getCorreosEquipo();
  await sendTicketEmail(d);

  // Al equipo
  if (TEAM_LIST.length) {
    await enviar({
      to: TEAM_LIST,
      subject: `Nueva inscripción: ${d.nombre} · ${d.eventoTitulo}`,
      html: layout(
        "Nueva inscripción de asistente",
        `${filas([
          ["Nombre", d.nombre],
          ["Correo", d.correo],
          ["Teléfono", d.telefono],
          ["¿Asistirá?", d.asistira],
          ["Rol", d.rol],
          ["Edad", d.edad],
          ["Universidad", d.universidad],
          ["Semestre", d.semestre],
          ["Experiencia", d.experiencia],
          ["Años de experiencia en tecnología", d.aniosExperiencia],
          ["¿Cómo se enteró?", d.comoSeEntero],
          ["Comentarios", d.comentarios],
          ["Autoriza compartir datos", d.compartirDatos ? "Sí" : "No"],
          ["Evento", d.eventoTitulo],
        ])}
        <p style="margin-top:16px"><a href="${ADMIN_URL}/inscritos" style="color:#159d68">Ver en el panel →</a></p>`
      ),
      replyTo: d.correo,
    });
  }
}

// ---------- Postulación de ponente ----------
export type DatosPonente = {
  nombre: string;
  correo: string;
  telefono?: string | null;
  modalidad: string;
  tema: string;
  descripcion: string;
  nivel?: string | null;
  bio?: string | null;
  sigueComunidad?: boolean;
  linkedin?: string | null;
  instagram?: string | null;
  empresa?: string | null;
  cargo?: string | null;
  edad?: number | null;
  fotoUrl?: string | null;
  pais?: string | null;
  comoSeEntero?: string | null;
  comentarios?: string | null;
  compartirDatos?: boolean;
  eventoTitulo: string;
};

export async function sendSpeakerEmails(d: DatosPonente) {
  const TEAM_LIST = await getCorreosEquipo();
  await enviar({
    to: d.correo,
    subject: `Propuesta recibida · ${d.eventoTitulo}`,
    html: layout(
      `¡Gracias por postularte, ${esc(d.nombre.split(" ")[0])}!`,
      `<p style="font-size:14px;line-height:1.6">Recibimos tu propuesta <strong>"${esc(
        d.tema
      )}"</strong> (${esc(d.modalidad)}) para el <strong>${esc(
        d.eventoTitulo
      )}</strong>. El equipo core la revisará y te escribirá a este correo.</p>`
    ),
    replyTo: TEAM_LIST[0],
    bcc: TEAM_LIST, // el equipo recibe copia oculta de lo que se le manda a la persona
  });

  if (TEAM_LIST.length) {
    await enviar({
      to: TEAM_LIST,
      subject: `Nueva propuesta de ponente: ${d.tema} · ${d.nombre}`,
      html: layout(
        "Nueva propuesta de ponente",
        `${filas([
          ["Nombre", d.nombre],
          ["Correo", d.correo],
          ["Teléfono", d.telefono],
          ["Modalidad", d.modalidad],
          ["Tema", d.tema],
          ["Nivel", d.nivel],
          ["LinkedIn", d.linkedin],
          ["Instagram", d.instagram],
          ["Empresa", d.empresa],
          ["Cargo", d.cargo],
          ["Edad", d.edad ? String(d.edad) : null],
          ["¿Sigue a la comunidad?", d.sigueComunidad ? "Sí" : "No"],
          ["¿De otro país?", d.pais],
          ["¿Cómo se enteró?", d.comoSeEntero],
          ["Autoriza compartir datos", d.compartirDatos ? "Sí" : "No"],
          ["Foto", d.fotoUrl],
        ])}
        <p style="font-size:13px;color:#666;margin-top:12px">Descripción:</p>
        <p style="font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.descripcion)}</p>
        ${d.bio ? `<p style="font-size:13px;color:#666;margin-top:12px">Bio:</p><p style="font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.bio)}</p>` : ""}
        ${d.comentarios ? `<p style="font-size:13px;color:#666;margin-top:12px">Comentarios:</p><p style="font-size:14px;white-space:pre-wrap">${esc(d.comentarios)}</p>` : ""}
        <p style="margin-top:16px"><a href="${ADMIN_URL}/ponentes" style="color:#159d68">Ver en el panel →</a></p>`
      ),
      replyTo: d.correo,
    });
  }
}

// ---------- Postulación de voluntario(a) ----------
export type DatosVoluntario = {
  nombre: string;
  correo: string;
  telefono?: string | null;
  disponibilidad?: string | null;
  universidad?: string | null;
  carnet?: string | null;
  semestre?: string | null;
  edad?: string | null;
  areas?: string[];
  comentarios?: string | null;
  eventoTitulo: string;
};

export async function sendVolunteerEmails(d: DatosVoluntario) {
  const TEAM_LIST = await getCorreosEquipo();
  const areasTexto = d.areas && d.areas.length ? d.areas.join(", ") : null;

  await enviar({
    to: d.correo,
    subject: `Postulación de voluntariado recibida · ${d.eventoTitulo}`,
    html: layout(
      `¡Gracias por querer ser voluntario(a), ${esc(d.nombre.split(" ")[0])}!`,
      `<p style="font-size:14px;line-height:1.6">Recibimos tu postulación para ser voluntario(a) en el <strong>${esc(
        d.eventoTitulo
      )}</strong>. El equipo core la revisará y te escribirá a este correo con los detalles.</p>
       <p style="font-size:13px;color:#666;margin-top:16px">Resumen de lo que enviaste:</p>
       ${filas([
         ["Disponibilidad", d.disponibilidad],
         ["Universidad", d.universidad],
         ["Áreas de interés", areasTexto],
       ])}`
    ),
    replyTo: TEAM_LIST[0],
    bcc: TEAM_LIST,
  });

  if (TEAM_LIST.length) {
    await enviar({
      to: TEAM_LIST,
      subject: `Nueva postulación de voluntario(a): ${d.nombre} · ${d.eventoTitulo}`,
      html: layout(
        "Nueva postulación de voluntario(a)",
        `${filas([
          ["Nombre", d.nombre],
          ["Correo", d.correo],
          ["Teléfono", d.telefono],
          ["Disponibilidad", d.disponibilidad],
          ["Universidad", d.universidad],
          ["Carné", d.carnet],
          ["Semestre", d.semestre],
          ["Edad", d.edad],
          ["Áreas de interés", areasTexto],
          ["Comentarios", d.comentarios],
          ["Evento", d.eventoTitulo],
        ])}
        <p style="margin-top:16px"><a href="${ADMIN_URL}/voluntarios" style="color:#159d68">Ver en el panel →</a></p>`
      ),
      replyTo: d.correo,
    });
  }
}

// ---------- Formulario de contacto ----------
export type DatosContacto = {
  nombre: string;
  correo: string;
  organizacion?: string | null;
  asunto: string;
  mensaje: string;
};

export async function sendContactEmail(d: DatosContacto) {
  const TEAM_LIST = await getCorreosEquipo();
  // Aviso al equipo
  if (TEAM_LIST.length) {
    await enviar({
      to: TEAM_LIST,
      subject: `Contacto (${d.asunto}): ${d.nombre}`,
      html: layout(
        `Nuevo mensaje de contacto · ${esc(d.asunto)}`,
        `${filas([
          ["Nombre", d.nombre],
          ["Correo", d.correo],
          ["Organización", d.organizacion],
          ["Asunto", d.asunto],
        ])}
        <p style="font-size:13px;color:#666;margin-top:12px">Mensaje:</p>
        <p style="font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.mensaje)}</p>
        <p style="margin-top:16px"><a href="${ADMIN_URL}/contacto" style="color:#159d68">Ver en el panel →</a></p>`
      ),
      replyTo: d.correo,
    });
  }

  // Acuse al remitente
  await enviar({
    to: d.correo,
    subject: "Recibimos tu mensaje · Python Guatemala",
    html: layout(
      `¡Gracias por escribirnos, ${esc(d.nombre.split(" ")[0])}!`,
      `<p style="font-size:14px;line-height:1.6">Recibimos tu mensaje sobre <strong>${esc(
        d.asunto
      )}</strong>. Te responderemos a este correo lo antes posible.</p>`
    ),
    replyTo: TEAM_LIST[0],
    bcc: TEAM_LIST, // el equipo recibe copia oculta de lo que se le manda a la persona
  });
}

// ---------- Inscripción con costo (ej. Pyvivio): pago o beca ----------
export type DatosInscripcionPago = {
  nombre: string;
  correo: string;
  eventoTitulo: string;
  fechaLugar: string; // ej. "sábado 12 de diciembre · 8:00 am – 12:00 pm · Club Campestre La Montaña"
  quiereBeca: boolean;
  llevaVehiculo: boolean;
  precioQ?: number | null;
  precioParqueoQ?: number | null;
  fechaLimitePago?: Date | null;
  notasAdicionales?: string | null;
};

// Acuse inmediato al inscribirse (o aplicar a beca) — NO es la confirmación
// final: esa llega después, cuando el equipo verifique el comprobante o
// decida la beca (ver sendEstadoPagoEmail).
export async function sendPagoRecibidoEmail(d: DatosInscripcionPago) {
  const TEAM_LIST = await getCorreosEquipo();
  const totalQ = d.quiereBeca
    ? null
    : (d.precioQ || 0) + (d.llevaVehiculo ? d.precioParqueoQ || 0 : 0);

  await enviar({
    to: d.correo,
    subject: `Inscripción recibida · ${d.eventoTitulo}`,
    html: layout(
      `¡Gracias, ${esc(d.nombre.split(" ")[0])}!`,
      `<p style="font-size:14px;line-height:1.6">
         ${
           d.quiereBeca
             ? `Recibimos tu solicitud de beca para el <strong>${esc(d.eventoTitulo)}</strong> (${esc(
                 d.fechaLugar
               )}). El equipo core la revisará y te avisamos a este correo.`
             : `Recibimos tu inscripción al <strong>${esc(d.eventoTitulo)}</strong> (${esc(
                 d.fechaLugar
               )}). Estamos verificando tu comprobante${
                 totalQ ? ` por <strong>Q${totalQ}</strong>` : ""
               } y te confirmamos a este correo.`
         }
       </p>
       ${
         !d.quiereBeca && d.fechaLimitePago
           ? `<p style="font-size:14px;line-height:1.6">Fecha límite de pago: <strong>${esc(
               soloFecha(d.fechaLimitePago, "full")
             )}</strong>.</p>`
           : ""
       }
       ${
         d.notasAdicionales
           ? `<p style="font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.notasAdicionales)}</p>`
           : ""
       }`
    ),
    replyTo: TEAM_LIST[0],
    bcc: TEAM_LIST,
  });

  if (TEAM_LIST.length) {
    await enviar({
      to: TEAM_LIST,
      subject: `${d.quiereBeca ? "Solicitud de beca" : "Inscripción con pago"}: ${d.nombre} · ${d.eventoTitulo}`,
      html: layout(
        d.quiereBeca ? "Nueva solicitud de beca" : "Nueva inscripción con comprobante de pago",
        `${filas([
          ["Nombre", d.nombre],
          ["Correo", d.correo],
          ["Evento", d.eventoTitulo],
          ["¿Lleva vehículo?", d.llevaVehiculo ? "Sí" : "No"],
          ["Total a verificar", totalQ ? `Q${totalQ}` : null],
        ])}
        <p style="margin-top:16px"><a href="${ADMIN_URL}/pagos" style="color:#159d68">Revisar en el panel →</a></p>`
      ),
      replyTo: d.correo,
    });
  }
}

// Correo final cuando el equipo verifica/rechaza el pago, o aprueba/rechaza
// la beca. Si queda verificada/aprobada, incluye el QR de entrada (igual que
// una inscripción normal).
export async function sendEstadoPagoEmail(d: {
  nombre: string;
  correo: string;
  eventoTitulo: string;
  fechaLugar: string;
  quiereBeca: boolean;
  estado: "verificado" | "rechazado";
  checkinToken?: string | null;
  notasAdicionales?: string | null;
}) {
  const aprobado = d.estado === "verificado";
  const asunto = d.quiereBeca
    ? aprobado
      ? `¡Tu beca fue aprobada! · ${d.eventoTitulo}`
      : `Sobre tu solicitud de beca · ${d.eventoTitulo}`
    : aprobado
      ? `¡Pago confirmado! · ${d.eventoTitulo}`
      : `No pudimos verificar tu comprobante · ${d.eventoTitulo}`;

  await enviar({
    to: d.correo,
    subject: asunto,
    html: layout(
      aprobado
        ? `¡Nos vemos en ${d.eventoTitulo}, ${esc(d.nombre.split(" ")[0])}!`
        : `Hola, ${esc(d.nombre.split(" ")[0])}`,
      `<p style="font-size:14px;line-height:1.6">
         ${
           aprobado
             ? d.quiereBeca
               ? `Tu solicitud de beca para el <strong>${esc(d.eventoTitulo)}</strong> fue aprobada — no necesitas pagar nada. Te esperamos: ${esc(d.fechaLugar)}.`
               : `Verificamos tu pago. Tu inscripción al <strong>${esc(d.eventoTitulo)}</strong> está confirmada. Te esperamos: ${esc(d.fechaLugar)}.`
             : d.quiereBeca
               ? `Por ahora no pudimos otorgarte la beca para el <strong>${esc(d.eventoTitulo)}</strong>. Si quieres, puedes inscribirte pagando normalmente. Responde a este correo si tienes dudas.`
               : `No pudimos verificar tu comprobante de pago para el <strong>${esc(d.eventoTitulo)}</strong>. Responde a este correo para resolverlo.`
         }
       </p>
       ${
         aprobado && d.checkinToken
           ? `<p style="font-size:14px;line-height:1.6;margin-top:16px"><strong>Tu entrada</strong> — muestra este código QR en la entrada del evento:</p>
              <p style="text-align:center;margin:12px 0"><img src="${qrUrl(
                d.checkinToken
              )}" alt="Código QR de tu entrada" width="220" height="220" style="border:6px solid #fff;border-radius:10px" /></p>
              <p style="text-align:center;font-size:13px"><a href="${entradaUrl(
                d.checkinToken
              )}" style="color:#159d68">Abrir mi entrada</a> (guárdala o toma una captura)</p>`
           : ""
       }
       ${
         aprobado && d.notasAdicionales
           ? `<p style="font-size:14px;line-height:1.6;white-space:pre-wrap;margin-top:16px">${esc(d.notasAdicionales)}</p>`
           : ""
       }`
    ),
  });
}

// ---------- Anuncios masivos (panel: enviar un mensaje a mucha gente) ----------
export type DestinatarioAnuncio = { correo: string; nombre: string };

// Sustituye {{nombre}} por el primer nombre de la persona (o lo deja igual si
// no aparece en el mensaje).
function personaliza(mensaje: string, nombre: string): string {
  const primerNombre = (nombre || "").trim().split(/\s+/)[0] || nombre;
  return mensaje.replaceAll("{{nombre}}", primerNombre);
}

function parrafos(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((p) => `<p style="font-size:14px;line-height:1.6;white-space:pre-wrap;margin:0 0 12px">${esc(p)}</p>`)
    .join("");
}

// "Nombre <correo>, Nombre2 <correo2>, … y N más" — para el resumen al equipo.
function listaLegible(lista: DestinatarioAnuncio[], tope = 150): string {
  const items = lista.slice(0, tope).map((d) => esc(`${d.nombre} <${d.correo}>`));
  const resto = lista.length - tope;
  return items.join(", ") + (resto > 0 ? ` … y ${resto} más` : "");
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ResultadoEnvio = { ok: true } | { ok: false; motivo: string };

// Envía un correo con reintento: si Resend responde 429 (pasado el límite de
// peticiones por segundo — 10/seg por cuenta, y varias tandas concurrentes
// pueden rozarlo) espera un poco y lo intenta de nuevo antes de darlo por
// fallido de verdad.
async function enviarConReintento(
  correo: string,
  cuerpoHtml: string,
  opts: { asunto: string; replyTo?: string; attachments?: Adjunto[] }
): Promise<ResultadoEnvio> {
  const INTENTOS = 3;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          "Content-Type": "application/json; charset=utf-8",
        },
        body: JSON.stringify({
          from: FROM,
          to: [correo],
          subject: opts.asunto,
          html: cuerpoHtml,
          ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
          ...(opts.attachments?.length
            ? { attachments: opts.attachments.map((a) => ({ filename: a.filename, path: a.url })) }
            : {}),
        }),
      });
      if (res.ok) return { ok: true };
      const cuerpo = await res.text().catch(() => "");
      if (res.status === 429 && intento < INTENTOS) {
        await esperar(700 * intento);
        continue;
      }
      console.error("[anuncio] Resend respondió", correo, res.status, cuerpo);
      return { ok: false, motivo: res.status === 429 ? "límite de envíos por segundo" : `HTTP ${res.status}` };
    } catch (err) {
      if (intento < INTENTOS) {
        await esperar(500 * intento);
        continue;
      }
      console.error("[anuncio] no se pudo enviar a", correo, err);
      return { ok: false, motivo: "error de red" };
    }
  }
  return { ok: false, motivo: "desconocido" };
}

// Envía el mismo mensaje (personalizado con {{nombre}}) a una lista de
// personas. Cada quien recibe SU PROPIO correo, con una petición aparte a la
// API de Resend por persona (nunca se juntan varios destinatarios en un
// mismo "para", así nadie ve la lista de los demás) — la misma ruta que ya
// se usa para las confirmaciones de inscripción y postulación. Van en
// tandas pequeñas con una pausa entre cada una, para quedarse cómodamente
// bajo el límite de 10 peticiones por segundo de Resend (y reintentar si
// aun así se topa con uno). Se verifica la respuesta de cada envío
// individualmente: nada se cuenta como entregado solo porque el lote
// completo "salió bien".
// Envía UN LOTE (lo que el cliente mande — pensado para tandas de ~25, para
// que un envío grande no tenga que caber entero en una sola función
// serverless) y devuelve el detalle de cada quien. No manda el resumen al
// equipo — eso se hace una sola vez al final con enviarResumenAnuncio, desde
// el navegador, que es quien sabe cuándo ya se mandaron todos los lotes.
export async function enviarAnuncioLote(opts: {
  destinatarios: DestinatarioAnuncio[];
  asunto: string;
  mensaje: string;
  adjunto?: Adjunto;
}): Promise<{ enviados: number; fallidos: { correo: string; motivo: string }[] }> {
  if (!API_KEY) {
    sinConfig();
    return { enviados: 0, fallidos: opts.destinatarios.map((d) => ({ correo: d.correo, motivo: "sin configurar" })) };
  }
  if (opts.destinatarios.length === 0) return { enviados: 0, fallidos: [] };

  const TEAM_LIST = await getCorreosEquipo();
  const html = (nombre: string) => layout(opts.asunto, parrafos(personaliza(opts.mensaje, nombre)));
  const attachments = opts.adjunto ? [opts.adjunto] : undefined;

  let enviados = 0;
  const fallidos: { correo: string; motivo: string }[] = [];
  const TANDA = 5; // concurrencia conservadora frente al límite de 10/seg de Resend
  for (let i = 0; i < opts.destinatarios.length; i += TANDA) {
    const tanda = opts.destinatarios.slice(i, i + TANDA);
    const resultados = await Promise.all(
      tanda.map((d) =>
        enviarConReintento(d.correo, html(d.nombre), { asunto: opts.asunto, replyTo: TEAM_LIST[0], attachments })
      )
    );
    resultados.forEach((r, idx) => {
      if (r.ok) enviados++;
      else fallidos.push({ correo: tanda[idx].correo, motivo: r.motivo });
    });
    if (i + TANDA < opts.destinatarios.length) await esperar(400); // deja "respirar" el límite por segundo
  }

  return { enviados, fallidos };
}

// ---------- Recordatorio de entrada (a todos los inscritos) ----------
export type DestinatarioRecordatorio = { correo: string; nombre: string; checkinToken: string | null };

// Igual que enviarAnuncioLote (misma concurrencia/reintento ante el límite de
// Resend) pero cada quien recibe SU propio QR de entrada, no un mensaje
// genérico — para recordarle el evento a todos los ya inscritos.
export async function enviarRecordatoriosEntrada(opts: {
  destinatarios: DestinatarioRecordatorio[];
  eventoTitulo: string;
  fechaLugar: string; // ej. "Sábado 24 de octubre de 2026 · Campus Central UVG"
}): Promise<{ enviados: number; fallidos: { correo: string; motivo: string }[] }> {
  if (!API_KEY) {
    sinConfig();
    return {
      enviados: 0,
      fallidos: opts.destinatarios.map((d) => ({ correo: d.correo, motivo: "sin configurar" })),
    };
  }
  if (opts.destinatarios.length === 0) return { enviados: 0, fallidos: [] };

  const TEAM_LIST = await getCorreosEquipo();
  const asunto = `Recordatorio: tu entrada · ${opts.eventoTitulo}`;
  const html = (d: DestinatarioRecordatorio) =>
    layout(
      `¡Nos vemos pronto, ${esc(d.nombre.split(" ")[0])}!`,
      `<p style="font-size:14px;line-height:1.6">Te escribimos para recordarte el <strong>${esc(
        opts.eventoTitulo
      )}</strong> — ${esc(opts.fechaLugar)}.</p>
       ${
         d.checkinToken
           ? `<p style="font-size:14px;line-height:1.6;margin-top:16px"><strong>Tu entrada</strong> — muestra este código QR en la entrada del evento:</p>
              <p style="text-align:center;margin:12px 0"><img src="${qrUrl(
                d.checkinToken
              )}" alt="Código QR de tu entrada" width="220" height="220" style="border:6px solid #fff;border-radius:10px" /></p>
              <p style="text-align:center;font-size:13px"><a href="${entradaUrl(
                d.checkinToken
              )}" style="color:#159d68">Abrir mi entrada</a> (guárdala o toma una captura)</p>`
           : `<p style="font-size:14px;line-height:1.6;margin-top:16px">Si tienes dudas sobre tu inscripción, responde a este correo.</p>`
       }
       <p style="font-size:14px;line-height:1.6;margin-top:16px">¡Te esperamos! 🐍</p>`
    );

  let enviados = 0;
  const fallidos: { correo: string; motivo: string }[] = [];
  const TANDA = 5; // misma concurrencia conservadora que enviarAnuncioLote
  for (let i = 0; i < opts.destinatarios.length; i += TANDA) {
    const tanda = opts.destinatarios.slice(i, i + TANDA);
    const resultados = await Promise.all(
      tanda.map((d) => enviarConReintento(d.correo, html(d), { asunto, replyTo: TEAM_LIST[0] }))
    );
    resultados.forEach((r, idx) => {
      if (r.ok) enviados++;
      else fallidos.push({ correo: tanda[idx].correo, motivo: r.motivo });
    });
    if (i + TANDA < opts.destinatarios.length) await esperar(400);
  }

  return { enviados, fallidos };
}

// Una sola copia de resumen al equipo (no una por cada lote ni por cada
// destinatario), con el detalle de a quién se le envió y, si algo falló, por
// qué — así no hace falta revisar logs del servidor para saber qué pasó.
// Se llama una vez, cuando el navegador ya terminó de mandar todos los lotes.
export async function enviarResumenAnuncio(opts: {
  destinatarios: DestinatarioAnuncio[];
  fallidos: { correo: string; motivo: string }[];
  enviados: number;
  asunto: string;
  mensaje: string;
  eventoTitulo: string;
  remitenteEmail: string;
  adjunto?: Adjunto;
}) {
  const TEAM_LIST = await getCorreosEquipo();
  if (!TEAM_LIST.length) return;

  await enviar({
    to: TEAM_LIST,
    subject: `Anuncio enviado: ${opts.asunto}`,
    html: layout(
      "Se envió un anuncio",
      `${filas([
        ["Evento", opts.eventoTitulo],
        ["Enviado por", opts.remitenteEmail],
        ["Entregados", String(opts.enviados)],
        ["Fallidos", opts.fallidos.length ? String(opts.fallidos.length) : null],
        ["Adjunto", opts.adjunto?.filename || null],
      ])}
      <p style="font-size:13px;color:#666;margin-top:12px">Enviado a:</p>
      <p style="font-size:13px;line-height:1.7">${listaLegible(opts.destinatarios)}</p>
      ${
        opts.fallidos.length
          ? `<p style="font-size:13px;color:#c0392b;margin-top:10px">No se pudo entregar a:</p>
             <p style="font-size:13px;color:#c0392b;line-height:1.7">${esc(
               opts.fallidos.map((f) => `${f.correo} (${f.motivo})`).join(", ")
             )}</p>`
          : ""
      }
      <p style="font-size:13px;color:#666;margin-top:12px">Mensaje enviado:</p>
      ${parrafos(opts.mensaje)}`
    ),
  });
}
