"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { getStore } from "@netlify/blobs";
import { prisma } from "@/lib/prisma";
import { fechaDesdeInput, finDiaDesdeInput, soloFecha } from "@/lib/fecha";
import { sendEstadoPagoEmail } from "@/lib/email";
import {
  requireAdminSession,
  requireAdminRole,
  requireEditorSession,
  requireEventoPermitido,
  eventosPermitidos,
  puedeVerEvento,
} from "@/lib/require-admin";
import { TIPOS_ESCANEO, TIPOS_ESCANEO_OPCIONALES } from "@/lib/scan";
import {
  invalidarSettingsCache,
  SETTING_TEAM_EMAIL,
  SETTING_EMAIL_BCC,
  SETTING_EVENTO_ACTIVO,
  getEventoActivoSlug,
} from "@/lib/settings";

const GALLERY_STORE = "gallery";

// Filtro extra para scoping por evento en un where de Prisma (findMany,
// updateMany, deleteMany): {} si la cuenta no tiene restricción, o
// { eventId: { in: [...] } } si está limitada a ciertos eventos (ver
// eventosPermitidos en lib/require-admin.ts). Así una acción sobre un
// registro de un evento que no le corresponde no encuentra nada que tocar,
// en vez de tener que acordarse de chequear el permiso a mano en cada una.
function filtroEventoPermitido(session: { user?: unknown } | null | undefined) {
  const permitidos = eventosPermitidos(session);
  return permitidos ? { eventId: { in: permitidos } } : {};
}

// ---- Usuarios del panel (solo ADMIN) ----
export async function crearUsuario(formData: FormData) {
  await requireAdminRole();
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const roleRaw = String(formData.get("role") || "EDITOR");
  const role =
    roleRaw === "ADMIN" ? "ADMIN" : roleRaw === "VIEWER" ? "VIEWER" : roleRaw === "ESCANEO" ? "ESCANEO" : "EDITOR";

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    redirect("/admin/dashboard/usuarios?msg=datos");
  }
  const existe = await prisma.adminUser.findUnique({ where: { email } });
  if (existe) redirect("/admin/dashboard/usuarios?msg=repetido");

  await prisma.adminUser.create({
    data: { name, email, role, passwordHash: await bcrypt.hash(password, 10) },
  });
  redirect("/admin/dashboard/usuarios?msg=creado");
}

export async function eliminarUsuario(id: string) {
  const session = await requireAdminRole();
  const yo = (session.user as { email?: string } | undefined)?.email;
  const objetivo = await prisma.adminUser.findUnique({ where: { id } });
  if (!objetivo) return;
  if (objetivo.email === yo) redirect("/admin/dashboard/usuarios?msg=propio");

  const total = await prisma.adminUser.count();
  if (total <= 1) redirect("/admin/dashboard/usuarios?msg=ultimo");

  await prisma.adminUser.delete({ where: { id } });
  redirect("/admin/dashboard/usuarios?msg=eliminado");
}

// Cambia el rol de un usuario que ya existe. No se puede cambiar el rol
// propio (para no encerrarse a uno mismo por accidente) ni quitarle ADMIN
// al último administrador que queda.
export async function actualizarRolUsuario(id: string, role: "ADMIN" | "EDITOR" | "VIEWER" | "ESCANEO") {
  const session = await requireAdminRole();
  const yo = (session.user as { email?: string } | undefined)?.email;
  const objetivo = await prisma.adminUser.findUnique({ where: { id } });
  if (!objetivo) return;
  if (objetivo.email === yo) redirect("/admin/dashboard/usuarios?msg=propiorol");

  if (objetivo.role === "ADMIN" && role !== "ADMIN") {
    const totalAdmins = await prisma.adminUser.count({ where: { role: "ADMIN" } });
    if (totalAdmins <= 1) redirect("/admin/dashboard/usuarios?msg=ultimoadmin");
  }

  await prisma.adminUser.update({ where: { id }, data: { role } });
  revalidatePath("/admin/dashboard/usuarios");
}

