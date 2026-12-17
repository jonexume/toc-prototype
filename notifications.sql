begin;
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists toc_private.mail_queue (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references toc_private.members(id),
  subject text not null,
  body text not null,
  created timestamptz not null default now(),
  attempts int not null default 0,
  request_id bigint,
  retry_at timestamptz default now(),
  delivered timestamptz
);
alter table toc_private.mail_queue enable row level security;
revoke all on toc_private.mail_queue from anon,authenticated;
create index if not exists pending_mail on toc_private.mail_queue(retry_at) where delivered is null;

create or replace function toc_private.queue_decision() returns trigger
language plpgsql set search_path=pg_catalog,toc_private as $$
begin
  if new.status is not distinct from old.status or new.status='pending' then return new; end if;
  if tg_table_name='members' then
    if not new.admin then
      insert into mail_queue(recipient,subject,body) values(new.id,'ToC organizer access',
        case when new.status='approved' then 'Your account is approved. You can now submit events.'
        when old.status='approved' then 'Your event submission access has been revoked.'
        else 'Your request for event submission access was declined.' end);
    end if;
  else
    insert into mail_queue(recipient,subject,body) values(new.owner,
      case new.status when 'changes' then 'ToC requested changes' when 'published' then 'ToC published your event'
        else 'ToC declined your event' end,
      (new.data->>'title') || E'\n\n' || coalesce(new.note,''));
  end if;
  return new;
end $$;

create or replace trigger account_mail after update of status on toc_private.members
for each row execute function toc_private.queue_decision();
create or replace trigger review_mail after update of status on toc_private.events
for each row execute function toc_private.queue_decision();

-- Queue independently of the review transaction. Only send recent decisions.
create or replace function toc_private.dispatch_mail() returns void
language plpgsql security definer set search_path=pg_catalog,toc_private as $$
declare
  token text;
  sender text;
  item record;
  rid bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name='toc_resend_key';
  select decrypted_secret into sender from vault.decrypted_secrets where name='toc_from';
  if nullif(token,'') is null or nullif(sender,'') is null then return; end if;
  update mail_queue q set delivered=now() from net._http_response r
    where r.id=q.request_id and r.status_code between 200 and 299 and q.delivered is null;
  for item in select q.*,u.email from mail_queue q join auth.users u on q.recipient=u.id
    where u.email_confirmed_at is not null and u.email is not null and q.delivered is null
      and q.attempts<5 and q.retry_at<=now() and q.created>now()-interval '12 hours'
    order by q.created limit 1 for update of q skip locked
  loop
    select net.http_post(url:='https://api.resend.com/emails',
      headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json',
        'Idempotency-Key',item.id::text),
      body:=jsonb_build_object('from',sender,'to',item.email,'subject',item.subject,
        'text',item.body || E'\n\nView your ToC dashboard at https://jonexume.github.io/toc-prototype/portal.html'),
      timeout_milliseconds:=10000) into rid;
    update mail_queue set request_id=rid,attempts=attempts+1,retry_at=now()+interval '5 minutes'
      where id=item.id;
  end loop;
  delete from mail_queue where created < now()-interval '14 days';
end $$;
revoke all on function toc_private.dispatch_mail() from public,anon,authenticated;
revoke all on function toc_private.queue_decision() from public,anon,authenticated;
select cron.schedule('toc-notifications','* * * * *','select toc_private.dispatch_mail()');
commit;
select count(*) as review_triggers from information_schema.triggers
where trigger_schema='toc_private' and trigger_name in ('account_mail','review_mail');
