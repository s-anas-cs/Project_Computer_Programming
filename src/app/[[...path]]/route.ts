// Serves the plain HTML/CSS/JS website from the /Frontend folder in the hosted preview.
// (When you run the C# backend, ASP.NET Core serves the same Frontend folder itself.)
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

const frontendRoot = path.join(process.cwd(), "Frontend");
const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".txt": "text/plain; charset=utf-8",
};

export async function GET(_request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const { path: segments = [] } = await context.params;
  let target = path.normalize(path.join(frontendRoot, ...segments.map((s) => decodeURIComponent(s))));
  if (!target.startsWith(frontendRoot)) return new Response("Forbidden", { status: 403 });
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, "index.html");
  if (!fs.existsSync(target) && fs.existsSync(target + ".html")) target = target + ".html";
  if (!fs.existsSync(target)) return new Response("Not found", { status: 404 });

  const extension = path.extname(target).toLowerCase();
  const isCode = extension === ".html" || extension === ".js" || extension === ".css";
  return new Response(new Uint8Array(fs.readFileSync(target)), {
    headers: {
      "Content-Type": mimeTypes[extension] || "application/octet-stream",
      "Cache-Control": isCode ? "no-cache" : "public, max-age=3600",
    },
  });
}
