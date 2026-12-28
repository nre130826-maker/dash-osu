/*
 * Lógica compartida ("el cerebro").
 * Este MISMO archivo se usa en dos lugares:
 *   1) En Google Apps Script, pegado como Procesar.gs
 *   2) En la página del dashboard (evaluador), para leer un .xlsx subido
 * Si cambias una regla aquí, copia el archivo completo también en Apps Script.
 *
 * Entrada: la hoja como tabla (array de filas, cada fila un array de celdas).
 * Salida : { ventas: [...], descartadas: [...], avisos: [...], columnasFaltantes: [...] }
 */
var Procesar = (function () {
  var PAGOS = ['Efectivo', 'Redeban', 'Bold', 'Nequi', 'Daviplata', 'QR - Banco',
               'Valor_ADDI', 'VANTI', 'Prami', 'Valor_Sistecredito'];
  var ETIQUETA_PAGO = { 'QR - Banco': 'QR Banco', 'Valor_ADDI': 'ADDI', 'Valor_Sistecredito': 'Sistecrédito' };
  var OBLIGATORIAS = ['Fecha', 'Vendedor', 'Producto / Referencia', 'Estado', 'Valor_venta_total'];

  // Fechas que quedaron con día y mes invertidos (12/06 en vez de 06/12).
  // Se corrigen y se avisan para que las arregles en la hoja.
  var CORREGIR_FECHAS_INVERTIDAS = true;

  function norm(h) { return h == null ? '' : String(h).replace(/\s+/g, ' ').trim().toLowerCase(); }
  function texto(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'string') {
      var s = v.replace(/[$\s.]/g, '').replace(',', '.');
      var n = Number(s);
      return s !== '' && isFinite(n) ? n : 0;
    }
    return 0;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }

  // Devuelve { iso, corregida } o null
  function fecha(v) {
    if (v instanceof Date && !isNaN(v.getTime())) {
      var y = v.getFullYear(), m = v.getMonth() + 1, d = v.getDate();
      if (CORREGIR_FECHAS_INVERTIDAS && d === 12 && m !== 12) return { iso: iso(y, 12, m), corregida: true };
      return { iso: iso(y, m, d), corregida: false };
    }
    if (typeof v === 'number' && v > 20000 && v < 80000) { // número de serie de Excel
      var t = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5);
      return fecha(new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
    }
    if (typeof v === 'string') {
      var s = v.trim(), r;
      if ((r = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/))) {
        var yy = +r[3]; if (yy < 100) yy += 2000;
        return { iso: iso(yy, +r[2], +r[1]), corregida: false };
      }
      if ((r = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return { iso: r[1] + '-' + r[2] + '-' + r[3], corregida: false };
    }
    return null;
  }

  function procesar(filas) {
    var avisos = [];
    // la fila de encabezados es la primera (en las 6 primeras) que tenga "Fecha" y "Valor_venta_total"
    var h = -1;
    for (var i = 0; i < Math.min(6, filas.length); i++) {
      var ns = (filas[i] || []).map(norm);
      if (ns.indexOf('fecha') >= 0 && ns.indexOf('valor_venta_total') >= 0) { h = i; break; }
    }
    if (h < 0) {
      return { ventas: [], descartadas: [], avisos: ['No encontré la fila de encabezados (debe tener "Fecha" y "Valor_venta_total").'],
               columnasFaltantes: OBLIGATORIAS.slice() };
    }
    var enc = filas[h], idx = {};
    enc.forEach(function (c, j) { var k = norm(c); if (k && !(k in idx)) idx[k] = j; });
    var col = function (nombre) { return idx[norm(nombre)]; };
    var faltan = OBLIGATORIAS.concat(PAGOS).filter(function (c) { return col(c) === undefined; });

    var iFecha = col('Fecha');
    var iGrupo = iFecha + 1;              // Sede / Local: la columna justo después de Fecha
    var iSub = col('ID_Local');           // solo Osumueble
    var iSaldo = col('Validador') !== undefined ? col('Validador') + 1 : undefined;
    var get = function (r, nombre) { var j = col(nombre); return j === undefined ? null : r[j]; };

    var ventas = [], descartadas = [], corregidas = [];
    for (var f = h + 1; f < filas.length; f++) {
      var r = filas[f] || [];
      var crudo = r[iFecha];
      if (crudo == null || crudo === '') continue;
      var fe = fecha(crudo);
      var estado = texto(get(r, 'Estado'));
      var producto = texto(get(r, 'Producto / Referencia'));
      var cliente = texto(get(r, 'Nombre_cliente'));
      var pagos = {};
      PAGOS.forEach(function (p) { var v = num(get(r, p)); if (v) pagos[ETIQUETA_PAGO[p] || p] = v; });

      var reg = {
        n: r[0] != null && r[0] !== '' ? r[0] : f + 1,
        fecha: fe ? fe.iso : texto(crudo),
        grupo: texto(r[iGrupo]) || 'Sin dato',
        sub: iSub !== undefined ? (texto(r[iSub]) || null) : null,
        vendedor: texto(get(r, 'Vendedor')) || 'Sin asignar',
        estado: estado || 'Sin estado',
        producto: producto,
        total: num(get(r, 'Valor_venta_total')),
        saldo: iSaldo !== undefined ? num(r[iSaldo]) : 0,
        pagos: pagos
      };
      var motivo = null;
      if (estado.toLowerCase() === 'anulado') motivo = 'Anulado';
      else if (!producto && !cliente) motivo = 'Fila sin cliente ni producto';
      else if (!fe) motivo = 'Fecha ilegible';
      if (motivo) { reg.motivo = motivo; descartadas.push(reg); }
      else { ventas.push(reg); if (fe.corregida) corregidas.push(reg.n); }
    }
    if (corregidas.length) avisos.push('Fecha con día y mes invertidos, corregida automáticamente en las filas No. ' + corregidas.join(', ') + '. Conviene arreglarla en la hoja.');
    return { ventas: ventas, descartadas: descartadas, avisos: avisos, columnasFaltantes: faltan };
  }

  return { procesar: procesar };
})();

if (typeof module !== 'undefined') module.exports = Procesar;
