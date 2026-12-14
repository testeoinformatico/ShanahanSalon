const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'assets/app.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'assets/core.js'), 'utf8');
const homeMotion = fs.readFileSync(path.join(root, 'assets/home-motion.js'), 'utf8');
const liquid = fs.readFileSync(path.join(root, 'assets/liquid-background.js'), 'utf8');
const services = [
    { id: 1, grupo: 'Manicura', val: 'Manicura · Color', nombre: 'Color', dur: 75, dur_txt: '1 h 15 min', precio: '25 €', orden_grupo: 1 },
    { id: 2, grupo: 'Retirada', val: 'Suplemento retirada (de otro centro)', nombre: 'Retirada de otro centro', dur: 30, dur_txt: '+30 min', precio: '+7 €', is_extra_addon: true, orden_grupo: 2 },
    { id: 3, grupo: 'Decoraciones', val: 'Flor', nombre: 'Flor', dur: 10, dur_txt: '+10 min', precio: '+3 €', is_extras_group: true, orden_grupo: 3 }
];
const profile = { id: 'client-test', nombre: 'Clienta', telefono: '000000000', visitas: 0 };
const settle = () => new Promise(resolve => setTimeout(resolve, 25));

async function fixture(options = {}) {
    const errors = [], writes = [], operations = [];
    const activeProfile = { ...profile, ...options.profile };
    const console = new VirtualConsole();
    console.on('jsdomError', error => errors.push(error.message));
    const dom = new JSDOM(html, { url: 'https://example.test/' + (options.hash || ''), runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
    const w = dom.window;
    w.structuredClone = structuredClone;
    w.scrollTo = () => {};
    w.HTMLElement.prototype.scrollIntoView = () => {};
    w.HTMLCanvasElement.prototype.getContext = () => { throw new Error('Unexpected canvas/GPU initialization'); };
    w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    w.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
    w.ResizeObserver = class { observe() {} disconnect() {} };
    w.alert = () => {};
    w.confirm = () => true;
    w.customElements.define('lottie-player', class extends w.HTMLElement { seek() {} play() {} });
    if (options.fakeAdmin) w.sessionStorage.setItem('adminAuth', 'true');
    const user = { id:profile.id, email:'clienta@example.test',user_metadata:{nombre:'Clienta',telefono:'000000000'} };
    let session = options.session ? { user } : null;
    let callback;
    const client = {
        auth: {
            getSession: async () => ({ data: { session }, error: null }),
            onAuthStateChange: cb => { callback = cb; return { data: { subscription: { unsubscribe() {} } } }; },
            signInWithPassword: async () => { session = { user }; return { data: session, error: null }; },
            getUser: async () => ({data:{user:options.currentUser || session?.user},error:null}),
            signOut: async () => { session = null; callback?.('SIGNED_OUT'); return { error: null }; }
        },
        from(table) {
            let mutation = null, payload, single = false, filter, cursor, exactCount = false;
            const query = {
                select(columns, config) { exactCount = config?.count === 'exact'; return query; },
                gt(column, value) { cursor = value; return query; },
                eq() { return query; }, neq() { return query; }, order() { return query; }, limit() { return query; },
                or(value) { filter = value; return query; },
                maybeSingle() { single = true; return query; }, single() { single = true; return query; },
                insert(value) { mutation = 'insert'; payload = value; return query; },
                update(value) { mutation = 'update'; payload = value; return query; },
                delete() { mutation = 'delete'; return query; },
                then(resolve, reject) {
                    if (mutation) writes.push({ table, mutation, payload });
                    if (exactCount && options.adminPage) return Promise.resolve(options.adminPage(table, cursor)).then(resolve, reject);
                    if (table === 'salon_movimientos' && options.rewardRead) return Promise.resolve(options.rewardRead(filter)).then(resolve, reject);
                    if (table === 'clientas' && single && !mutation && options.profileRead) return Promise.resolve(options.profileRead()).then(resolve,reject);
                    const error = table === 'dias_disponibles' && options.failAvailability ? { message: 'offline' }
                        : mutation && options.failWrites ? { message: 'write rejected' } : null;
                    const data = table === 'servicios' ? (options.services || services) : table === 'clientas' ? (single ? activeProfile : [activeProfile])
                        : table === 'admins' ? (single ? (options.admin ? {id:profile.id} : null) : [])
                        : table === 'dias_disponibles' ? (options.blocks || [])
                        : table === 'citas' && !mutation ? (options.appointments || []) : mutation ? { id: 1 } : [];
                    return Promise.resolve({ data, error }).then(resolve, reject);
                }
            };
            return query;
        },
        rpc: async (name,args) => {
            if (name === 'salon_leer_horario') return options.failSchedule ? {error:{message:'offline',code:options.scheduleErrorCode}} : {data:options.schedule || require('../assets/core.js').defaultSchedule(),error:null};
            if (name === 'salon_operar') {
                operations.push(args);
                return options.operation ? options.operation(args,operations.length) : {data:{id:1,visitas:1},error:null};
            }
            return { data: [], error: options.failOccupancy ? { message: 'offline' } : null };
        },
        storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) }
    };
    w.supabase = { createClient: () => client };
    w.eval(core);
    w.eval(app + '\n' + fs.readFileSync(path.join(root,'assets/schedule-editor.js'),'utf8'));
    w.eval(homeMotion);
    w.eval(liquid);
    await settle();
    return { w, dom, errors, writes, client, operations, emitAuth(event,next) {
        if (next !== undefined) session = next;
        callback?.(event,session);
    } };
}

