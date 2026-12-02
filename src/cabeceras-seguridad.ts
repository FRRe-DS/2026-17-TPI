// Las cabeceras de seguridad que lleva toda respuesta de la API (RNF-12, controles básicos de vulnerabilidades web). La API
// responde JSON de datos de clientes, nunca páginas, así que la política es la más cerrada:
// - `X-Content-Type-Options: nosniff`: el navegador no adivina otro tipo para el contenido.
// - `Cache-Control: no-store`: ningún intermediario ni navegador guarda copias de perfiles, direcciones o estados de cuenta.
//   La caché del estado de cuenta (spec 107) es la de Redis, del lado del servidor, y no depende de esta cabecera.
// - `Content-Security-Policy`: sin nada que cargar y sin poder incrustarse en un marco, si una respuesta se abre en una pestaña.
// - `Referrer-Policy: no-referrer`: un enlace abierto desde una respuesta no revela la dirección de la API.
// `Strict-Transport-Security` no va acá: el HTTPS lo termina el ingress del despliegue y la API local escucha en HTTP.
export const CABECERAS_DE_SEGURIDAD: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
};
