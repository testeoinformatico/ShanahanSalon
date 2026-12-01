(() => {
    'use strict';
    const portada = document.querySelector('#login .hero-seccion');
    if (!portada) return;
    const cabecera = document.querySelector('nav.topbar');
    // Durante esta campaña, la medianoche de Canarias coincide con UTC.
    const inicio = Date.parse('2026-12-01T00:00:00Z');
    const fin = Date.parse('2027-01-07T00:00:00Z');
    const elementos = document.querySelectorAll('#login .navidad-saludo, #login .navidad-adornos, #login .navidad-remate');
    let temporizador, observador;
    let portadaVisible = false;

    function actualizarNieve() {
        portada.classList.toggle('nieve-en-marcha', Boolean(observador) && portadaVisible && !document.hidden);
    }

    function actualizar() {
        clearTimeout(temporizador);
        const ahora = Date.now();
        const activa = ahora >= inicio && ahora < fin;
        cabecera?.classList.toggle('cabecera-navidad', activa);
        portada.classList.toggle('con-navidad', activa);
        elementos.forEach(elemento => { elemento.hidden = !activa; });
        if (activa && !observador && 'IntersectionObserver' in window) {
            observador = new IntersectionObserver(([entrada]) => {
                portadaVisible = entrada.isIntersecting;
                actualizarNieve();
            });
            observador.observe(portada);
        } else if (!activa && observador) {
            observador.disconnect();
            observador = null;
            portadaVisible = false;
        }
        actualizarNieve();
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
