// Arma nativo/www con la app web + lo nativo. Lo usa el workflow de iOS.
//  1. Copia los archivos de la web (la web sigue siendo la única fuente).
//  2. Baja Chart.js y Supabase a vendor/ para que la app abra sin conexión
//     (dentro de la app no hay service worker).
//  3. Agrega native-bundle.js (native.js + plugins de Capacitor) al final.
import { build } from "esbuild";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..");
const WWW = join(import.meta.dirname, "www");
const EXT = /\.(html|js|css|json|png|svg)$/;
const EXCLUIR = new Set(["sw.js", "package.json", "package-lock.json"]);

await rm(WWW, { recursive: true, force: true });
await mkdir(join(WWW, "vendor"), { recursive: true });

for (const f of await readdir(RAIZ, { withFileTypes: true })) {
  if (f.isFile() && EXT.test(f.name) && !EXCLUIR.has(f.name)) await cp(join(RAIZ, f.name), join(WWW, f.name));
}

let html = await readFile(join(WWW, "index.html"), "utf8");
const cdn = [...html.matchAll(/<script src="(https:\/\/cdn\.jsdelivr\.net\/[^"]+)"><\/script>/g)].map(m => m[1]);
for (const [i, url] of cdn.entries()) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`No se pudo bajar ${url}: ${r.status}`);
  const nombre = `vendor/lib${i}.js`;
  await writeFile(join(WWW, nombre), await r.text());
  html = html.replace(`src="${url}"`, `src="${nombre}"`);
  console.log("vendor:", url, "->", nombre);
}

if (!html.includes('<script src="app.js"></script>')) throw new Error("index.html cambió: no encuentro app.js");
html = html.replace('<script src="app.js"></script>', '<script src="app.js"></script>\n<script src="native-bundle.js"></script>');
html = html.replace('<link rel="manifest" href="manifest.json">', "");
await writeFile(join(WWW, "index.html"), html);

// Dentro de la app no se registra el service worker.
const appJs = join(WWW, "app.js");
await writeFile(appJs, (await readFile(appJs, "utf8")).replace(/^if \("serviceWorker" in navigator\).*$/m, "// (service worker: solo en la web)"));

await build({
  entryPoints: [join(import.meta.dirname, "native.js")],
  bundle: true, format: "iife", target: "safari16",
  outfile: join(WWW, "native-bundle.js")
});
console.log("www listo");
