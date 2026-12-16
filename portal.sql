create schema if not exists toc_private;
revoke all on schema toc_private from public;
create table if not exists toc_private.admin_invites(email text primary key);
alter table toc_private.admin_invites enable row level security;
create table if not exists toc_private.members (
  id uuid primary key, email text not null, name text not null check(length(trim(name)) between 1 and 100),
  status text not null default 'pending' check(status in ('pending','approved','declined')),
  admin boolean not null default false, created timestamptz default now()
);
create table if not exists toc_private.events (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references toc_private.members,
  status text not null default 'pending' check(status in ('pending','changes','declined','published')),
  note text default '', contact text not null check(contact ~ '^[^ @]+@[^ @]+\.[^ @]+$'),
  data jsonb not null, updated timestamptz default now()
);
create index if not exists owner_events on toc_private.events(owner);
alter table toc_private.members enable row level security;
alter table toc_private.events enable row level security;

-- Only this procedure can read private contact details or change publication state.
create or replace function public.toc_portal(op text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = pg_catalog,toc_private as $$
declare
  uid uuid := auth.uid();
  me members;
  eid uuid := (payload->>'id')::uuid;
  d jsonb := payload->'data';
  decision text := payload->>'decision';
  k text;
begin
  if op = 'public' then
    return coalesce((select jsonb_agg(data) from events where status='published'
      and (data->>'end')::timestamptz > now()),'[]');
  end if;
  if uid is null then raise exception 'Sign in first'; end if;
  if op = 'join' then
    insert into members(id,email,name) values(uid,auth.jwt()->>'email',trim(payload->>'name'))
    on conflict do nothing;
    if exists(select from auth.users u join admin_invites a on lower(u.email)=a.email
              where u.id=uid and u.email_confirmed_at is not null) then
      update members set admin=true,status='approved' where id=uid;
      delete from admin_invites where email=lower(auth.jwt()->>'email');
    end if;
  end if;
  select * into me from members where id=uid for update;
  if op in ('join','dashboard') then
    return jsonb_build_object('me',to_jsonb(me),
      'members',coalesce((select jsonb_agg(m order by created desc) from members m where me.admin and not m.admin),'[]'),
      'events',coalesce((select jsonb_agg(e order by updated desc) from events e where owner=uid or me.admin),'[]'));
  end if;
  if me.admin and op='account' and decision in ('approved','declined') then
    update members set status=decision where id=eid and not admin;
  elsif me.admin and op='review' and decision in ('published','changes','declined') then
    if decision <> 'published' and coalesce(trim(payload->>'note'),'')='' then
      raise exception 'Include a note for the organizer';
    end if;
    update events set status=decision,note=left(payload->>'note',1000),updated=clock_timestamp()
      where id=eid and updated=(payload->>'updated')::timestamptz
      and (status='pending' or (status='published' and decision='changes'))
      and (decision <> 'published' or exists(select from members where id=owner and status='approved'));
  elsif op='submit' and me.status='approved' then
    foreach k in array array['title','organization','summary','location','category','price','start','end','url','image','alt'] loop
      if jsonb_typeof(d->k) is distinct from 'string' or coalesce(trim(d->>k),'')='' then
        raise exception 'Missing field %', k;
      end if;
    end loop;
    if (d->>'url') !~ '^https://[a-zA-Z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$'
      or (d->>'image') !~ '^data:image/jpeg;base64,/9j/'
      or length(d->>'image') > 750000 or length((d-'image')::text)>6000
      or d->>'price' not in ('Free','Paid')
      or not isfinite((d->>'start')::timestamptz) or not isfinite((d->>'end')::timestamptz)
      or (d->>'end')::timestamptz <= greatest(now(),(d->>'start')::timestamptz)
      then raise exception 'Check event dates, HTTPS link, price and flyer'; end if;
    select jsonb_object_agg(key,value) into d from jsonb_each(d)
      where key in ('title','organization','summary','location','category','price','start','end','url','image','alt','online');
    if eid is null then
      insert into events(owner,data,contact) values(uid,d,payload->>'contact');
    else
      update events set data=d,contact=payload->>'contact',status='pending',note='',updated=clock_timestamp()
        where id=eid and owner=uid and status in ('pending','changes')
        and updated=(payload->>'updated')::timestamptz;
    end if;
  else raise exception 'Access denied';
  end if;
  if not found then raise exception 'Listing changed or unavailable. Refresh and try again.'; end if;
  return 'true';
end $$;
revoke all on function public.toc_portal(text,jsonb) from public;
grant execute on function public.toc_portal(text,jsonb) to anon,authenticated;
