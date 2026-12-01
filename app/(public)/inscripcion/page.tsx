import type { Metadata } from "next";
import { getEventoActivo } from "@/lib/settings";
import { soloFecha } from "@/lib/fecha";

export { default } from "../page";
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const evento = await getEventoActivo();
  if (!evento) return { title: "Inscríbete", description: "Inscripción a nuestro próximo evento." };
  return {
    title: `Inscríbete a ${evento.title}`,
    description: `Formulario de inscripción como asistente a ${evento.title} · ${soloFecha(evento.date, "full")} · ${evento.location}.`,
  };
}