test('app renders catalog and navigates without a GPU context when reduced motion is enabled', async t => {
    const f = await fixture({ hash: '#precios' }); t.after(() => f.dom.window.close());
    assert.deepEqual(f.errors, []);
    assert.equal(f.w.document.getElementById('gl'), null);
    assert.equal(f.w.document.getElementById('liquidBackground').hidden, true);
    assert.equal(f.w.document.getElementById('vistaPrecios').style.display, 'flex');
    assert.match(f.w.document.getElementById('publicServicioGrid').textContent, /25 €/);
    f.w.mostrarVista('vistaResenas');
    assert.equal(f.w.location.hash, '#resenas');
    f.w.history.back(); await settle();
    assert.equal(f.w.document.getElementById('vistaPrecios').style.display, 'flex');
});

test('failed availability never displays reservable times', async t => {
    const f = await fixture({ hash: '#reservar', failAvailability: true }); t.after(() => f.dom.window.close());
    assert.equal(f.w.document.querySelectorAll('.time-slot:not([disabled])').length, 0);
    assert.match(f.w.document.getElementById('timeSlots').textContent, /No se pudo verificar/);
    assert.doesNotMatch(f.w.document.getElementById('latHuecosCuerpo').textContent, /Estos días están completos/);
    assert.deepEqual(f.writes, []);
});

test('stored admin UI flag grants no admin view', async t => {
    const f = await fixture({ hash: '#salon', fakeAdmin: true }); t.after(() => f.dom.window.close());
    assert.equal(f.w.document.getElementById('vistaAdmin').style.display, 'none');
    assert.equal(f.w.document.getElementById('vistaAccesoAdmin').style.display, 'flex');
});

test('root opens the homepage while keeping the authenticated customer session', async t => {
    const f = await fixture({ session: true }); t.after(() => f.dom.window.close());
    assert.equal(f.w.document.getElementById('login').style.display, 'flex');
    assert.equal(f.w.document.getElementById('vistaCliente').style.display, 'none');
    assert.equal(f.w.location.hash, '');
    assert.equal(f.w.document.getElementById('clienteNombre').textContent, 'Clienta');
    f.w.mostrarVista('vistaCliente');
    await settle();
    assert.equal(f.w.document.getElementById('vistaCliente').style.display, 'flex');
    assert.deepEqual(f.errors, []);
});

test('root opens the homepage for a saved admin session too', async t => {
    const f=await fixture({session:true,admin:true});t.after(()=>f.dom.window.close());
    assert.equal(f.w.document.getElementById('login').style.display,'flex');
    assert.equal(f.w.document.getElementById('vistaAdmin').style.display,'none');
    assert.equal(f.w.location.hash,'');
    f.w.mostrarVista('vistaAdmin');
    await settle();
    assert.equal(f.w.document.getElementById('vistaAdmin').style.display,'block');
});

test('explicit account and admin links still open their requested destination', async t => {
    for (const [hash,admin,id] of [['#mi-cuenta',false,'vistaCliente'],['#salon',true,'vistaAdmin']]) {
        const f=await fixture({session:true,admin,hash});t.after(()=>f.dom.window.close());
        assert.equal(f.w.document.getElementById(id).style.display,admin?'block':'flex');
        assert.equal(f.w.location.hash,hash);
    }
});

async function loginFixture(w) {
    w.document.getElementById('loginUsuario').value='clienta@example.test';
    w.document.getElementById('loginPass').value='test-only';
    await w.iniciarSesionCliente();
    await settle();
}
test('missing profile is completed explicitly using the authenticated identity, without loyalty writes',async t=>{
    let row=null;
    const f=await fixture({profileRead:()=>({data:row,error:null})}); t.after(()=>f.dom.window.close());
    await loginFixture(f.w);
    assert.equal(f.w.document.getElementById('completarFicha').hidden,false);
    assert.deepEqual(f.writes,[]);
    let reads=0;
    const from=f.client.from.bind(f.client);
    f.client.from=table=>{
        const q=from(table);
        if(table==='clientas'){ const insert=q.insert; q.insert=p=>{row={...p,visitas:0};reads++;return insert(p);}; }
        return q;
    };
    await Promise.all([f.w.guardarFichaPropia(),f.w.guardarFichaPropia()]);await settle();
    assert.equal(reads,1);
    assert.deepEqual(JSON.parse(JSON.stringify(f.writes[0].payload)),{id:profile.id,usuario:'clienta@example.test',nombre:'Clienta',telefono:'000000000'});
    assert.equal(f.w.document.getElementById('vistaCliente').style.display,'flex');
});
test('profile read failure is retried without treating a database error as a missing record',async t=>{
    let calls=0;
    const f=await fixture({profileRead:()=>{calls++;return {status:503,error:{message:'unavailable'}};}});t.after(()=>f.dom.window.close());
    await loginFixture(f.w);
    assert.equal(calls,2);assert.equal(f.w.document.getElementById('completarFicha').hidden,true);
    assert.match(f.w.document.body.textContent,/no se pudo consultar tu ficha/i);assert.deepEqual(f.writes,[]);
});
test('profile appearing in another tab keeps its stamps and is never overwritten',async t=>{
    let row=null;
    const f=await fixture({profileRead:()=>({data:row,error:null})});t.after(()=>f.dom.window.close());
    await loginFixture(f.w);row={...profile,visitas:8};
    await f.w.guardarFichaPropia();await settle();
    assert.deepEqual(f.writes,[]);assert.equal(f.w.document.getElementById('stampCountText').textContent,'8');
});
test('changed identity cannot create a profile under the previous login',async t=>{
    const f=await fixture({profileRead:()=>({data:null,error:null}),currentUser:{id:'different',email:'other@example.test'}});t.after(()=>f.dom.window.close());
    await loginFixture(f.w);await f.w.guardarFichaPropia();
    assert.deepEqual(f.writes,[]);assert.equal(f.w.document.getElementById('completarFicha').hidden,true);
});
test('guest keeps selected service, day and hour when signing in', async t => {
    const f = await fixture(); t.after(() => f.dom.window.close());
    const date = new Date(); date.setDate(date.getDate() + 2);
    const iso = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    f.w.reservarHueco(iso, '09:00'); await settle();
    const option = f.w.document.querySelector('#servicioGrid .servicio-opcion');
    f.w.selSrvAcc('Manicura · Color', 75, 25, 'Manicura', option);
    await f.w.enviarReserva();
    assert.match(f.w.document.getElementById('loginTitulo').textContent, /reservar/i);
    f.w.document.getElementById('loginUsuario').value = 'test@example.test';
    f.w.document.getElementById('loginPass').value = 'test-only';
    await f.w.iniciarSesionCliente(); await settle();
    assert.equal(f.w.document.getElementById('vistaReservar').style.display, 'flex');
    assert.equal(f.w.document.getElementById('pickedTimeLabel').textContent, '09:00 h');
    assert.match(f.w.document.getElementById('pickedServiceLabel').textContent, /Color/);
    assert.deepEqual(f.writes, []);
});