// Qué puestos de escaneo (entrada, proyectos, coffee, almuerzo) puede
// trabajar este usuario el día del evento. Solo aplica de verdad a EDITOR:
// ADMIN siempre puede todo y VIEWER nunca puede, sin importar esta lista.
export async function actualizarScanTiposUsuario(id: string, scanTipos: string[]) {
  await requireAdminRole();
  const validos = scanTipos.filter((t) => (TIPOS_ESCANEO as readonly string[]).includes(t));
  await prisma.adminUser.update({ where: { id }, data: { scanTipos: validos } });
  revalidatePath("/admin/dashboard/usuarios");
}

// A qué eventos queda limitado este usuario (Inscritos, Ponentes,
// Voluntarios, Galería, check-in, editar/publicar). Vacío = sin restricción.
export async function actualizarEventosPermitidosUsuario(id: string, eventIds: string[]) {
  await requireAdminRole();
  const existentes = await prisma.event.findMany({ where: { id: { in: eventIds } }, select: { id: true } });
  const validos = existentes.map((e) => e.id);
  await prisma.adminUser.update({ where: { id }, data: { eventosPermitidos: validos } });
  revalidatePath("/admin/dashboard/usuarios");
}

// Guarda los correos del equipo y la copia oculta (solo ADMIN).
export async function guardarAjustes(formData: FormData) {
  await requireAdminRole();
  const normaliza = (s: string) =>
    s
      .split(/[,\n;]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .join(", ");
  const team = normaliza(String(formData.get("teamEmail") || ""));
  const bcc = normaliza(String(formData.get("emailBcc") || ""));
  await prisma.$transaction([
    prisma.setting.upsert({
      where: { key: SETTING_TEAM_EMAIL },
      create: { key: SETTING_TEAM_EMAIL, value: team },
      update: { value: team },
    }),
    prisma.setting.upsert({
      where: { key: SETTING_EMAIL_BCC },
      create: { key: SETTING_EMAIL_BCC, value: bcc },
      update: { value: bcc },
    }),
  ]);
  invalidarSettingsCache();
  redirect("/admin/dashboard/ajustes?msg=ok");
}

// Cambia la contraseña del usuario admin que tiene la sesión activa.
export async function cambiarPassword(formData: FormData) {
  const session = await requireAdminSession({ permiteSoloEscaneo: true });
  const email = session.user?.email;
  if (!email) redirect("/admin/login");

  const actual = String(formData.get("actual") || "");
  const nueva = String(formData.get("nueva") || "");
  const confirmar = String(formData.get("confirmar") || "");

  if (nueva.length < 8) redirect("/admin/dashboard/cuenta?msg=corta");
  if (nueva !== confirmar) redirect("/admin/dashboard/cuenta?msg=nocoincide");

  const user = await prisma.adminUser.findUnique({ where: { email: email! } });
  if (!user) redirect("/admin/dashboard/cuenta?msg=error");

  const ok = await bcrypt.compare(actual, user!.passwordHash);
  if (!ok) redirect("/admin/dashboard/cuenta?msg=malactual");

  await prisma.adminUser.update({
    where: { email: email! },
    data: { passwordHash: await bcrypt.hash(nueva, 10) },
  });
  redirect("/admin/dashboard/cuenta?msg=ok");
}

// Los cupos (inscripción + cada modalidad de ponentes) viven en el mismo
// formulario de crear/editar evento — no tiene sentido manejarlos aparte de
// los demás datos del evento. Un checkbox sin marcar no manda nada en el
// FormData, así que su ausencia en "crear" (donde todo empieza marcado)
// significa "cerrado" igual que en "editar".
function datosCupos(formData: FormData) {
  return {
    inscripcionAbierta: formData.get("inscripcionAbierta") === "on",
    inscripcionMensaje: String(formData.get("inscripcionMensaje") || "").trim(),
    charlaAbierta: formData.get("charlaAbierta") === "on",
    tallerAbierta: formData.get("tallerAbierta") === "on",
    proyectoAbierta: formData.get("proyectoAbierta") === "on",
    modalidadMensaje: String(formData.get("modalidadMensaje") || "").trim(),
    // "entrada" siempre va, sin checkbox propio; los demás son los que
    // queden marcados (ver TIPOS_ESCANEO_OPCIONALES en lib/scan.ts).
    puestosHabilitados: [
      "entrada",
      ...TIPOS_ESCANEO_OPCIONALES.filter((t) => formData.get(`puesto_${t}`) === "on"),
    ],
  };
}

// Inscripción con costo (ej. Pyvivio, ver Event.requierePago) — igual que
// los cupos, vive en el mismo formulario de crear/editar evento en vez de
// en una pantalla aparte: es contenido editable del evento, no código.
function datosPago(formData: FormData) {
  const requierePago = formData.get("requierePago") === "on";
  const precioQ = String(formData.get("precioQ") || "").trim();
  const precioParqueoQ = String(formData.get("precioParqueoQ") || "").trim();
  const fechaLimitePago = String(formData.get("fechaLimitePago") || "").trim();
  return {
    requierePago,
    precioQ: requierePago && precioQ ? Number(precioQ) : null,
    precioParqueoQ: requierePago && precioParqueoQ ? Number(precioParqueoQ) : null,
    precioDescripcion: requierePago ? String(formData.get("precioDescripcion") || "").trim() || null : null,
    banco: requierePago ? String(formData.get("banco") || "").trim() || null : null,
    tipoCuenta: requierePago ? String(formData.get("tipoCuenta") || "").trim() || null : null,
    numeroCuenta: requierePago ? String(formData.get("numeroCuenta") || "").trim() || null : null,
    titularCuenta: requierePago ? String(formData.get("titularCuenta") || "").trim() || null : null,
    datosPago: requierePago ? String(formData.get("datosPago") || "").trim() || null : null,
    fechaLimitePago: requierePago && fechaLimitePago ? finDiaDesdeInput(fechaLimitePago) : null,
    notasAdicionales: requierePago ? String(formData.get("notasAdicionales") || "").trim() || null : null,
  };
}

export async function crearEvento(formData: FormData) {
  const session = await requireEditorSession();
  // Una cuenta limitada a ciertos eventos no crea eventos nuevos: no
  // tendría sentido crear uno al que después no puede ni entrar.
  if (eventosPermitidos(session) !== null) redirect("/admin/dashboard?msg=sin_acceso_evento");

  const title = String(formData.get("title") || "").trim();
  const slug = String(formData.get("slug") || "").trim();
  const date = String(formData.get("date") || "");
  const location = String(formData.get("location") || "").trim();
  const description = String(formData.get("description") || "").trim();

  if (!title || !slug || !date) redirect("/admin/dashboard/eventos?msg=faltan");

  try {
    await prisma.event.create({
      data: {
        title,
        slug,
        date: fechaDesdeInput(date),
        location,
        description,
        published: formData.get("published") === "on",
        ...datosCupos(formData),
        ...datosPago(formData),
      },
    });
  } catch (e: any) {
    if (e?.code === "P2002") redirect("/admin/dashboard/eventos?msg=slug");
    throw e;
  }

  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/eventos");
  revalidatePath("/");
  redirect("/admin/dashboard/eventos?msg=creado");
}

// Edita un evento existente: título, slug, fecha, lugar, descripción, estado
// de publicación y sus cupos — todo junto, en un solo lugar.
export async function editarEvento(id: string, formData: FormData) {
  const session = await requireEditorSession();
  requireEventoPermitido(session, id);

  const title = String(formData.get("title") || "").trim();
  const slug = String(formData.get("slug") || "").trim();
  const date = String(formData.get("date") || "");
  const location = String(formData.get("location") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const published = formData.get("published") === "on";

  if (!title || !slug || !date) redirect("/admin/dashboard/eventos?msg=faltan");

  const antes = await prisma.event.findUnique({ where: { id }, select: { slug: true } });

  try {
    await prisma.event.update({
      where: { id },
      data: {
        title,
        slug,
        date: fechaDesdeInput(date),
        location,
        description,
        published,
        ...datosCupos(formData),
        ...datosPago(formData),
      },
    });
  } catch (e: any) {
    if (e?.code === "P2002") redirect("/admin/dashboard/eventos?msg=slug");
    throw e;
  }

  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/eventos");
  revalidatePath(`/eventos/${slug}`);
  if (antes && antes.slug !== slug) revalidatePath(`/eventos/${antes.slug}`);
  revalidatePath("/", "layout");
  redirect("/admin/dashboard/eventos?msg=guardado");
}

// Marca un evento como el que reciben los formularios públicos, la portada
// y el check-in (solo puede haber uno activo a la vez). Cambia TODO lo que
// depende de "el evento actual" de una sola vez, así que solo ADMIN puede
// tocarlo (no EDITOR ni VIEWER).
export async function marcarEventoActivo(formData: FormData) {
  await requireAdminRole();
  const eventId = String(formData.get("eventId") || "");
  if (!eventId) redirect("/admin/dashboard/eventos");
  const e = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { slug: true } });
  await prisma.setting.upsert({
    where: { key: SETTING_EVENTO_ACTIVO },
    create: { key: SETTING_EVENTO_ACTIVO, value: e.slug },
    update: { value: e.slug },
  });
  invalidarSettingsCache();
  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/", "layout");
  redirect("/admin/dashboard/eventos?msg=activo");
}

