const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

test('la portada activa Navidad en Canarias y recupera su diseño el 7 de enero, incluso en una pestaña abierta', t => {
    const root = path.join(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const script = fs.readFileSync(path.join(root, 'assets/navidad.js'), 'utf8');
    const dom = new JSDOM(html, {runScripts:'outside-only'});
    t.after(() => dom.window.close());
    const w = dom.window;
    let ahora = Date.parse('2026-11-30T23:59:59Z'), siguiente, espera;
    w.Date.now = () => ahora;
    w.setTimeout = (fn, ms) => { siguiente = fn; espera = ms; return 1; };
    w.clearTimeout = () => {};
    let visibilidadPortada, desconectado = false, oculta = false;
    Object.defineProperty(w.document, 'hidden', { get: () => oculta });
    w.IntersectionObserver = class {
        constructor(callback) { visibilidadPortada = visible => callback([{isIntersecting: visible}]); }
        observe(elemento) { assert.ok(elemento.matches('#login .hero-seccion')); }
        disconnect() { desconectado = true; }
    };
    w.eval(script);
    const saludo = w.document.querySelector('.navidad-saludo');
    const cabecera = w.document.querySelector('nav.topbar');
    assert.equal(cabecera.classList.contains('cabecera-navidad'), false);
    assert.equal(saludo.hidden, true);
    assert.equal(espera, 1000);
    ahora += 1000; siguiente();
    assert.equal(saludo.hidden, false);
    assert.ok(cabecera.classList.contains('cabecera-navidad'));
    assert.equal(w.document.querySelectorAll('.con-navidad .navidad-bola').length, 3);
    const portada = w.document.querySelector('.con-navidad');
    const remate = w.document.querySelector('.navidad-remate');
    assert.equal(remate.hidden, false);
    visibilidadPortada(true);
    assert.ok(portada.classList.contains('nieve-en-marcha'));
    oculta = true; w.document.dispatchEvent(new w.Event('visibilitychange'));
    assert.equal(portada.classList.contains('nieve-en-marcha'), false);
    oculta = false; w.document.dispatchEvent(new w.Event('visibilitychange'));
    assert.ok(portada.classList.contains('nieve-en-marcha'));
    visibilidadPortada(false);
    assert.equal(portada.classList.contains('nieve-en-marcha'), false);
    ahora = Date.parse('2027-01-06T23:59:59Z'); siguiente();
    assert.equal(espera, 1000);
    ahora += 1000; w.dispatchEvent(new w.Event('pageshow'));
    assert.equal(w.document.querySelector('.con-navidad'), null);
    assert.equal(saludo.hidden, true);
    assert.equal(w.document.querySelector('.navidad-adornos').hidden, true);
    assert.equal(remate.hidden, true);
    assert.equal(cabecera.classList.contains('cabecera-navidad'), false);
    assert.equal(desconectado, true);
});
