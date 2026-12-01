import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "./auth";

// Úsalo al inicio de cualquier página o server action del panel admin.
// Si no hay sesión, redirige al login en vez de dejar pasar la petición.
// Una cuenta "ESCANEO" (solo escaneo) no ve nada del panel salvo Tomar
// asistencia: cualquier otra página la manda directo ahí, a menos que se
// pase permiteSoloEscaneo (la propia página de escaneo, y "Mi cuenta").
export async function requireAdminSession(opts?: { permiteSoloEscaneo?: boolean }) {
  const session = await getServerSession(authOptions);
  if (!session) {
    redirect("/admin/login");
  }
  const role = (session.user as { role?: string } | undefined)?.role;
  if (role === "ESCANEO" && !opts?.permiteSoloEscaneo) {
    redirect("/admin/dashboard/checkin");
  }
  return session;
}

// Solo para lo sensible (usuarios, ajustes de correo): exige rol ADMIN.
// Un EDITOR, VIEWER o ESCANEO con sesión válida se manda de vuelta al panel.
export async function requireAdminRole() {
  const session = await requireAdminSession();
  if ((session.user as { role?: string } | undefined)?.role !== "ADMIN") {
    redirect("/admin/dashboard");
  }
  return session;
}

// Para cualquier acción que cambie datos "de contenido" (eventos, galería,
// ponentes, inscritos, contacto, ajustes...): admite ADMIN y EDITOR, pero no
// VIEWER (solo lectura) ni ESCANEO (solo escaneo). Úsalo en vez de
// requireAdminSession() en toda acción de ese tipo que escriba en la base.
export async function requireEditorSession() {
  const session = await requireAdminSession();
  const role = (session.user as { role?: string } | undefined)?.role;
  if (role === "VIEWER" || role === "ESCANEO") {
    redirect("/admin/dashboard?msg=solo_lectura");
  }
  return session;
}

// Para marcar asistencia en los puestos de escaneo (entrada, proyectos,
// coffee, almuerzo, tarde): admite ADMIN, EDITOR y ESCANEO, pero no VIEWER.
export async function requireScanSession() {
  const session = await requireAdminSession({ permiteSoloEscaneo: true });
  if ((session.user as { role?: string } | undefined)?.role === "VIEWER") {
    redirect("/admin/dashboard?msg=solo_lectura");
  }
  return session;
}

// A qué eventos (ids) tiene acceso esta cuenta — Inscritos, Ponentes,
// Voluntarios, Galería, check-in y editar/publicar ese evento. `null`
// significa sin restricción (ve y trabaja todos los eventos): así empieza
// cualquier cuenta a la que nunca se le haya marcado nada, y así es siempre
// para ADMIN, sin importar lo que tenga guardado en la base.
export function eventosPermitidos(session: { user?: unknown } | null | undefined): string[] | null {
  const user = session?.user as { role?: string; eventosPermitidos?: string[] } | undefined;
  if (!user || user.role === "ADMIN") return null;
  const propios = user.eventosPermitidos || [];
  return propios.length ? propios : null;
}

// true si esta cuenta puede ver/trabajar ese evento (o no tiene restricción).
export function puedeVerEvento(session: { user?: unknown } | null | undefined, eventId: string): boolean {
  const permitidos = eventosPermitidos(session);
  return permitidos === null || permitidos.includes(eventId);
}

// Para toda acción que escriba sobre datos de UN evento en concreto
// (editar/publicar ese evento, su galería, sus inscritos, ponentes o
// voluntarios): además del rol, exige que la cuenta tenga acceso a ESE
// evento. Redirige con un aviso si no lo tiene — no lanza un error crudo,
// para que quede consistente con el resto de acciones del panel.
export function requireEventoPermitido(
  session: { user?: unknown } | null | undefined,
  eventId: string,
  redirigirA = "/admin/dashboard?msg=sin_acceso_evento"
) {
  if (!puedeVerEvento(session, eventId)) {
    redirect(redirigirA);
  }
}
