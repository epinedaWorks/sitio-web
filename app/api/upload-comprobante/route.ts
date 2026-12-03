import { randomUUID } from "crypto";
import { getStore } from "@netlify/blobs";
import { prisma } from "@/lib/prisma";

// Sube UN comprobante de transferencia (imagen o PDF) para una inscripción
// con costo (ver Event.requierePago) — a diferencia de la galería, esta ruta
// es pública (sin sesión): cualquiera que se está inscribiendo puede llamarla.
// Por eso el almacén es uno aparte ("comprobantes", nunca "gallery") y SOLO
// se sirve de vuelta por /api/admin/comprobante/[key], que exige sesión
// ADMIN — un comprobante de pago no es una foto pública.
const EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const eventId = String(form?.get("eventId") || "");
  const file = form?.get("comprobante");

  if (!eventId || !(file instanceof File) || file.size === 0) {
    return Response.json({ error: "Falta el evento o el archivo" }, { status: 400 });
  }
  if (!EXT[file.type]) {
    return Response.json({ error: "Formato no permitido. Usa JPG, PNG, WebP o PDF." }, { status: 400 });
  }
  // Netlify corta la petición antes de llegar aquí si pesa más de unos pocos
  // MB (el cliente ya comprime imágenes para quedar bien debajo de esto —
  // ver FormularioPago.tsx — así que en la práctica esto solo frena un PDF
  // grande o una llamada directa a la API).
  if (file.size > 4 * 1024 * 1024) {
    return Response.json({ error: "El archivo supera 4 MB" }, { status: 413 });
  }

  // Solo se aceptan comprobantes para un evento que de verdad cobra entrada
  // — así esta ruta pública no se vuelve un hospedaje de archivos genérico.
  const evento = await prisma.event.findUnique({ where: { id: eventId }, select: { requierePago: true } });
  if (!evento?.requierePago) {
    return Response.json({ error: "Este evento no requiere comprobante de pago" }, { status: 400 });
  }

  try {
    const key = randomUUID() + EXT[file.type];
    const store = getStore({ name: "comprobantes", consistency: "strong" });
    await store.set(key, await file.arrayBuffer(), {
      metadata: { type: file.type, name: file.name },
    });
    return Response.json({ ok: true, key });
  } catch (e) {
    console.error("[upload-comprobante]", e);
    return Response.json({ error: "No se pudo guardar el archivo (almacenamiento no disponible)" }, { status: 500 });
  }
}