// Borra un evento (solo ADMIN) — pensado para limpiar duplicados creados por
// error, como "lo creé y no aparece" cuando en realidad se guardó dos veces.
// No deja borrar el evento activo (es al que apunta todo el sitio en este
// momento) ni uno que ya tenga inscritos, ponentes, voluntarios o álbumes:
// para esos casos lo correcto es despublicarlo, no borrar datos reales.
export async function eliminarEvento(eventId: string) {
  await requireAdminRole();
  const evento = await prisma.event.findUnique({ where: { id: eventId } });
  if (!evento) redirect("/admin/dashboard/eventos");

  const activoSlug = await getEventoActivoSlug();
  if (evento.slug === activoSlug) redirect("/admin/dashboard/eventos?msg=noborraractivo");

  const [inscritos, ponentes, voluntarios, albumes] = await Promise.all([
    prisma.attendeeRegistration.count({ where: { eventId } }),
    prisma.speakerSubmission.count({ where: { eventId } }),
    prisma.volunteerApplication.count({ where: { eventId } }),
    prisma.album.count({ where: { eventId } }),
  ]);
  if (inscritos + ponentes + voluntarios + albumes > 0) {
    redirect("/admin/dashboard/eventos?msg=noborrarcondatos");
  }

  await prisma.event.delete({ where: { id: eventId } });
  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/eventos");
  revalidatePath("/");
  redirect("/admin/dashboard/eventos?msg=eventoborrado");
}

