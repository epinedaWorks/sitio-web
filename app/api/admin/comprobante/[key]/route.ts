import { getStore } from "@netlify/blobs";
import { requireAdminRole } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

const TIPOS_OK = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

// Sirve un comprobante de pago subido por un inscrito — a diferencia de las
// fotos de galería (/api/img, públicas), esto exige sesión ADMIN: son datos
// bancarios/personales, no contenido para mostrar en el sitio.
export async function GET(_req: Request, { params }: { params: { key: string } }) {
  await requireAdminRole();

  try {
    const store = getStore({ name: "comprobantes", consistency: "strong" });
    const res = await store.getWithMetadata(params.key, { type: "arrayBuffer" });
    if (!res) return new Response("Comprobante no encontrado", { status: 404 });

    const tipo = String(res.metadata?.type || "");
    const contentType = TIPOS_OK.has(tipo) ? tipo : "application/octet-stream";

    return new Response(res.data, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Almacenamiento no disponible", { status: 500 });
  }
}