test('failed database writes reject the checked operation', async t => {
    const f = await fixture({ failWrites: true }); t.after(() => f.dom.window.close());
    await assert.rejects(f.w.checked(f.client.from('clientas').update({ visitas: 1 }).eq('id', 'test').select('id').single()), error => error.message === 'write rejected');
});

test('booking submits the withdrawal price and duration from the catalog', async t => {
    const f = await fixture({ session: true }); t.after(() => f.dom.window.close());
    const date = new Date(); date.setDate(date.getDate() + 2);
    const iso = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    f.w.reservarHueco(iso, '09:00'); await settle();
    f.w.selSrvAcc('Manicura · Color', 75, 25, 'Manicura', f.w.document.querySelector('#servicioGrid .servicio-opcion'));
    const saving = f.w.enviarReserva();
    assert.match(f.w.document.getElementById('retiradaOtroLabel').textContent, /7 € \/ \+30 min/);
    f.w.resolverRetirada('otro');
    await saving;
    const booking = f.writes.find(write => write.table === 'citas').payload[0];
    assert.equal(booking.precio, 32);
    assert.equal(booking.duracion_minutos, 105);
    assert.equal(booking.fecha, iso);
    assert.equal(booking.hora, '09:00');
    assert.equal(booking.cliente_id, profile.id);
    assert.deepEqual(f.errors, []);
});

