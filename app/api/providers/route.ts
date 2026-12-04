/**
 * GET /api/providers — which providers are active and their status, for the
 * settings screen. Never returns key values. "connected" is only reported after
 * a real request to that provider succeeded in this server process.
 */
import { providerConfig, providersStatus } from "@/config/providers";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(providersStatus(process.env, providerConfig), {
    headers: { "Cache-Control": "no-store" },
  });
}