export async function togglePublicado(eventId: string, published: boolean) {
  const session = await requireEditorSession();
  requireEventoPermitido(session, eventId);
  const e = await prisma.event.update({ where: { id: eventId }, data: { published } });
  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/eventos");
  revalidatePath(`/eventos/${e.slug}`);
  revalidatePath("/");
}

export async function crearAlbum(formData: FormData) {
  const session = await requireEditorSession();

  const eventId = String(formData.get("eventId") || "");
  const title = String(formData.get("title") || "");
  const description = String(formData.get("description") || "");

  if (!eventId || !title) return;
  if (!puedeVerEvento(session, eventId)) return;

  await prisma.album.create({ data: { eventId, title, description } });

  revalidatePath("/admin/dashboard/galeria");
  revalidatePath("/eventos");
}

export async function agregarFoto(formData: FormData) {
  const session = await requireEditorSession();

  const albumId = String(formData.get("albumId") || "");
  const url = String(formData.get("url") || "").trim();
  const caption = String(formData.get("caption") || "");

  // Solo http(s) o rutas del propio sitio: nada de javascript:/data: etc.
  if (!albumId || !/^(https?:\/\/|\/)/i.test(url)) return;

  const album = await prisma.album.findUnique({ where: { id: albumId }, select: { eventId: true } });
  if (!album || !puedeVerEvento(session, album.eventId)) return;

  await prisma.galleryImage.create({ data: { albumId, url, caption } });

  revalidatePath("/admin/dashboard/galeria");
  revalidatePath("/eventos");
}

