# Dashboards Osu

Dashboards de **ventas** (Osuhome y Osumueble) y de **nómina**, publicados con GitHub Pages.

- Ventas: `index.html` (se actualiza sola desde los Google Sheets a través del Apps Script).
- Nómina: `nomina.html`. Se alimenta de plantillas que se suben desde la página y se guardan en la pestaña `Nomina_BD` del Google Sheet POP 2026.

## Archivos
| Archivo | Para qué |
|---|---|
| `config.js` | IDs de los Sheets y URL del Apps Script (`APPS_SCRIPT_URL`) |
| `procesar.js` | Lógica de ventas (igual a `apps-script/Procesar.gs`) |
| `nomina.js` | Lógica de nómina (igual a `apps-script/NominaLogica.gs`) |
| `plantilla_nomina.xlsx` | Plantilla que descarga el usuario |
| `vendor/` | Chart.js y SheetJS |
| `apps-script/` | Copia del código que va en Google Apps Script |

## Apps Script
Pega los archivos de `apps-script/` en el proyecto de Apps Script, ejecuta `probarNomina` una vez y publica una **nueva versión** de la implementación (la URL no cambia).
