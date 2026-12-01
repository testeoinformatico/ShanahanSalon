(() => {
    'use strict';
    const portada = document.querySelector('#login .hero-seccion');
    if (!portada) return;
    // Durante esta campaña, la medianoche de Canarias coincide con UTC.
    const inicio = Date.parse('2026-12-01T00:00:00Z');
    const fin = Date.parse('2027-01-07T00:00:00Z');
    const elementos = portada.querySelectorAll('.navidad-saludo, .navidad-adornos');
    let temporizador;

    function actualizar() {
        clearTimeout(temporizador);
        const ahora = Date.now();
        const activa = ahora >= inicio && ahora < fin;
        portada.classList.toggle('con-navidad', activa);
        elementos.forEach(elemento => { elemento.hidden = !activa; });
        if (ahora < fin) {
            const siguiente = activa ? fin : inicio;
            temporizador = setTimeout(actualizar, Math.min(siguiente - ahora, 2147483647));
        } else {
            window.removeEventListener('pageshow', actualizar);
            document.removeEventListener('visibilitychange', actualizar);
        }
    }

    window.addEventListener('pageshow', actualizar);
    document.addEventListener('visibilitychange', actualizar);
    actualizar();
})();
