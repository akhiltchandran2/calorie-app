-- Save a new meal only once, even when the app retries after a dropped connection.
-- The app sends a client_id (a random id made when the meal is reviewed) with each
-- new meal. A second save with the same client_id returns the meal that is already
-- there instead of adding a copy. Additive only: one nullable column and one index.
alter table public.meals add column if not exists client_id uuid;
create unique index if not exists meals_user_client_id_key
  on public.meals (user_id, client_id) where client_id is not null;

-- save_meal from 005, now with the once-only client_id.
create or replace function public.save_meal(p_meal_id uuid, p_meal jsonb, p_items jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_meal_id;
  v_client uuid := nullif(p_meal->>'client_id', '')::uuid;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A meal needs at least one item';
  end if;

  if v_id is null then
    insert into public.meals (meal_type, eaten_at, photo_path, title, note, client_id)
    values (
      coalesce(p_meal->>'meal_type', 'snack'),
      coalesce((p_meal->>'eaten_at')::timestamptz, now()),
      p_meal->>'photo_path',
      p_meal->>'title',
      p_meal->>'note',
      v_client
    )
    on conflict (user_id, client_id) where client_id is not null do nothing
    returning id into v_id;

    if v_id is null then
      -- Already saved by an earlier try: hand back that meal, unchanged.
      select m.id into v_id from public.meals m
      where m.client_id = v_client and m.user_id = (select auth.uid());
      return v_id;
    end if;
  else
    update public.meals set
      meal_type = coalesce(p_meal->>'meal_type', meal_type),
      eaten_at = coalesce((p_meal->>'eaten_at')::timestamptz, eaten_at),
      title = p_meal->>'title',
      note = p_meal->>'note'
    where id = v_id;
    if not found then
      raise exception 'Meal not found';
    end if;
    delete from public.meal_items where meal_id = v_id;
  end if;

  insert into public.meal_items
    (meal_id, name, grams, kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg, confidence, source,
     iron_mg, calcium_mg, folate_ug, b12_ug)
  select v_id, i.name, i.grams, i.kcal, i.protein_g, i.carbs_g, i.fat_g, i.fiber_g, i.sugar_g, i.sodium_mg,
         i.confidence, i.source, i.iron_mg, i.calcium_mg, i.folate_ug, i.b12_ug
  from jsonb_to_recordset(p_items) as i(
    name text, grams numeric, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
    fiber_g numeric, sugar_g numeric, sodium_mg numeric, confidence numeric, source text,
    iron_mg numeric, calcium_mg numeric, folate_ug numeric, b12_ug numeric
  );

  return v_id;
end;
$$;
