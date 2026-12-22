# Worker sublime-api

Los módulos de catalogo/ proceden del Worker productivo recuperado 899bbe00 y del ajuste publicitario aprobado. dist/catalogo.mjs y SHA256_RELEASE corresponden a la variante comercial mínima. worker.js permanece como referencia histórica fuera del punto de entrada. El resguardo original queda privado.

Verificar con `sha256sum -c SHA256_RELEASE`. Para reproducir el artefacto desde la raíz usar esbuild 0.28.2 con `esbuild catalogo/worker.mjs --bundle --format=esm --target=es2022 --platform=neutral --outfile=dist/catalogo.mjs`. Wrangler publica el bundle versionado sin recompilar.

Cuando se autorice, conectar Cloudflare Workers Builds al repo y rama master, con Wrangler 4.154.0. Usar `npx --yes wrangler@4.154.0 deploy --config wrangler.toml --keep-vars`. Vigilar catalogo/**, dist/**, SHA256_RELEASE y wrangler.toml. Excluir migrations/**. Conservar el binding DB, las rutas, observabilidad y los secretos existentes en Cloudflare. No activar el workflow anterior ni automatizar migraciones.

La conexión se habilita después de publicar y cotejar el commit y el hash con el despliegue registrado, siguiendo la secuencia coordinada del repositorio web.
