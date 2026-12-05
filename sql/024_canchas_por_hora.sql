-- Las canchas se alquilan en punto: horarios cada 60 minutos en vez de cada 15.
create or replace function public._canchas_por_hora() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.business_type = 'canchas' and new.slot_step_minutes = 15
     and (tg_op = 'INSERT' or old.business_type is distinct from 'canchas') then
    new.slot_step_minutes := 60;
  end if;
  return new;
end $$;

drop trigger if exists shops_canchas_por_hora on public.shops;
create trigger shops_canchas_por_hora before insert or update of business_type on public.shops
  for each row execute function public._canchas_por_hora();

update public.shops set slot_step_minutes = 60 where business_type = 'canchas' and slot_step_minutes = 15;
