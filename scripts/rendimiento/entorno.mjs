// El entorno de los procesos que lanza la medición (spec 189, RNF-16.189.8; revisión de Codacy en #195). Se arma de cero con una
// lista de variables permitidas, en lugar de copiar el de la terminal: compose interpola `ejemplo.env` con lo que encuentre en el
// entorno, así que una `M2_URL_BD`, una `POSTGRES_PASSWORD` o un `COMPOSE_PROFILES` heredados llevarían el M2 de la medición a otra
// base u otro proyecto. Solo pasa lo que necesitan Docker, git y la red de la máquina, en Linux, macOS y Windows.

const PERMITIDAS = new Set(
  [
    // Básicas del sistema.
    'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TMPDIR', 'TMP', 'TEMP', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME',
    // Windows.
    'SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA',
    'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432',
    // Dónde está Docker y cómo construye.
    'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG', 'DOCKER_CERT_PATH', 'DOCKER_TLS_VERIFY', 'DOCKER_BUILDKIT', 'BUILDKIT_PROGRESS',
    // Proxies, para bajar imágenes detrás de uno.
    'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy',
  ].map((nombre) => nombre.toUpperCase()),
);

// Las variables permitidas del entorno de la terminal (sin importar mayúsculas, como en Windows) más los puertos de la medición.
export function entornoDeLaMedicion(terminal, puertos) {
  const entorno = {};
  for (const [nombre, valor] of Object.entries(terminal)) {
    if (valor !== undefined && PERMITIDAS.has(nombre.toUpperCase())) entorno[nombre] = valor;
  }
  for (const [nombre, puerto] of Object.entries(puertos)) entorno[nombre] = String(puerto);
  return entorno;
}
