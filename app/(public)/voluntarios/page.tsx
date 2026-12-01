import type { Metadata } from "next";
import { getEventoActivo } from "@/lib/settings";

export { default } from "../page";
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const evento = await getEventoActivo();
  const nombreEvento = evento?.title ?? "nuestro próximo evento";
  return {
    title: `Sé voluntario(a) · ${nombreEvento}`,
    description: `Postúlate como voluntario(a) para ${nombreEvento} de la Comunidad Python Guatemala: disponibilidad y área en la que quieres ayudar.`,
  };
}
