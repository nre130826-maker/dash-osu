# Dashboard de nómina Osu

Dashboard de **nómina**, publicado con GitHub Pages (`index.html`). Se alimenta de plantillas que se suben desde la página y se guardan en la pestaña `Nomina_BD` del Google Sheet POP 2026.

## Archivos
| Archivo | Para qué |
|---|---|
| `config.js` | URL del Apps Script (`APPS_SCRIPT_URL`) |
| `nomina.js` | Lógica de nómina (igual a `apps-script/NominaLogica.gs`) |
| `plantilla_nomina.xlsx` | Plantilla que descarga el usuario |
| `vendor/` | Chart.js y SheetJS |
| `apps-script/` | Código del Apps Script de nómina |

## Apps Script (proyecto propio de nómina, separado del de ventas)
1. En https://script.google.com crea un **Proyecto nuevo** (con la cuenta que puede editar el Sheet POP 2026).
2. Pega `apps-script/Code.gs`, crea `NominaLogica.gs` con `apps-script/NominaLogica.gs`, y en Configuración activa "Mostrar appsscript.json" y pega `apps-script/appsscript.json`.
3. Ejecuta `probarNomina` una vez y acepta los permisos (crea las pestañas `Nomina_BD` y `Nomina_Cargas`).
4. Implementar › Nueva implementación › Aplicación web · Ejecutar como: Yo · Acceso: Cualquier persona.
5. Copia la URL `/exec` en `APPS_SCRIPT_URL` de `config.js`.
