"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { getStore } from "@netlify/blobs";
import { prisma } from "@/lib/prisma";
import { fechaDesdeInput } from "@/lib/fecha";
import { requireAdminSession, requireAdminRole, requireEditorSession } from "@/lib/require-admin";
import { TIPOS_ESCANEO } from "@/lib/scan";
import {
  invalidarSettingsCache,
  SETTING_TEAM_EMAIL,
  SETTING_EMAIL_BCC,
  SETTING_EVENTO_ACTIVO,
  getEventoActivoSlug,
} from "@/lib/settings";

const GALLERY_STORE = "gallery";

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

export async function crearEvento(formData: FormData) {
  await requireEditorSession();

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

// Edita un evento existente (título, slug, fecha, lugar, descripción, estado).
export async function editarEvento(id: string, formData: FormData) {
  await requireEditorSession();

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
      data: { title, slug, date: fechaDesdeInput(date), location, description, published },
    });
  } catch (e: any) {
    if (e?.code === "P2002") redirect("/admin/dashboard/eventos?msg=slug");
    throw e;
  }

  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/eventos");
  revalidatePath(`/eventos/${slug}`);
  if (antes && antes.slug !== slug) revalidatePath(`/eventos/${antes.slug}`);
  revalidatePath("/");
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
  await requireEditorSession();
  const e = await prisma.event.update({ where: { id: eventId }, data: { published } });
  revalidatePath("/admin/dashboard/eventos");
  revalidatePath("/eventos");
  revalidatePath(`/eventos/${e.slug}`);
  revalidatePath("/");
}

export async function crearAlbum(formData: FormData) {
  await requireEditorSession();

  const eventId = String(formData.get("eventId") || "");
  const title = String(formData.get("title") || "");
  const description = String(formData.get("description") || "");

  if (!eventId || !title) return;

  await prisma.album.create({ data: { eventId, title, description } });

  revalidatePath("/admin/dashboard/galeria");
  revalidatePath("/eventos");
}

export async function agregarFoto(formData: FormData) {
  await requireEditorSession();

  const albumId = String(formData.get("albumId") || "");
  const url = String(formData.get("url") || "").trim();
  const caption = String(formData.get("caption") || "");

  // Solo http(s) o rutas del propio sitio: nada de javascript:/data: etc.
  if (!albumId || !/^(https?:\/\/|\/)/i.test(url)) return;

  await prisma.galleryImage.create({ data: { albumId, url, caption } });

  revalidatePath("/admin/dashboard/galeria");
  revalidatePath("/eventos");
}

export async function eliminarFoto(imageId: string) {
  await requireEditorSession();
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
  await requireEditorSession();
  await prisma.speakerSubmission.update({
    where: { id: submissionId },
    data: { status },
  });
  revalidatePath("/admin/dashboard/ponentes");
}

// Cambia a mano la modalidad de una postulación (algunas personas se
// confunden al llenar el formulario y piden el cambio después).
export async function actualizarModalidadPonente(
  submissionId: string,
  modalidad: "CHARLA" | "TALLER" | "PROYECTO"
) {
  await requireEditorSession();
  await prisma.speakerSubmission.update({
    where: { id: submissionId },
    data: { modalidad },
  });
  revalidatePath("/admin/dashboard/ponentes");
}

// Marca si ya se le escribió a la persona sobre su propuesta.
export async function actualizarContactadoPonente(submissionId: string, contactado: boolean) {
  await requireEditorSession();
  await prisma.speakerSubmission.update({
    where: { id: submissionId },
    data: { contactado },
  });
  revalidatePath("/admin/dashboard/ponentes");
}

// ---- Cupos de los formularios públicos, por evento (solo ADMIN) ----
export async function guardarCupos(formData: FormData) {
  await requireAdminRole();
  const eventId = String(formData.get("eventId") || "");
  if (!eventId) redirect("/admin/dashboard/cupos");
  const flag = (name: string) => formData.get(name) === "on";
  const texto = (name: string) => String(formData.get(name) || "").trim();

  await prisma.event.update({
    where: { id: eventId },
    data: {
      inscripcionAbierta: flag("inscripcionAbierta"),
      inscripcionMensaje: texto("inscripcionMensaje"),
      charlaAbierta: flag("charlaAbierta"),
      tallerAbierta: flag("tallerAbierta"),
      proyectoAbierta: flag("proyectoAbierta"),
      modalidadMensaje: texto("modalidadMensaje"),
    },
  });
  // "layout" invalida de una vez todas las páginas públicas que comparten el
  // layout donde vive el modal (home, eventos, etc.), no solo "/".
  revalidatePath("/", "layout");
  redirect(`/admin/dashboard/cupos?msg=ok&evento=${eventId}`);
}

// Mueve una foto una posición arriba o abajo dentro de su álbum.
export async function moverFoto(id: string, dir: "arriba" | "abajo") {
  await requireEditorSession();
  const foto = await prisma.galleryImage.findUnique({ where: { id } });
  if (!foto) return;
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
  await requireEditorSession();
  await prisma.attendeeRegistration.delete({ where: { id } });
  revalidatePath("/admin/dashboard/inscritos");
}

// Marca / desmarca la asistencia de una persona a mano.
export async function toggleCheckin(id: string) {
  const session = await requireEditorSession();
  const reg = await prisma.attendeeRegistration.findUnique({ where: { id } });
  if (!reg) return;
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
  await requireEditorSession();
  await prisma.speakerSubmission.delete({ where: { id } });
  revalidatePath("/admin/dashboard/ponentes");
}

export async function eliminarVoluntario(id: string) {
  await requireEditorSession();
  await prisma.volunteerApplication.delete({ where: { id } });
  revalidatePath("/admin/dashboard/voluntarios");
}

// Los anuncios masivos (solo ADMIN) ya no son una server action: el envío
// real se hace en tandas desde /api/admin/anuncios, llamado directo por
// AnuncioForm (cliente) — así una lista de cientos de personas no tiene que
// caber en una sola función serverless. Ver app/api/admin/anuncios/route.ts.
