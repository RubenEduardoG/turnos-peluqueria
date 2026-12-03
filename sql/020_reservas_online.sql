-- Los negocios nuevos reciben reservas online desde que se activan.
-- Antes el valor por defecto era false y el panel no tenía cómo prenderlo,
-- así que ningún negocio podía recibir reservas.
alter table public.shops alter column booking_enabled set default true;
update public.shops set booking_enabled = true where booking_enabled = false;
