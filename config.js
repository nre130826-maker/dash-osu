// Configuración del dashboard.
window.CONFIG = {
  // Los Google Sheets que son la base de datos
  SHEETS: {
    osuhome:   { id: '1YZE0DO_RJt1SccU2Vgwl3AJtIzRWhaD4XrewLJ7VfSo', hoja: 'Ventas Osuhome' },
    osumueble: { id: '1aQPU7sHhx7jsmcgiREUizT-cKvrEYs_RkutbwqjI9lE', hoja: 'Ventas Osumueble' }
  },
  // URL de la Aplicación web de Apps Script (termina en /exec). La usa la página pública de GitHub.
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwPJ4aQAhf0S4y67nzygNVJeSaf4b3eB8vwhN7S64PeMQgnFVONK7xPM6Y_TSODb-PXqA/exec',
  // Cada cuántos minutos vuelve a leer los datos
  RECARGAR_MINUTOS: 1
};
