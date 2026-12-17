import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";

export async function localDatabase(path) {
  const db = new PGlite(path);
  await db.exec(`
    do $$begin
      if not exists(select from pg_roles where rolname='anon') then
        create role anon;
        create role authenticated;
      end if;
    end$$;
    create schema if not exists auth;
    create table if not exists auth.users(id uuid,email text,email_confirmed_at timestamptz);
    create or replace function auth.uid() returns uuid language sql as
      $$select nullif(current_setting('toc.uid', true),'')::uuid$$;
    create or replace function auth.jwt() returns jsonb language sql as
      $$select jsonb_build_object('email',current_setting('toc.email',true))$$;
  `);
  await db.exec(await readFile("portal.sql","utf8"));
  const notifications = await readFile("notifications.sql","utf8");
  await db.exec(notifications.slice(notifications.indexOf("create table"),notifications.indexOf("-- Queue independently")));
  await db.exec(`insert into toc_private.members(id,email,name,status,admin) values
    ('00000000-0000-4000-8000-000000000001','admin@example.test','ToC Admin','approved',true),
    ('00000000-0000-4000-8000-000000000002','member@example.test','Community Member','approved',false)
    on conflict do nothing`);
  return {
    mail: async () => (await db.query("select recipient,subject,body from toc_private.mail_queue")).rows,
    close: () => db.close(),
    async run(email,op,payload={}) {
      return db.transaction(async tx=>{
        let uid = null;
        if (email) {
          const user = await tx.query("select id from toc_private.members where email=$1",[email]);
          uid = user.rows[0]?.id || crypto.randomUUID();
        }
        await tx.query("select set_config('toc.uid',$1,true),set_config('toc.email',$2,true)",[uid||"",email||""]);
        const result = await tx.query("select public.toc_portal($1,$2) as response",[op,JSON.stringify(payload)]);
        return result.rows[0].response;
      });
    }
  };
}
