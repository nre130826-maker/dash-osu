/*
 * Lógica compartida de NÓMINA ("el cerebro").
 * Este MISMO archivo se usa en dos lugares:
 *   1) En la página nomina.html, para leer y revisar la plantilla que se sube.
 *   2) En Google Apps Script, pegado como NominaLogica.gs, para volver a revisar
 *      las filas antes de guardarlas en la pestaña Nomina_BD.
 * Si cambias una regla aquí, copia el archivo completo también en Apps Script.
 *
 * leer(tabla)      tabla = array de filas (cada fila un array de celdas) de la hoja "Nomina".
 *                  Devuelve { filas, errores, avisos, columnasFaltantes }.
 * revisar(objeto)  revisa una fila ya convertida (la usa el Apps Script).
 * clave(fila)      fecha|persona|total: identifica un pago para no guardarlo dos veces.
 */
var Nomina = (function () {
  // nombre interno, encabezado de la plantilla, otros encabezados aceptados
  var COLUMNAS = [
    ['fecha',      'Fecha_pago',    ['fecha', 'fecha de pago', 'fecha pago', 'semana']],
    ['nombre',     'Nombre',        ['colaborador', 'nombre colaborador', 'empleado', 'nombre completo']],
    ['cedula',     'Cedula',        ['cc', 'documento', 'cédula', 'identificacion']],
    ['cargo',      'Cargo',         ['oficio', 'area']],
    ['contrato',   'Tipo_contrato', ['contrato', 'tipo de contrato']],
    ['empresa',    'Empresa',       ['negocio']],
    ['fijo',       'Fijo',          ['valor fijo', 'sueldo', 'salario', 'basico']],
    ['produccion', 'Produccion',    ['producción', 'destajo', 'pedidos hechos']],
    ['otros',      'Otros_pagos',   ['otros', 'bonos', 'bonificaciones', 'auxilios']],
    ['descuentos', 'Descuentos',    ['descuento', 'deducciones']],
    ['total',      'Total_pagado',  ['total', 'total a pagar', 'neto', 'valor pagado', 'pagado']],
    ['medio',      'Medio_pago',    ['medio de pago', 'cuenta tipo', 'forma de pago']],
    ['cuenta',     'Cuenta',        ['numero', 'número', 'numero de cuenta', 'nequi']],
    ['obs',        'Observaciones', ['observacion', 'notas', 'nota']]
  ];
  var OBLIGATORIAS = ['fecha', 'nombre'];
  var MONTOS = ['fijo', 'produccion', 'otros', 'descuentos'];

  function norm(h) {
    return h == null ? '' : String(h).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[_\s]+/g, ' ').trim();
  }
  function texto(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) {
    var t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  // Dinero: 450000 · "$ 1.234.567" · "1,234,567.00" · "450.000,50"
  function monto(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/[$\s]/g, '').replace(/COP/i, '');
    if (s === '' || s === '-') return null;
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s);
    s = s.replace(/[()\-]/g, '');
    var p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (p >= 0 && c >= 0) s = p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (p >= 0) s = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
    else if (c >= 0) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    var n = Number(s);
    return isFinite(n) && s !== '' ? (neg ? -n : n) : null;
  }
  // Fecha: Date · número de serie de Excel · "dd/mm/aaaa" · "aaaa-mm-dd"
  function fecha(v) {
    if (v == null || v === '') return null;
    if (Object.prototype.toString.call(v) === '[object Date]') {
      return isNaN(v) ? null : iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    }
    if (typeof v === 'number') {
      if (v < 20000 || v > 80000) return null;
      var t = new Date(Math.round((v - 25569) * 864e5));
      return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
    }
    var s = String(v).trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) {
      var y = +m[3]; if (y < 100) y += 2000;
      return iso(y, +m[2], +m[1]);
    }
    return null;
  }
  function persona(f) {
    var c = texto(f.cedula).replace(/\D/g, '');
    return c.length >= 5 ? 'cc' + c : 'n' + norm(f.nombre);
  }
  function clave(f) { return f.fecha + '|' + persona(f) + '|' + Math.round(Number(f.total) || 0); }

  // Revisa y completa una fila ya convertida. Devuelve la lista de errores (vacía si está bien).
  function revisar(f, avisos, etiqueta) {
    var err = [];
    var fe = fecha(f.fecha);
    if (!f.fecha && f.fecha !== 0) err.push('falta la Fecha_pago');
    else if (!fe) err.push('la Fecha_pago "' + texto(f.fecha) + '" no es una fecha (usa dd/mm/aaaa)');
    f.fecha = fe;
    f.nombre = texto(f.nombre);
    if (!f.nombre) err.push('falta el Nombre');
    MONTOS.forEach(function (k) {
      var n = monto(f[k]);
      if (f[k] != null && f[k] !== '' && n == null) err.push(k + ' "' + texto(f[k]) + '" no es un valor en pesos');
      f[k] = n;
    });
    if (f.descuentos != null && f.descuentos < 0) f.descuentos = -f.descuentos;
    var hay = MONTOS.some(function (k) { return f[k] != null; });
    var calc = (f.fijo || 0) + (f.produccion || 0) + (f.otros || 0) - (f.descuentos || 0);
    var t = monto(f.total);
    if (f.total != null && f.total !== '' && t == null) err.push('Total_pagado "' + texto(f.total) + '" no es un valor en pesos');
    if (t == null && hay) t = calc;
    if (t == null && !err.length) err.push('falta Total_pagado (o el detalle Fijo / Produccion / Otros_pagos / Descuentos)');
    f.total = t;
    if (avisos && t != null && hay && Math.abs(calc - t) > 1) {
      avisos.push(etiqueta + ': Total_pagado ' + Math.round(t) + ' no coincide con Fijo + Producción + Otros − Descuentos = ' + Math.round(calc) + '. Se guarda el Total_pagado.');
    }
    if (avisos && t != null && t < 0) avisos.push(etiqueta + ': el total pagado es negativo (' + Math.round(t) + ').');
    ['cedula', 'cargo', 'contrato', 'empresa', 'medio', 'cuenta', 'obs'].forEach(function (k) { f[k] = texto(f[k]); });
    f.cedula = f.cedula.replace(/\.0$/, '');
    f.cuenta = f.cuenta.replace(/\.0$/, '');
    return err;
  }

  function leer(tabla) {
    var res = { filas: [], errores: [], avisos: [], columnasFaltantes: [] };
    var alias = {};
    COLUMNAS.forEach(function (c) { alias[norm(c[1])] = c[0]; alias[norm(c[0])] = c[0]; c[2].forEach(function (a) { alias[norm(a)] = c[0]; }); });
    var hi = -1, mapa = {};
    for (var i = 0; i < Math.min(tabla.length, 30) && hi < 0; i++) {
      var m = {};
      (tabla[i] || []).forEach(function (h, j) { var k = alias[norm(h)]; if (k && m[k] == null) m[k] = j; });
      if (m.fecha != null && m.nombre != null) { hi = i; mapa = m; }
    }
    if (hi < 0) {
      res.columnasFaltantes = ['Fecha_pago', 'Nombre'];
      res.errores.push({ fila: 0, msg: 'No encontré la fila de encabezados con "Fecha_pago" y "Nombre". Usa la plantilla sin cambiar los nombres de las columnas.' });
      return res;
    }
    COLUMNAS.forEach(function (c) { if (mapa[c[0]] == null && ['fecha', 'nombre', 'total'].indexOf(c[0]) >= 0) res.columnasFaltantes.push(c[1]); });
    if (mapa.total == null && !MONTOS.some(function (k) { return mapa[k] != null; })) {
      res.errores.push({ fila: hi + 1, msg: 'Falta la columna Total_pagado (o las columnas de detalle).' });
      return res;
    }
    var vistos = {};
    for (var r = hi + 1; r < tabla.length; r++) {
      var row = tabla[r] || [];
      var f = {};
      COLUMNAS.forEach(function (c) { f[c[0]] = mapa[c[0]] != null ? row[mapa[c[0]]] : null; });
      var vacia = COLUMNAS.every(function (c) { var v = f[c[0]]; return v == null || texto(v) === ''; });
      if (vacia) continue;
      if (/fila de ejemplo/i.test(texto(f.obs))) { res.avisos.push('Fila ' + (r + 1) + ': es la fila de ejemplo de la plantilla, no se carga.'); continue; }
      var soloFormula = !texto(f.nombre) && !texto(f.fecha) && MONTOS.every(function (k) { return f[k] == null || f[k] === ''; });
      if (soloFormula) continue;
      var err = revisar(f, res.avisos, 'Fila ' + (r + 1));
      f.fila = r + 1;
      if (err.length) { res.errores.push({ fila: r + 1, msg: err.join('; ') }); continue; }
      var k = clave(f);
      if (vistos[k]) { res.avisos.push('Fila ' + (r + 1) + ': es igual a la fila ' + vistos[k] + ' (misma fecha, persona y valor). Se carga una sola vez.'); continue; }
      vistos[k] = r + 1;
      res.filas.push(f);
    }
    if (!res.filas.length && !res.errores.length) res.errores.push({ fila: 0, msg: 'La hoja no tiene filas con datos.' });
    return res;
  }

  return { COLUMNAS: COLUMNAS, leer: leer, revisar: revisar, clave: clave, fecha: fecha, monto: monto, persona: persona };
})();

if (typeof module !== 'undefined') module.exports = Nomina;