export async function eliminarFoto(imageId: string) {
  const session = await requireEditorSession();
  const antes = await prisma.galleryImage.findUnique({
    where: { id: imageId },
    select: { album: { select: { eventId: true } } },
  });
  if (!antes || !puedeVerEvento(session, antes.album.eventId)) return;

  const img = await prisma.galleryImage.delete({ where: { id: imageId } });
  // Si la foto era un archivo subido, borra también el blob.
  const m = img.url.match(/^\/api\/img\/(.+)$/);
  if (m) {
    try {
      await getStore({ name: GALLERY_STORE, consistency: "strong" }).delete(m[1]);
    } catch {
      /* si el almacenamiento no está disponible, al menos la fila ya se borró */
    }
  }
  revalidatePath("/admin/dashboard/galeria");
  revalidatePath("/");
  revalidatePath("/eventos");
}

export async function actualizarEstadoPonente(
  submissionId: string,
  status: "PENDIENTE" | "ACEPTADA" | "RECHAZADA"
) {
  const session = await requireEditorSession();
  const resultado = await prisma.speakerSubmission.updateMany({
    where: { id: submissionId, ...filtroEventoPermitido(session) },
    data: { status },
  });
  if (resultado.count === 0) return;
  revalidatePath("/admin/dashboard/ponentes");
}

// Cambia a mano la modalidad de una postulación (algunas personas se
// confunden al llenar el formulario y piden el cambio después).
export async function actualizarModalidadPonente(
  submissionId: string,
  modalidad: "CHARLA" | "TALLER" | "PROYECTO"
) {
  const session = await requireEditorSession();
  const resultado = await prisma.speakerSubmission.updateMany({
    where: { id: submissionId, ...filtroEventoPermitido(session) },
    data: { modalidad },
  });
  if (resultado.count === 0) return;
  revalidatePath("/admin/dashboard/ponentes");
}

// Marca si ya se le escribió a la persona sobre su propuesta.
export async function actualizarContactadoPonente(submissionId: string, contactado: boolean) {
  const session = await requireEditorSession();
  const resultado = await prisma.speakerSubmission.updateMany({
    where: { id: submissionId, ...filtroEventoPermitido(session) },
    data: { contactado },
  });
  if (resultado.count === 0) return;
  revalidatePath("/admin/dashboard/ponentes");
}

// Mueve una foto una posición arriba o abajo dentro de su álbum.
export async function moverFoto(id: string, dir: "arriba" | "abajo") {
  const session = await requireEditorSession();
  const foto = await prisma.galleryImage.findUnique({
    where: { id },
    include: { album: { select: { eventId: true } } },
  });
  if (!foto) return;
  if (!puedeVerEvento(session, foto.album.eventId)) return;
  const vecino = await prisma.galleryImage.findFirst({
    where: {
      albumId: foto.albumId,
      order: dir === "arriba" ? { lt: foto.order } : { gt: foto.order },
    },
    orderBy: { order: dir === "arriba" ? "desc" : "asc" },
  });
  if (!vecino) return;
  await prisma.$transaction([
    prisma.galleryImage.update({ where: { id: foto.id }, data: { order: vecino.order } }),
    prisma.galleryImage.update({ where: { id: vecino.id }, data: { order: foto.order } }),
  ]);
  revalidatePath("/admin/dashboard/galeria");
  revalidatePath("/");
}

