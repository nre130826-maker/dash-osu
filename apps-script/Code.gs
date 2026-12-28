/**
 * API de NÓMINA (Google Apps Script) · proyecto independiente del de ventas.
 *
 * La base de datos es la pestaña "Nomina_BD" dentro del Google Sheet de NOMINA.id.
 * El Apps Script la crea sola la primera vez. Cada carga queda registrada en "Nomina_Cargas"
 * y se puede deshacer.
 *
 *   GET  .../exec                        -> { filas, cargas, actualizado }
 *   POST .../exec  {accion:'cargar', archivo, filas, reemplazar}
 *   POST .../exec  {accion:'deshacer', lote}
 */
var NOMINA = {
  id: '1SgrgbgkByExcm8oYWYHO2OmbeX9rcnmfu5SoLwXWIjc',   // Google Sheet POP 2026
  hoja: 'Nomina_BD',
  hojaCargas: 'Nomina_Cargas',
  maxFilasPorCarga: 5000
};
var ZONA = 'America/Bogota';

function doGet(e) {
  try { return salida_(nominaGet_()); } catch (err) { return salida_({ error: String(err && err.message || err) }); }
}

// Cargas desde la página: {accion:'cargar', archivo, filas, reemplazar} o {accion:'deshacer', lote}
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

function salida_(x) {
  var texto = typeof x === 'string' ? x : JSON.stringify(x);
  return ContentService.createTextOutput(texto).setMimeType(ContentService.MimeType.JSON);
}

var NOMINA_ENC = ['Fecha_pago', 'Nombre', 'Cedula', 'Cargo', 'Tipo_contrato', 'Empresa', 'Fijo', 'Produccion',
  'Otros_pagos', 'Descuentos', 'Total_pagado', 'Medio_pago', 'Cuenta', 'Observaciones', 'Lote', 'Archivo', 'Fecha_carga'];
var NOMINA_CAMPOS = ['fecha', 'nombre', 'cedula', 'cargo', 'contrato', 'empresa', 'fijo', 'produccion',
  'otros', 'descuentos', 'total', 'medio', 'cuenta', 'obs', 'lote', 'archivo', 'cargado'];
var CARGAS_ENC = ['Lote', 'Fecha_carga', 'Archivo', 'Filas_nuevas', 'Reemplazadas', 'Omitidas', 'Total_cargado', 'Estado'];

function nominaHoja_(nombre, enc) {
  var libro = SpreadsheetApp.openById(NOMINA.id);
  var h = libro.getSheetByName(nombre);
  if (!h) {
    h = libro.insertSheet(nombre);
    h.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight('bold').setBackground('#1c2f4a').setFontColor('#ffffff');
    h.setFrozenRows(1);
  }
  return h;
}
function nominaValor_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, ZONA, 'yyyy-MM-dd');
  return v === '' ? null : v;
}
function nominaFilas_() {
  var h = nominaHoja_(NOMINA.hoja, NOMINA_ENC);
  var n = h.getLastRow();
  if (n < 2) return [];
  return h.getRange(2, 1, n - 1, NOMINA_ENC.length).getValues().map(function (r, i) {
    var o = { _fila: i + 2 };
    NOMINA_CAMPOS.forEach(function (k, j) { o[k] = nominaValor_(r[j]); });
    if (o.cargado && typeof o.cargado !== 'string') o.cargado = String(o.cargado);
    return o;
  }).filter(function (o) { return o.fecha && o.nombre; });
}
function nominaCargas_() {
  var h = nominaHoja_(NOMINA.hojaCargas, CARGAS_ENC);
  var n = h.getLastRow();
  if (n < 2) return [];
  return h.getRange(2, 1, n - 1, CARGAS_ENC.length).getDisplayValues().map(function (r) {
    return { lote: r[0], fecha: r[1], archivo: r[2], nuevas: +r[3] || 0, reemplazadas: +r[4] || 0, omitidas: +r[5] || 0, total: Number(String(r[6]).replace(/[^\d.-]/g, '')) || 0, estado: r[7] };
  }).reverse();
}

