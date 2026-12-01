# 197 · Cabeceras de seguridad en las respuestas de la API

Issue #197 · rama `fix/197-cabeceras-seguridad-api` · RNF-12 (controles básicos de vulnerabilidades web)

## Qué pasaba

El diagnóstico de RNF-12 del 2026-12-01 encontró que la API de M2 tenía autenticación, roles, scopes, validación por contrato y `bodyLimit`, pero no mandaba ninguna cabecera de seguridad. El panel sí las tiene (`panel/servidor/estaticos.ts`); la API no, y no había pruebas de cabeceras de la API. La API devuelve perfiles, direcciones y estados de cuenta, así que una copia en la caché de un navegador o de un intermediario era una exposición evitable.

## Qué cambió

- `src/cabeceras-seguridad.ts` (nuevo): `CABECERAS_DE_SEGURIDAD`, la lista de cabeceras que lleva toda respuesta.

  | Cabecera | Valor | Para qué |
  |---|---|---|
  | `X-Content-Type-Options` | `nosniff` | El navegador no adivina otro tipo para el contenido. |
  | `Cache-Control` | `no-store` | Nadie guarda copias de datos de clientes. |
  | `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` | Sin nada que cargar y sin poder incrustarse en un marco. |
  | `Referrer-Policy` | `no-referrer` | Un enlace abierto desde una respuesta no revela la dirección de la API. |

- `src/app.ts`: el hook `onSend` que ya ponía el encabezado de correlación pone también estas.
- `src/errores-fastify.ts`: las pone en `crearFrameworkErrors` (la URL mal codificada y el parámetro demasiado largo, que Fastify responde antes de entrar a una ruta) y en `crearClientErrorHandler` (el 400 que se escribe a mano en el socket). Esos dos caminos no pasan por `onSend`.

## Por qué así

- **Una lista, tres lugares.** Un solo `CABECERAS_DE_SEGURIDAD` evita que un camino de respuesta quede con otra política. La prueba cubre los tres.
- **Sin dependencias.** `@fastify/helmet` hubiera traído también cabeceras pensadas para páginas (`X-DNS-Prefetch-Control`, `Cross-Origin-*`) que no aportan a una API JSON, y una dependencia nueva se pregunta antes.
- **`Cache-Control: no-store` en todo, también en `/health`.** No hay respuestas de la API que convenga cachear. La caché del estado de cuenta (spec 107) es la de Redis, del lado del servidor, y no depende de esta cabecera.
- **Sin `Strict-Transport-Security`.** El HTTPS lo termina el ingress del despliegue; la API local escucha en HTTP, donde la cabecera se ignora.

## Fuera de alcance

- **Límite de tasa:** requiere una dependencia nueva (`@fastify/rate-limit`) y declarar el `429` en el contrato, que va en una rama `contrato/` con ADR. Es de TP2-TP3.
- **CORS:** la API no manda cabeceras `Access-Control-*`, así que un navegador no deja a otra página leer sus respuestas. Es lo correcto para una API que consumen otros módulos y el servidor del panel.
- **HTTPS en Azure:** no se pudo verificar. El 2026-12-01 `m2-api` y `m2-panel` respondían el 404 genérico «Azure Container App - Unavailable» (apagados, borrados o con otro dominio).

## Pruebas

- `pruebas/http/cabeceras-seguridad.test.ts` (10 casos, vistos en rojo antes del código): un 200 público, un 200 protegido, un 401, un 400 por JSON roto, un 400 por URL mal codificada, un 404, un 405, un 500, el 400 de una solicitud que Node no puede leer (por socket) y que no se pisa el `Content-Type` ni aparece `X-Powered-By` o `Server`.
- En el servicio real, con `curl -si http://localhost:8082/health` y una ruta protegida sin token, el 200 y el 401 traen las cuatro.

## Cómo se verifica

```bash
npx vitest run --project unitarias pruebas/http/cabeceras-seguridad.test.ts
npm test && npm run lint && npm run build
docker compose -p m2-cabeceras up -d --build --wait
COMPOSE_PROJECT_NAME=m2-cabeceras npm run contrato:test
curl -si http://localhost:8082/health
docker compose -p m2-cabeceras down -v
```

Resultado en esta rama:
- `cabeceras-seguridad.test.ts`: 10 de 10.
- `npm test`: 6530 de 6530. Lint y build, en verde.
- `contrato:test`: 3573 casos generados, 3573 pasaron (32 omitidos).