export async function eliminarInscrito(id: string) {
  const session = await requireEditorSession();
  const resultado = await prisma.attendeeRegistration.deleteMany({
    where: { id, ...filtroEventoPermitido(session) },
  });
  if (resultado.count === 0) return;
  revalidatePath("/admin/dashboard/inscritos");
}

// Marca / desmarca la asistencia de una persona a mano.
export async function toggleCheckin(id: string) {
  const session = await requireEditorSession();
  const reg = await prisma.attendeeRegistration.findUnique({ where: { id } });
  if (!reg) return;
  if (!puedeVerEvento(session, reg.eventId)) return;
  await prisma.attendeeRegistration.update({
    where: { id },
    data: reg.checkedInAt
      ? { checkedInAt: null, checkedInBy: null }
      : {
          checkedInAt: new Date(),
          checkedInBy: (session.user as { email?: string } | undefined)?.email ?? null,
        },
  });
  revalidatePath("/admin/dashboard/inscritos");
  revalidatePath("/admin/dashboard/checkin");
}

// Verifica o rechaza el pago (o la beca) de una inscripción con costo (ver
// Event.requierePago) — solo ADMIN, nunca EDITOR/VIEWER/ESCANEO (es dinero
// real de la comunidad). Manda el correo final con el QR de entrada solo si
// queda verificado/aprobado.
export async function actualizarEstadoPagoInscrito(id: string, estado: "verificado" | "rechazado") {
  await requireAdminRole();
  const reg = await prisma.attendeeRegistration.update({
    where: { id },
    data: { estadoPago: estado },
    include: { event: true },
  });

  await sendEstadoPagoEmail({
    nombre: reg.nombre,
    correo: reg.correo,
    eventoTitulo: reg.event.title,
    fechaLugar: `${soloFecha(reg.event.date, "full")} · ${reg.event.location}`,
    quiereBeca: reg.quiereBeca,
    estado,
    checkinToken: estado === "verificado" ? reg.checkinToken : null,
    notasAdicionales: reg.event.notasAdicionales,
  });

  revalidatePath("/admin/dashboard/pagos");
}

export async function eliminarContacto(id: string) {
  await requireEditorSession();
  await prisma.contactMessage.delete({ where: { id } });
  revalidatePath("/admin/dashboard/contacto");
}

export async function marcarContacto(id: string, atendido: boolean) {
  await requireEditorSession();
  await prisma.contactMessage.update({ where: { id }, data: { atendido } });
  revalidatePath("/admin/dashboard/contacto");
}

export async function eliminarPonente(id: string) {
  const session = await requireEditorSession();
  const resultado = await prisma.speakerSubmission.deleteMany({
    where: { id, ...filtroEventoPermitido(session) },
  });
  if (resultado.count === 0) return;
  revalidatePath("/admin/dashboard/ponentes");
}

export async function eliminarVoluntario(id: string) {
  const session = await requireEditorSession();
  const resultado = await prisma.volunteerApplication.deleteMany({
    where: { id, ...filtroEventoPermitido(session) },
  });
  if (resultado.count === 0) return;
  revalidatePath("/admin/dashboard/voluntarios");
}

// Los anuncios masivos (solo ADMIN) ya no son una server action: el envío
// real se hace en tandas desde /api/admin/anuncios, llamado directo por
// AnuncioForm (cliente) — así una lista de cientos de personas no tiene que
// caber en una sola función serverless. Ver app/api/admin/anuncios/route.ts.