function nominaGet_() {
  var filas = nominaFilas_().map(function (o) { delete o._fila; return o; });
  return { filas: filas, cargas: nominaCargas_(), actualizado: Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm') };
}

function nominaCargar_(body) {
  var entrada = body.filas || [];
  if (!entrada.length) return { error: 'No llegaron filas para guardar.' };
  if (entrada.length > NOMINA.maxFilasPorCarga) return { error: 'Máximo ' + NOMINA.maxFilasPorCarga + ' filas por carga.' };
  var errores = [], avisos = [], limpias = [];
  entrada.forEach(function (f, i) {
    var copia = {};
    Nomina.COLUMNAS.forEach(function (c) { copia[c[0]] = f[c[0]]; });
    var e = Nomina.revisar(copia, avisos, 'Fila ' + (f.fila || i + 1));
    if (e.length) errores.push({ fila: f.fila || i + 1, msg: e.join('; ') }); else limpias.push(copia);
  });
  if (errores.length) return { error: 'Hay filas con errores. No se guardó nada.', errores: errores };

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var h = nominaHoja_(NOMINA.hoja, NOMINA_ENC);
    var existentes = nominaFilas_(), porClave = {};
    existentes.forEach(function (o) { (porClave[Nomina.clave(o)] = porClave[Nomina.clave(o)] || []).push(o._fila); });
    var ahora = new Date();
    var lote = 'L' + Utilities.formatDate(ahora, ZONA, 'yyyyMMdd-HHmmss') + '-' + Math.random().toString(36).slice(2, 6);
    var borrar = [], nuevas = [], omitidas = 0, total = 0;
    limpias.forEach(function (f) {
      var k = Nomina.clave(f);
      if (porClave[k]) {
        if (!body.reemplazar) { omitidas++; return; }
        borrar = borrar.concat(porClave[k]); delete porClave[k];
      }
      var p = f.fecha.split('-');
      total += f.total;
      nuevas.push([new Date(+p[0], +p[1] - 1, +p[2]), f.nombre, f.cedula, f.cargo, f.contrato, f.empresa,
        f.fijo, f.produccion, f.otros, f.descuentos, f.total, f.medio, f.cuenta, f.obs, lote, String(body.archivo || ''), ahora]
        .map(function (v) { return v == null ? '' : v; }));
    });
    borrar.sort(function (a, b) { return b - a; }).forEach(function (r) { h.deleteRow(r); });
    if (nuevas.length) {
      var ini = h.getLastRow() + 1;
      h.getRange(ini, 1, nuevas.length, NOMINA_ENC.length).setValues(nuevas);
      h.getRange(ini, 1, nuevas.length, 1).setNumberFormat('dd/mm/yyyy');
      h.getRange(ini, 7, nuevas.length, 5).setNumberFormat('$#,##0');
      h.getRange(ini, 17, nuevas.length, 1).setNumberFormat('dd/mm/yyyy HH:mm');
    }
    nominaHoja_(NOMINA.hojaCargas, CARGAS_ENC).appendRow([lote, ahora, String(body.archivo || ''), nuevas.length, borrar.length, omitidas, total, nuevas.length ? 'Guardada' : 'Sin filas nuevas']);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove('nomina_v1');
    return { ok: true, lote: lote, nuevas: nuevas.length, reemplazadas: borrar.length, omitidas: omitidas, total: total, avisos: avisos };
  } finally {
    lock.releaseLock();
  }
}

function nominaDeshacer_(lote) {
  if (!lote) return { error: 'Falta el lote.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var h = nominaHoja_(NOMINA.hoja, NOMINA_ENC);
    var filas = nominaFilas_().filter(function (o) { return o.lote === lote; }).map(function (o) { return o._fila; });
    filas.sort(function (a, b) { return b - a; }).forEach(function (r) { h.deleteRow(r); });
    var c = nominaHoja_(NOMINA.hojaCargas, CARGAS_ENC), n = c.getLastRow();
    if (n > 1) {
      var lotes = c.getRange(2, 1, n - 1, 1).getValues();
      for (var i = 0; i < lotes.length; i++) if (lotes[i][0] === lote) c.getRange(i + 2, 8).setValue('Deshecha (' + filas.length + ' filas borradas)');
    }
    CacheService.getScriptCache().remove('nomina_v1');
    return { ok: true, borradas: filas.length };
  } finally {
    lock.releaseLock();
  }
}

/** Ejecuta esta función desde el editor para crear las pestañas y revisar el acceso al Sheet. */
function probarNomina() {
  var r = nominaGet_();
  Logger.log('Nómina: %s filas, %s cargas. Pestañas "%s" y "%s" listas.', r.filas.length, r.cargas.length, NOMINA.hoja, NOMINA.hojaCargas);
}
