/**
 * API de ventas Osuhome / Osumueble (Google Apps Script).
 *
 * Lee las pestañas de ventas de los Google Sheets, las procesa con Procesar.gs
 * y entrega JSON al dashboard publicado en GitHub Pages.
 *
 * URL de prueba (después de implementar como Aplicación web):
 *   .../exec?negocio=osuhome
 *   .../exec?negocio=osumueble
 *   .../exec               (los dos)
 *   .../exec?modulo=nomina (nómina, ver NominaAPI.gs)
 */

var CONFIG = {
  osuhome: {
    id: '1YZE0DO_RJt1SccU2Vgwl3AJtIzRWhaD4XrewLJ7VfSo',
    hoja: 'Ventas Osuhome',
    dimension: 'Línea productiva'
  },
  osumueble: {
    id: '1aQPU7sHhx7jsmcgiREUizT-cKvrEYs_RkutbwqjI9lE',
    hoja: 'Ventas Osumueble',
    dimension: 'Local'
  }
};
var ZONA = 'America/Bogota';
var CACHE_SEGUNDOS = 60; // los cambios en la hoja se ven en el dashboard en máximo ~1 minuto

function doGet(e) {
  if (e && e.parameter && e.parameter.modulo === 'nomina') {
    try { return salida_(nominaGet_()); } catch (err) { return salida_({ error: String(err && err.message || err) }); }
  }
  var negocio = (e && e.parameter && e.parameter.negocio) || 'todos';
  if (negocio !== 'todos' && !CONFIG[negocio]) return salida_({ error: 'negocio desconocido: ' + negocio });

  var cache = CacheService.getScriptCache();
  var clave = 'ventas_v1_' + negocio;
  var guardado = cache.get(clave);
  if (guardado) return salida_(guardado);

  var resultado;
  try {
    if (negocio === 'todos') {
      resultado = {};
      Object.keys(CONFIG).forEach(function (k) { resultado[k] = construir_(k); });
    } else {
      resultado = construir_(negocio);
    }
  } catch (err) {
    return salida_({ error: String(err && err.message || err) });
  }
  var texto = JSON.stringify(resultado);
  try { cache.put(clave, texto, CACHE_SEGUNDOS); } catch (ignorado) { /* respuesta > 100 KB: sin caché */ }
  return salida_(texto);
}

// Cargas de nómina desde la página (ver NominaAPI.gs)
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.accion === 'cargar') return salida_(nominaCargar_(body));
    if (body.accion === 'deshacer') return salida_(nominaDeshacer_(body.lote));
    return salida_({ error: 'acción desconocida' });
  } catch (err) {
    return salida_({ error: String(err && err.message || err) });
  }
}

function construir_(negocio) {
  var c = CONFIG[negocio];
  var libro = SpreadsheetApp.openById(c.id);
  var hoja = libro.getSheetByName(c.hoja);
  if (!hoja) throw new Error('No existe la pestaña "' + c.hoja + '" en el archivo de ' + negocio);
  var r = Procesar.procesar(hoja.getDataRange().getValues());
  r.dimension = c.dimension;
  r.actualizado = Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm');
  return r;
}

function salida_(x) {
  var texto = typeof x === 'string' ? x : JSON.stringify(x);
  return ContentService.createTextOutput(texto).setMimeType(ContentService.MimeType.JSON);
}

/** Ejecuta esta función desde el editor para revisar que todo lee bien (Ver > Registros). */
function probar() {
  Object.keys(CONFIG).forEach(function (k) {
    var r = construir_(k);
    var total = r.ventas.reduce(function (a, v) { return a + v.total; }, 0);
    Logger.log('%s: %s ventas, %s descartadas, total %s, faltan columnas: %s, avisos: %s',
      k, r.ventas.length, r.descartadas.length, total, r.columnasFaltantes.join(', ') || 'ninguna', r.avisos.join(' | ') || 'ninguno');
  });
}
