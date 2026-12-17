import test from "node:test";
import assert from "node:assert/strict";
import {localDatabase} from "./local-db.mjs";

test("approval, private review, revisions and public feed",async t=>{
  const db=await localDatabase();
  t.after(()=>db.close());
  const user=(op,payload)=>db.run("new@example.test",op,payload);
  const admin=(op,payload)=>db.run("admin@example.test",op,payload);
  const data={title:"Test",organization:"Test Org",category:"Workshop",price:"Free",
    summary:"Test",alt:"Poster",image:"data:image/jpeg;base64,/9j/",location:"Atlanta",
    start:"2099-01-01T13:00Z",end:"2099-01-01T15:00Z",url:"https://example.org"};
  const submission={data,contact:"private@example.test"};
  const {me}=await user("join",{name:"Organizer"});
  assert.equal(me.status,"pending");
  await assert.rejects(user("submit",submission),/Access denied/);
  const approve={id:me.id,decision:"approved"};
  await assert.rejects(user("account",approve),/Access denied/);
  await admin("account",approve);
  await user("submit",submission);
  const feed=()=>db.run(null,"public");
  assert.deepEqual(await feed(),[]);
  assert.equal((await db.run("member@example.test","dashboard")).events.length,0);
  const row=async()=> (await user("dashboard")).events[0];
  const first=await row();
  await assert.rejects(user("review",{...first,decision:"published"}),/Access denied/);
  await admin("review",{...first,decision:"changes",note:"Fix title"});
  const edited=await row();
  assert.equal(edited.note,"Fix title");
  await user("submit",{...edited,...submission});
  await assert.rejects(admin("review",{...first,decision:"published"}),/changed/);
  await admin("review",{...await row(),decision:"published"});
  assert.deepEqual(await feed(),[data]);
  await admin("review",{...await row(),decision:"changes",note:"Update details"});
  assert.deepEqual(await feed(),[]);
  await user("submit",{...await row(),...submission});
  await admin("review",{...await row(),decision:"declined",note:"Closed"});
  assert.equal((await row()).status,"declined");
  const mail=await db.mail();
  assert.equal(mail.length,5);
  assert.ok(mail.every(item=>item.recipient===me.id && !item.body.includes(submission.contact)));
  assert.ok(mail.some(item=>item.body.includes("Fix title")));
  assert.equal(mail.filter(item=>item.subject==="ToC published your event").length,1);
});
