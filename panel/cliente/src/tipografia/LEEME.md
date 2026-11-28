# Tipografía del panel

`inter-latin-wght-normal.woff2` es **Inter**, la fuente de la identidad bordó y marfil (spec 119, RNF-15.119.3). El panel la sirve desde su propio origen: la política de seguridad no admite recursos de terceros.

- **Paquete:** `@fontsource-variable/inter`, versión **5.3.0**. Se sacó con `npm pack @fontsource-variable/inter@5.3.0`, sin instalarlo: no es una dependencia del repositorio.
- **Archivo:** `files/inter-latin-wght-normal.woff2` del paquete, copiado sin cambios. Es variable (pesos de 100 a 900), estilo normal y solo el subconjunto latino, que cubre tildes, ñ, ¿ y ¡. Tiene cifras tabulares (`tnum`).
- **Tamaño:** 48 256 bytes.
- **sha256:** `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62`
- **Licencia:** SIL Open Font License 1.1, en `OFL.txt` (el `LICENSE` del paquete, sin cambios).

`pruebas/panel/unitarias/tipografia.test.ts` comprueba que el sha256 del archivo es el de arriba y que la licencia está. Para cambiar de versión: sacar el archivo con `npm pack`, reemplazarlo junto con `OFL.txt` y actualizar acá la versión, el tamaño y el sha256.