test('Acrygel ofrece Talla M solo como extra y mantiene 150 minutos al cobrar 57 €', async t => {
    const grupo = 'Extensión con Acrygel';
    const base = 'Extensión en uña mordida';
    const db = new (require('@electric-sql/pglite').PGlite)();
    t.after(() => db.close());
    await db.exec(`CREATE TABLE servicios (id serial PRIMARY KEY, grupo text, nombre text, val text,
        dur integer, dur_txt text, precio text, descrip text, is_extra_addon boolean, is_extras_group boolean,
        orden_grupo integer, orden_item integer)`);
    const sql = fs.readFileSync(path.join(root, 'docs/extension-acrygel.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const { rows } = await db.query('SELECT * FROM servicios ORDER BY orden_item');
    assert.equal(rows.length, 2);
    const cita = { ...exampleAppointment, servicio: base + ' + Talla M', precio:57, duracion_minutos:150 };
    const f = await fixture({session:true, admin:true, appointments:[cita], services:[...services, ...rows]});
    t.after(() => f.dom.window.close());
    const w = f.w, doc = w.document;
    w.renderPublicServicios();
    const precios = [...doc.querySelectorAll('#publicServicioGrid .servicio-grupo')].find(el => el.textContent.includes(grupo));
    assert.match(precios.textContent, /Extensión en uña mordida[\s\S]*50 €[\s\S]*2 h 30 min[\s\S]*Talla M[\s\S]*\+7 €/);
    w.reservarHueco('2030-01-02','09:00'); await settle();
    const opcion = [...doc.querySelectorAll('#servicioGrid .servicio-opcion')].find(el => el.textContent.includes(base));
    assert.ok(opcion);
    assert.doesNotMatch(doc.getElementById('servicioGrid').textContent, /Talla M/);
    w.selSrvAcc('Manicura · Color',75,25,'Manicura',opcion);
    assert.doesNotMatch(doc.getElementById('extrasGrid').textContent, /Talla M/);
    w.selSrvAcc(base,150,50,grupo,opcion);
    const talla = [...doc.querySelectorAll('#extrasGrid button')].find(el => el.textContent.includes('Talla M'));
    assert.ok(talla);
    assert.equal(w.getTotalPrecio(),50);
    w.selExtraAcc('Talla M',0,7,talla);
    const saving = w.enviarReserva(); w.resolverRetirada('nada'); await saving;
    const booking = f.writes.find(write => write.table === 'citas').payload[0];
    assert.equal(booking.servicio, cita.servicio);
    assert.equal(booking.precio,57);
    assert.equal(booking.duracion_minutos,150);
    await w.cargarDatosAdmin();
    w.abrirEditarCita(cita.id); w.edToggleServicios();
    const edit = doc.querySelector('#editServicioGrid [data-val="Talla M"]');
    assert.ok(edit.classList.contains('selected'));
    edit.click();
    assert.equal(w.edPrecioTotal(),50);
    assert.equal(w.edDuracionTotal(),150);
    w.abrirNuevaCita();
    const salon = doc.getElementById('ncServicioGrid');
    assert.doesNotMatch(salon.textContent, /Talla M/);
    salon.querySelector('[data-val="' + base + '"]').click();
    salon.querySelector('[data-extra="Talla M"]').click();
    assert.ok(salon.querySelector('[data-extra="Talla M"]').classList.contains('selected'));
    salon.querySelector('[data-val="Manicura · Color"]').click();
    assert.doesNotMatch(salon.textContent, /Talla M/);
});

test('failed occupancy lookup leaves all time slots unavailable', async t => {
    const f = await fixture({ failOccupancy: true }); t.after(() => f.dom.window.close());
    const date = new Date(); date.setDate(date.getDate() + 2);
    const iso = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    f.w.reservarHueco(iso, '09:00'); await settle();
    f.w.selSrvAcc('Manicura · Color', 75, 25, 'Manicura', f.w.document.querySelector('#servicioGrid .servicio-opcion'));
    assert.equal(f.w.document.querySelectorAll('.time-slot:not([disabled])').length, 0);
    assert.deepEqual(f.writes, []);
});

const exampleAppointment = {id:42,cliente_id:profile.id,nombre_cliente:'Clienta',telefono:'000000000',
    fecha:'2030-01-01',hora:'09:00:00',duracion_minutos:75,precio:25,servicio:'Manicura · Color',estado:'confirmada'};

test('el historial de cada clienta incluye todas las páginas y cuenta solo citas completadas vinculadas a su cuenta', async t => {
    const cita = { ...exampleAppointment, fecha:'2026-02-10', estado:'completada' };
    const perfiles = [{...profile,visitas:9},{...profile,id:'otra'}, {...profile,id:'sin-citas',nombre:'Sin citas'}];
    const reservas = [
        {...cita,id:1,fecha:'2026-01-01',precio:null,servicio:'Primer servicio'},
        {...cita,id:2,cliente_id:'otra',servicio:'Otra cuenta con el mismo nombre'},
        {...cita,id:3,cliente_id:null,servicio:'Cita sin vínculo'},
        {...cita,id:4,servicio:'Nivelación + Talla M',precio:0},
        {...cita,id:5,estado:'cancelada',hora:'11:15:00'},
        {...cita,id:6,estado:'confirmada',fecha:'2026-02-11'},
        {...cita,id:7,estado:null,fecha:'2026-02-12'}
    ];
    const adminPage = (table, cursor) => {
        const filas = (table === 'citas' ? reservas : perfiles).filter(f => cursor == null || f.id > cursor);
        return {data:filas.slice(0,2), count:filas.length};
    };
    const f = await fixture({session:true,admin:true,adminPage});
    t.after(()=>f.dom.window.close());
    const w=f.w, doc=w.document, ficha=doc.getElementById('historialClienta');
    ficha.showModal = () => ficha.setAttribute('open','');
    ficha.close = () => ficha.removeAttribute('open');
    await w.cargarDatosAdmin();
    assert.match(doc.querySelector('#tablaClientes tbody').textContent,/Ver historial · 2 visitas/);
    w.abrirHistorialClienta(profile.id);
    const campos = () => [...ficha.querySelectorAll('dd')].map(e=>e.textContent);
    assert.deepEqual(campos(),['2','10 feb 2026']);
    assert.equal(ficha.querySelectorAll('li').length,5);
    assert.match(ficha.querySelector('li').textContent,/pendiente/);
    assert.match(ficha.querySelectorAll('li')[2].textContent,/11:15.*cancelada/s);
    assert.match(ficha.querySelectorAll('li')[3].textContent,/Nivelación \+ Talla M.*1h 15min.*0 €/s);
    assert.doesNotMatch(ficha.textContent,/Otra cuenta|Cita sin vínculo/);
    reservas[3].estado='cancelada';
    await w.cargarDatosAdmin();
    assert.deepEqual(campos(),['1','1 ene 2026']);
    w.abrirHistorialClienta('sin-citas');
    assert.deepEqual(campos(),['0','Sin visitas']);
    assert.match(ficha.textContent,/Aún no hay citas/);
    f.emitAuth('SIGNED_OUT',null);
    assert.equal(ficha.open,false);
    w.abrirHistorialClienta(profile.id);
    assert.equal(ficha.open,false);
    assert.equal(doc.getElementById('historialClientaContenido').textContent,'');
    assert.deepEqual(f.writes,[]);
});

test('admin completion sends one atomic operation for double clicks and never writes stamps directly', async t => {
    const f=await fixture({admin:true,session:true,appointments:[exampleAppointment]}); t.after(()=>f.dom.window.close());
    await f.w.cargarDatosAdmin();
    await Promise.all([f.w.completarCita(42),f.w.completarCita(42)]);
    assert.equal(f.operations.length,1);
    assert.equal(f.operations[0].p_tipo,'guardar_cita');
    assert.equal(f.operations[0].p_datos.antes.id,42);
    assert.equal(f.operations[0].p_datos.cita.estado,'completada');
    assert.deepEqual(f.writes,[]);
});

test('lost network response keeps the same idempotency key on retry', async t => {
    const f=await fixture({operation:async(args,n)=> n===1 ? {error:{message:'Failed to fetch'}} : {data:{id:42},error:null}});
    t.after(()=>f.dom.window.close());
    const request={id:42,cita:{estado:'completada'}};
    await assert.rejects(f.w.operacionSalon('guardar_cita',request));
    await f.w.operacionSalon('guardar_cita',request);
    assert.equal(f.operations.length,2);
    assert.equal(f.operations[0].p_operacion,f.operations[1].p_operacion);
    assert.deepEqual(f.writes,[]);
});

test('ambiguous legacy reversal asks before preserving the card', async t => {
    const f=await fixture({operation:async(args,n)=>n===1 ? {error:{hint:'CONFIRMAR_SIN_SELLO',message:'Revisar tarjeta antigua'}} : {data:{id:42},error:null}});
    t.after(()=>f.dom.window.close());
    const pending=f.w.operacionSalon('eliminar_cita',{id:42});
    await settle();
    assert.match(f.w.document.getElementById('confirmMsg').textContent,/tarjeta antigua/);
    assert.equal(f.operations.length,1);
    f.w.closeConfirm(true);
    await pending;
    assert.equal(f.operations[1].p_datos.conservar_sellos,true);
    assert.deepEqual(f.writes,[]);
});

test('full card shows redemption and requires confirmation', async t => {
    const f=await fixture({admin:true,session:true,profile:{visitas:10}}); t.after(()=>f.dom.window.close());
    await f.w.cargarDatosAdmin();
    assert.match(f.w.document.body.textContent,/Canjear regalo/);
    const pending=f.w.canjearRegalo(profile.id);
    await settle();
    assert.equal(f.operations.length,0);
    f.w.closeConfirm(true);
    await pending;
    assert.equal(f.operations[0].p_tipo,'ajustar_sellos');
    assert.equal(f.operations[0].p_datos.accion,'canjear');
    assert.equal(f.operations[0].p_datos.antes,10);
    assert.deepEqual(f.writes,[]);
});

test('manual guest selection creates no invalid Auth profile',async t=>{
    const f=await fixture(); t.after(()=>f.dom.window.close());
    f.w.document.getElementById('ncNewNombre').value='Invitada';
    f.w.document.getElementById('ncNewTelef').value='000000001';
    await f.w.ncCrearYUsarCliente();
    assert.equal(f.w.document.getElementById('ncScName').textContent,'Invitada');
    assert.deepEqual(f.writes,[]);
});

test('admin confirms blocked off-hours booking; cancellation sends nothing; exact manual time is retained',async t=>{
    const f=await fixture({admin:true,session:true,blocks:[{tipo:'dia_bloqueado',valor:'2030-01-06'}]});
    t.after(()=>f.dom.window.close());
    await f.w.cargarDatosAdmin();
    f.w.abrirNuevaCita('2030-01-06','07:10');
    f.w.ncSetClient(profile);
    f.w.document.querySelector('#ncServicioGrid .nc-servicio-opcion:not(.nc-extra-addon)').click();
    let pending=f.w.guardarNuevaCita(); await settle();
    assert.match(f.w.document.getElementById('confirmMsg').textContent,/excepcional/);
    f.w.closeConfirm(false); await pending;
    assert.equal(f.operations.length,0);
    pending=f.w.guardarNuevaCita(); await settle(); f.w.closeConfirm(true); await pending;
    assert.equal(f.operations.length,1);
    assert.equal(f.operations[0].p_datos.cita.hora,'07:10');
    assert.equal(f.operations[0].p_datos.cita.fecha,'2030-01-06');
});

test('non-admin cannot use manual booking; failed schedule load closes public calendar',async t=>{
    const f=await fixture({session:true,failSchedule:true});t.after(()=>f.dom.window.close());
    f.w.abrirNuevaCita(); await f.w.guardarNuevaCita();
    assert.equal(f.operations.length,0);
    assert.equal(f.w.isDiaDisponible('2030-01-01'),false);
});

test('public slots follow custom hours and editor validates without writing invalid ranges',async t=>{
    const schedule=require('../assets/core.js').defaultSchedule();schedule.semana[2]=[[480,600]];schedule.paso=15;
    const f=await fixture({admin:true,session:true,schedule});t.after(()=>f.dom.window.close());
    f.w.reservarHueco('2030-01-01','08:00'); await settle();
    f.w.selSrvAcc('Manicura · Color',75,25,'Manicura',f.w.document.querySelector('#servicioGrid .servicio-opcion'));
    f.w.renderTimeSlots();
    assert.deepEqual([...f.w.document.querySelectorAll('#timeSlots .time-slot')].map(el=>el.dataset.time),['08:00','08:15','08:30','08:45','09:00','09:15','09:30','09:45']);
    f.w.renderHorarioEditor();
    assert.equal(f.w.document.querySelectorAll('[data-schedule-key]').length,7);
    f.w.document.querySelector('[data-end]').value='07:00';
    await f.w.guardarHorarioSalon();
    assert.equal(f.operations.length,0);
});

test('missing schedule RPC keeps reservations closed instead of inventing default hours',async t=>{
    const f=await fixture({failSchedule:true,scheduleErrorCode:'PGRST202'});t.after(()=>f.dom.window.close());
    assert.equal(f.w.isDiaDisponible('2030-01-01'),false);
});

test('reactivating a cancelled appointment in closed hours requires confirmation',async t=>{
    const cita={id:71,cliente_id:profile.id,nombre_cliente:profile.nombre,telefono:profile.telefono,
        fecha:'2030-01-06',hora:'07:10:00',duracion_minutos:30,servicio:'Color',precio:25,estado:'cancelada'};
    const f=await fixture({session:true,admin:true,appointments:[cita]});t.after(()=>f.dom.window.close());
    await f.w.cargarDatosAdmin();
    f.w.abrirEditarCita(71);f.w.setEditEstado('confirmada');
    const saving=f.w.guardarEdicionCita();await settle();
    const writesBeforeConfirmation=f.operations.length;
    f.w.closeConfirm(false);await saving;
    assert.equal(writesBeforeConfirmation,0);
    assert.equal(f.operations.length,0);
});

test('hour blocks show their full 30-minute coverage and detect partial appointment overlaps',async t=>{
    const date=new Date(),iso=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    const schedule=require('../assets/core.js').defaultSchedule();schedule.paso=15;
    const f=await fixture({session:true,admin:true,schedule,blocks:[{id:1,tipo:'hora_bloqueada',valor:iso+'T09:00'}],
        appointments:[{id:72,fecha:iso,hora:'10:10:00',duracion_minutos:30,estado:'confirmada'}]});
    t.after(()=>f.dom.window.close());await f.w.cargarDatosAdmin();
    f.w.document.querySelector(`#hCalGrid [data-iso="${iso}"]`).click();
    const button=time=>f.w.document.querySelector(`#horasSlotsManana [data-t="${time}"]`);
    assert.equal(button('09:00').disabled,false);
    assert.equal(button('09:15').disabled,true);
    assert.match(button('09:15').textContent,/BLOQUEADA/);
    assert.equal(button('09:30').disabled,false);
    assert.equal(button('10:00').disabled,true);
});

test('reactivation checks fresh occupancy and never writes over another appointment',async t=>{
    const cancelled={id:71,fecha:'2030-01-01',hora:'09:00:00',duracion_minutos:30,estado:'cancelada'};
    const occupied={id:72,fecha:'2030-01-01',hora:'09:15:00',duracion_minutos:30,estado:'confirmada'};
    const f=await fixture({session:true,admin:true,appointments:[cancelled,occupied]});t.after(()=>f.dom.window.close());
    await f.w.cargarDatosAdmin();await f.w.cambiarEstadoCita(71,'confirmada');
    assert.equal(f.operations.length,0);
    assert.match(f.w.document.body.textContent,/coincide con otra cita/);
});

test('concurrent appointment conflict gives a usable message without leaking SQL details',async t=>{
    const f=await fixture({session:true,admin:true,operation:()=>({error:{code:'23P01',message:'exclusion constraint citas_sin_solapamientos'}})});
    t.after(()=>f.dom.window.close());
    await assert.rejects(f.w.guardarCitaSalon(null,{fecha:'2030-01-01',hora:'09:00'}),/se acaba de ocupar/);
});

test('recovery uses Supabase Auth and failed delivery never shows the success step',async t=>{
    const f=await fixture();t.after(()=>f.dom.window.close());
    let calls=0;let finish;
    f.client.auth.resetPasswordForEmail=email=>{calls++;assert.equal(email,'clienta@example.test');return new Promise(resolve=>finish=resolve);};
    f.w.document.getElementById('loginUsuario').value=' Clienta@Example.test ';
    f.w.solicitarRecuperacion();
    const pending=f.w.enviarRecuperacion();await f.w.enviarRecuperacion();
    assert.equal(calls,1);finish({error:{status:429,code:'over_email_send_rate_limit'}});await pending;
    assert.equal(f.w.document.getElementById('recoveryStep2').style.display,'none');
    assert.match(f.w.document.body.textContent,/Espera un minuto/);
    f.client.auth.resetPasswordForEmail=async()=>({error:null});
    await f.w.enviarRecuperacion();
    assert.equal(f.w.document.getElementById('recoveryStep2').style.display,'block');
    assert.equal(f.w.verificarCodigoRecuperacion,undefined);
    assert.deepEqual(f.writes,[]);
});

test('ordinary account password changes preserve spaces, survive notification failure and keep the session',async t=>{
    const f=await fixture({session:true,hash:'#mi-cuenta'});t.after(()=>f.dom.window.close());
    let updates=0,signouts=0;
    f.client.auth.updateUser=async args=>{updates++;assert.equal(args.password,'  valid-password  ');return {data:{user:{email:'clienta@example.test'}},error:null};};
    f.client.auth.signOut=async()=>{signouts++;return {error:null};};
    f.client.rpc=async()=>{throw Error('notification service unavailable');};
    f.w.document.getElementById('inputNuevaClave').value='  valid-password  ';
    f.w.document.getElementById('inputNuevaClaveConfirm').value='different';
    await f.w.procesarCambioClave();assert.equal(updates,0);
    f.w.document.getElementById('inputNuevaClaveConfirm').value='  valid-password  ';
    await Promise.all([f.w.procesarCambioClave(),f.w.procesarCambioClave()]);
    assert.equal(updates,1);assert.equal(signouts,0);
    assert.equal(f.w.document.getElementById('inputNuevaClave').value,'');
    assert.equal(f.w.document.getElementById('modalClaveOk').classList.contains('show'),true);
});

test('recovery event works without a URL hash and closes only the recovery session after saving',async t=>{
    const f=await fixture({session:true});t.after(()=>f.dom.window.close());
    f.emitAuth('PASSWORD_RECOVERY');await settle();
    assert.equal(f.w.document.getElementById('modalCambiarClave').classList.contains('show'),true);
    let signout;
    f.client.auth.updateUser=async()=>({data:{user:{email:'clienta@example.test'}},error:null});
    f.client.auth.signOut=async args=>{signout=args;f.emitAuth('SIGNED_OUT',null);return {error:null};};
    f.w.document.getElementById('inputNuevaClave').value='new-password';
    f.w.document.getElementById('inputNuevaClaveConfirm').value='new-password';
    await f.w.procesarCambioClave();await settle();
    assert.equal(signout.scope,'local');
    assert.equal(f.w.document.getElementById('loginUsuario').value,'clienta@example.test');
    assert.equal(f.w.document.getElementById('modalClaveOk').classList.contains('show'),true);
});

test('login failures distinguish invalid credentials and unconfirmed email; resending opens verification',async t=>{
    const f=await fixture();t.after(()=>f.dom.window.close());
    f.client.auth.signInWithPassword=async()=>({error:{code:'invalid_credentials'}});
    await loginFixture(f.w);
    assert.match(f.w.document.body.textContent,/Correo o contraseña incorrectos/);
    assert.equal(f.w.document.getElementById('confirmacionPendiente').hidden,true);
    f.client.auth.signInWithPassword=async()=>({error:{code:'email_not_confirmed'}});
    await loginFixture(f.w);
    assert.equal(f.w.document.getElementById('confirmacionPendiente').hidden,false);
    let resend;
    f.client.auth.resend=async args=>{resend=args;return {error:null};};
    await f.w.reenviarConfirmacion(true);
    assert.equal(resend.type,'signup');assert.equal(resend.email,'clienta@example.test');
    assert.equal(f.w.document.getElementById('regStepOTP').style.display,'block');
});

test('admin login passes the exact password and prevents simultaneous submissions',async t=>{
    const f=await fixture({admin:true});t.after(()=>f.dom.window.close());
    let calls=0,finish;
    f.client.auth.signInWithPassword=args=>{calls++;assert.equal(args.email,'salon@example.test');assert.equal(args.password,' space-password ');return new Promise(resolve=>finish=resolve);};
    f.w.document.getElementById('adminUser').value=' Salon@Example.test ';
    f.w.document.getElementById('adminPass').value=' space-password ';
    const pending=f.w.loginAdmin();await f.w.loginAdmin();
    assert.equal(calls,1);finish({data:{user:{id:profile.id}},error:null});await pending;await settle();
    assert.equal(f.w.document.getElementById('vistaAdmin').style.display,'block');
});

test('el salón ve los hitos ya guardados, recibe los nuevos una vez y limpia los avisos al salir', async t => {
    const fila = { id: 21, fecha: '2026-12-01T10:00:00Z', despues: 5, clientas: { nombre: 'Prueba' } };
    let premios = [fila], filtro, pendiente;
    const f = await fixture({session:true, admin:true, hash:'#salon', rewardRead: value => {
        filtro = value;
        return pendiente || { data: premios };
    }});
    t.after(() => f.dom.window.close());
    const doc = f.w.document;
    assert.equal(filtro, 'and(antes.lt.5,despues.eq.5),and(antes.lt.10,despues.eq.10)');
    assert.match(doc.getElementById('bonosResumen').textContent, /Prueba · 5 sellos · 20 %/);
    premios = [{ ...fila, id: 30, despues: 10 }, fila];
    await f.w.actualizarAvisosBonos();
    await f.w.actualizarAvisosBonos();
    assert.equal(doc.querySelectorAll('#bonosLista li').length, 2);
    assert.match(doc.querySelector('.aviso-bono').textContent, /diseño de regalo/);
    assert.equal(doc.querySelectorAll('.aviso-bono').length, 1);
    let terminar;
    pendiente = new Promise(resolve => { terminar = resolve; });
    const lectura = f.w.actualizarAvisosBonos();
    f.emitAuth('SIGNED_OUT', null);
    terminar({ data: premios }); await lectura;
    assert.equal(doc.getElementById('bonosLista').childElementCount, 0);
    assert.equal(doc.querySelector('.aviso-bono'), null);
});

test('una clienta no consulta avisos de bonos del salón', async t => {
    let consultas = 0;
    const f = await fixture({session:true, hash:'#salon', rewardRead: () => { consultas++; return {data:[]}; }});
    t.after(() => f.dom.window.close());
    await f.w.actualizarAvisosBonos();
    assert.equal(consultas, 0);
});

function fillRegistration(w) {
    for(const [id,value] of Object.entries({citaNombre:'Clienta',citaTelefono:'000000000',citaEmail:'clienta@example.test',citaClave:'test-password',citaClaveConfirm:'test-password'}))w.document.getElementById(id).value=value;
    w.document.getElementById('aceptoPrivacidad').checked=true;
}

test('duplicate signup response never claims an email was sent',async t=>{
    const f=await fixture();t.after(()=>f.dom.window.close());fillRegistration(f.w);
    f.client.auth.signUp=async()=>({data:{user:{identities:[]},session:null},error:null});
    await f.w.crearCuenta();
    assert.equal(f.w.document.getElementById('regStepOTP').style.display,'none');
    assert.match(f.w.document.getElementById('regErrorMsg').textContent,/No necesitas crear otra/);
});

test('six-digit registration code and repeat clicks verify once using the original email',async t=>{
    const f=await fixture({session:true});t.after(()=>f.dom.window.close());fillRegistration(f.w);
    f.client.auth.signUp=async()=>({data:{user:{id:profile.id,identities:[{}]},session:null},error:null});
    await f.w.crearCuenta();
    f.w.document.getElementById('citaEmail').value='different@example.test';
    const inputs=[...f.w.document.querySelectorAll('#regOtpContainer .otp-digit')];
    inputs.forEach((input,i)=>input.value=i<6?String(i):'');
    let calls=0,finish;
    f.client.auth.verifyOtp=args=>{calls++;assert.equal(args.email,'clienta@example.test');assert.equal(args.token,'012345');return new Promise(resolve=>finish=resolve);};
    const pending=f.w.verificarRegistroOTP();await f.w.verificarRegistroOTP();
    assert.equal(calls,1);finish({data:{},error:null});await pending;
    assert.equal(f.w.document.getElementById('vistaCliente').style.display,'flex');
    assert.equal(f.w.document.getElementById('modalRegistroOk').classList.contains('show'),true);
});

test('signup with an immediate session does not ask for an impossible confirmation code',async t=>{
    const f=await fixture({session:true});t.after(()=>f.dom.window.close());fillRegistration(f.w);
    f.client.auth.signUp=async()=>({data:{user:{id:profile.id,identities:[{}]},session:{user:{id:profile.id}}},error:null});
    await f.w.crearCuenta();
    assert.equal(f.w.document.getElementById('regStepOTP').style.display,'none');
    assert.equal(f.w.document.getElementById('vistaCliente').style.display,'flex');
});

test('signing out while the profile loads cannot restore the previous account',async t=>{
    let finish;
    const f=await fixture({profileRead:()=>new Promise(resolve=>finish=resolve)});t.after(()=>f.dom.window.close());
    const pending=loginFixture(f.w);await settle();
    f.emitAuth('SIGNED_OUT',null);
    finish({data:profile,error:null});await pending;await settle();
    assert.equal(f.w.document.getElementById('vistaCliente').style.display,'none');
    assert.equal(f.w.document.getElementById('clienteNombre').textContent,'');
});

test('expired recovery links produce a useful message and are removed from the URL',async t=>{
    const f=await fixture({hash:'#error=access_denied&error_code=otp_expired'});t.after(()=>f.dom.window.close());
    assert.match(f.w.document.body.textContent,/Solicita uno nuevo/);
    assert.equal(f.w.location.hash,'');
});

test('a failed password update keeps the form open without success or signout',async t=>{
    const f=await fixture({session:true});t.after(()=>f.dom.window.close());
    f.emitAuth('PASSWORD_RECOVERY');await settle();
    let signouts=0;
    f.client.auth.updateUser=async()=>({error:{code:'weak_password'}});
    f.client.auth.signOut=async()=>{signouts++;return {error:null};};
    f.w.document.getElementById('inputNuevaClave').value='test-password';
    f.w.document.getElementById('inputNuevaClaveConfirm').value='test-password';
    await f.w.procesarCambioClave();
    assert.equal(signouts,0);
    assert.equal(f.w.document.getElementById('modalCambiarClave').classList.contains('show'),true);
    assert.equal(f.w.document.getElementById('modalClaveOk').classList.contains('show'),false);
});

test('a sign-in from another tab clears the previous profile and loads the new identity',async t=>{
    let row={...profile,visitas:8};
    const f=await fixture({session:true,hash:'#mi-cuenta',profileRead:()=>({data:row,error:null})});t.after(()=>f.dom.window.close());
    row={id:'another-client',nombre:'Nueva clienta',telefono:'111111111',visitas:2};
    f.emitAuth('SIGNED_IN',{user:{id:row.id,email:'other@example.test'}});
    assert.equal(f.w.document.getElementById('clienteNombre').textContent,'');
    await settle();
    assert.equal(f.w.document.getElementById('clienteNombre').textContent,'Nueva clienta');
    assert.equal(f.w.document.getElementById('stampCountText').textContent,'2');
    assert.deepEqual(f.errors,[]);
});

test('appointment service editor treats catalog group names as text', async t => {
    const group = '<img src=x onerror="window.catalogInjected=true">';
    const f = await fixture({ session: true, admin: true, services: [{ ...services[0], grupo: group }], appointments: [
        { id: 81, cliente_id: profile.id, fecha: '2030-01-01', hora: '10:00:00', estado: 'pendiente', servicio: 'Color', duracion_minutos: 75 }
    ] });
    t.after(() => f.dom.window.close());
    await f.w.cargarDatosAdmin();
    f.w.abrirEditarCita(81);
    f.w.edToggleServicios();
    const grid = f.w.document.getElementById('editServicioGrid');
    assert.equal(grid.querySelector('img'), null);
    assert.ok(grid.textContent.includes(group));
    assert.equal(grid.querySelectorAll('.nc-servicio-opcion').length, 1);
});
