# Pruebas de punta a punta (navegador)

Recorren la app real en **modo prueba local** (IndexedDB, sin Firebase ni Gestión) con Chrome.

Requisitos: Python 3, `pip install playwright`, Google Chrome en `/usr/bin/google-chrome`,
y la app servida en `http://localhost:8080` (desde la raíz: `python3 -m http.server 8080`).

| Script | Qué prueba |
|---|---|
| `auditoria.py` | Auditoría de cierre 3B: comprador, vendedor, permisos, separación de cuentas, rendimiento, PWA. Deja `auditoria.json`. |
| `e2e_3b.py` | Recorrido comprador + vendedor (publicar, pedir, ofertar, actualizar, cerrar). |
| `campana_e2e.py` | Campanita (etapa 3): una consulta a la vez, caché por cuenta, leído por cuenta. |
| `tapado.py` | Que la barra inferior y los botones fijos no tapen contenido (360 y 390 px). |
| `anchos.py` | Sin desbordes horizontales de 320 a 1280 px. |
| `aislado.py` | Vistas previas aisladas: sin tráfico a Firebase ni a /api/gestion. |

Las capturas quedan en `capturas/` (no se suben al repo).
