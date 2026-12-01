import { prisma } from "./prisma";
import { eventosPermitidos } from "./require-admin";

export type EventoOpcion = { id: string; slug: string; title: string };

// Arma la lista de eventos que esta cuenta puede ver/trabajar y resuelve cuál
// queda elegido — respetando ?evento=, el evento activo, y la restricción de
// eventosPermitidos (ver lib/require-admin.ts). La usan todas las páginas con
// selector de evento (Inscritos, Ponentes, Voluntarios, Galería, Check-in):
// un solo lugar para esta lógica, en vez de repetirla (y poder equivocarse)
// en cada página.
export async function resolverEventoSeleccionado(opts: {
  session: { user?: unknown } | null | undefined;
  eventoSolicitado?: string; // searchParams?.evento
  eventoActivoId?: string;
}): Promise<{
  eventos: EventoOpcion[]; // para <SelectorEvento> — ya filtrados si hay restricción
  eventoSel: string; // id de un evento, o "todos" (solo posible sin restricción)
  restringido: boolean;
  sinAcceso: boolean; // restringido, pero ninguno de sus eventos permitidos existe ya
}> {
  const todos = await prisma.event.findMany({
    orderBy: { date: "desc" },
    select: { id: true, slug: true, title: true },
  });
  const misEventos = eventosPermitidos(opts.session);
  const eventos = misEventos ? todos.filter((e) => misEventos.includes(e.id)) : todos;

  if (misEventos && eventos.length === 0) {
    return { eventos: [], eventoSel: "todos", restringido: true, sinAcceso: true };
  }

  let eventoSel = opts.eventoSolicitado ?? opts.eventoActivoId ?? "todos";
  if (misEventos) {
    // Una cuenta restringida no puede quedar en "todos" ni en un evento que
    // no sea suyo, sin importar lo que venga en la URL.
    const elegidoValido = eventoSel !== "todos" && eventos.some((e) => e.id === eventoSel);
    if (!elegidoValido) {
      const activoEsSuyo = opts.eventoActivoId && eventos.some((e) => e.id === opts.eventoActivoId);
      eventoSel = activoEsSuyo ? opts.eventoActivoId! : eventos[0].id;
    }
  }

  return { eventos, eventoSel, restringido: misEventos !== null, sinAcceso: false };
}
