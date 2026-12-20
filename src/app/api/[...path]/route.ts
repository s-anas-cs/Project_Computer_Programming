// Catch-all API route for the hosted preview. It forwards every /api/* request to the same
// function set that mirrors Backend/Program.cs (see src/server/eventra.ts).
import { handleApi } from "@/server/eventra";

export const dynamic = "force-dynamic";

async function respond(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const url = new URL(request.url);
  let body: Record<string, unknown> | null = null;
  if (request.method === "POST" || request.method === "PUT") {
    try {
      const parsed = await request.json();
      body = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      body = null;
    }
  }
  const result = handleApi(request.method, path, url.searchParams, body, request.headers.get("authorization") || "");
  return Response.json(result.body, { status: result.status });
}

export const GET = respond;
export const POST = respond;
export const PUT = respond;
export const DELETE = respond;
