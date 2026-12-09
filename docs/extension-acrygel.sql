-- Incorpora las dos opciones a la misma tarifa que utilizan precios, reservas y salón.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.servicios IN SHARE ROW EXCLUSIVE MODE;

WITH nuevas (nombre, dur, dur_txt, precio, is_extra_addon, posicion) AS (
    VALUES ('Extensión en uña mordida', 150, '2 h 30 min', '50 €', false, 1),
           ('Talla M',                    0, '',            '+7 €', true,  2)
),
grupo AS (
    SELECT min(orden_grupo) AS orden_grupo, coalesce(max(orden_item), 0) AS ultimo
    FROM public.servicios WHERE grupo = 'Extensión con Acrygel'
)
INSERT INTO public.servicios
    (grupo, nombre, val, dur, dur_txt, precio, descrip, is_extra_addon, is_extras_group, orden_grupo, orden_item)
SELECT 'Extensión con Acrygel', n.nombre, n.nombre, n.dur, n.dur_txt, n.precio, '',
       n.is_extra_addon, false, coalesce(g.orden_grupo, 2), g.ultimo + n.posicion
FROM nuevas n CROSS JOIN grupo g
WHERE NOT EXISTS (
    SELECT 1 FROM public.servicios s WHERE s.grupo = 'Extensión con Acrygel'
      AND (s.val = n.nombre OR lower(trim(s.nombre)) = lower(n.nombre))
);
COMMIT;

SELECT nombre, precio, dur AS minutos, is_extra_addon AS suplemento
FROM public.servicios WHERE grupo = 'Extensión con Acrygel'
  AND nombre IN ('Extensión en uña mordida', 'Talla M') ORDER BY orden_item;
