import {call,identity,signIn,signOut,resendVerification} from "./portal-api.js?v=3";
const $ = selector => document.querySelector(selector);
const content = $("#content");
const message = $("#message");
const account = $("#account");
const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;");
const label = {pending:"Pending review", changes:"Changes requested", declined:"Declined",
  published:"Published", approved:"Approved"};
const badge = status => `<span class="badge ${status}">${label[status]}</span>`;
const button = (action,name,style="") => `<button type="button" class="${style}" data-action="${action}">${name}</button>`;
let email, state, current, tab = "events", query="", statusFilter="";
function verification(address="") {
  content.innerHTML = `<section class="access"><p class="tag">Email verification</p>
    <h1>Confirm your email</h1>
    <p>Open the newest confirmation link in this browser, then sign in.</p>
    <form id="resend"><label>Email<input type="email" autocomplete="email" name="email" required value="${esc(address)}"></label>
    <button class="button primary">Resend verification email</button></form>
    ${button("login","Back to sign in")}</section>`;
}
function access(create=false) {
  account.replaceChildren();
  content.innerHTML = `<section class="access"><p class="tag">Event submissions</p>
    <h1>${create?"Create your account":"Submit an event"}</h1>
    <p>${create?"Verify your email and request ToC approval to submit events.":"Sign in to share an event or check a submission."}</p>
    <form id="${create?"register":"login"}">
    <label>Email<input type="email" autocomplete="email" name="email" required></label>
    <label>Password<input type="password" name="password" autocomplete="${create?"new":"current"}-password" minlength="8" required placeholder="At least 8 characters"></label>
    <button class="button primary">${create?"Create account":"Sign in"}</button></form>
    ${button(create?"login":"register",create?"Back to sign in":"Create an account")}
    ${button("verify","Missing your verification email?","text-link")}
    </section>`;
}
function memberRow(m) {
  return `<article data-id="${m.id}"><div class="line"><strong>${esc(m.name)}</strong>${badge(m.status)}</div>
    ${esc(m.email)}<div class="actions">
    ${m.status!=="approved"?button("approved","Approve account","button primary"):""}
    ${m.status!=="declined"?button("declined",m.status==="approved"?"Revoke approval":"Decline"):""}</div></article>`;
}
function eventRow(row) {
  const d = row.data;
  const when = value => new Date(value).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});
  const admin = state.me.admin;
  const review = admin && ["pending","published"].includes(row.status);
  return `<article data-id="${row.id}">
    <div class="line"><strong>${esc(d.organization)}</strong>${badge(row.status)}</div>
    <div class="event-detail"><img src="${esc(d.image)}" alt="${esc(d.alt)}"><div>
    <h2>${esc(d.title)}</h2><p>${when(d.start)} to ${when(d.end)}</p>
    <p>${esc(d.location)} · ${esc(d.category)} · ${esc(d.price)} ${d.online?"· Virtual":""}</p>
    <p>${esc(d.summary)}</p><p>Contact: ${esc(row.contact)}</p>
    <a href="${esc(d.url)}" target="_blank" rel="noreferrer">Registration link</a></div></div>
    ${row.note?`<p class="note">Review note: ${esc(row.note)}</p>`:""}
    ${review?`<details><summary>${row.status==="pending"?"Review submission":"Manage publication"}</summary>
    <label>Note to organizer<textarea maxlength="1000" placeholder="Required for changes or declines"></textarea></label>
    <div class="actions">${row.status==="pending"?button("published","Publish","button primary")+button("declined","Decline"):""}
    ${button("changes",row.status==="published"?"Unpublish and request edits":"Request edits")}</div></details>`:""}
    ${!admin && state.me.status==="approved" && ["pending","changes"].includes(row.status)?button("edit","Edit submission"):""}
    </article>`;
}
function filterRows() {
  let count=0;
  for (const item of content.querySelectorAll("article")) {
    item.hidden = (statusFilter && !item.querySelector(".badge").classList.contains(statusFilter)) ||
      !item.textContent.toLowerCase().includes(query.trim().toLowerCase());
    if (!item.hidden) count++;
  }
  $("#no-results").hidden=count>0;
}
async function refresh() {
  email = await identity();
  if (!email) return access(location.hash==="#register");
  state = await call("dashboard");
  const me = state.me;
  account.innerHTML = `<strong>${esc(email)}</strong><div class="actions">${button("back","Refresh")}${button("logout","Sign out")}</div>`;
  if (!me?.id) {
    content.innerHTML = `<section class="access"><h1>Organizer profile</h1><form id="join">
      <label>Your name<input name="name" required maxlength="100"></label>
      <button class="button primary">Request access</button></form></section>`;
    return;
  }
  const pending = rows => rows.filter(r=>r.status==="pending").length;
  const accounts=me.admin && tab==="members";
  const priority=me.admin?"pending":"changes";
  const rows=[...(accounts?state.members:state.events)].sort((a,b)=>Number(b.status===priority)-Number(a.status===priority));
  const options=accounts?["pending","approved","declined"]:["pending","changes","published","declined"];
  content.innerHTML = `<p class="tag">${me.admin?"ToC administration":"Organizer dashboard"}</p>
    <div class="line"><h1>${me.admin?"Review dashboard":"My submissions"}</h1>
    ${me.admin?"":me.status==="approved"?button("new","Submit an event","button primary"):badge(me.status)}</div>
    ${me.admin?`<nav class="actions">${button("events","Events ("+pending(state.events)+" pending)")}
      ${button("members","Accounts ("+pending(state.members)+" pending)")}</nav>`:""}
    ${me.status==="pending"?"<p>Your account is awaiting ToC approval. Check back here for updates.</p>":""}
    ${me.status==="declined"?"<p>Submission access declined. Contact info@techsofcolor.org for help.</p>":""}
    ${rows.length?`<div class="tools">
      <label>Search ${accounts?"accounts":"events"}<input id="find" type="search" value="${esc(query)}" placeholder="${accounts?"Name or email":"Event, organizer or venue"}"></label>
      <label>Status<select id="filter"><option value="">All statuses (${rows.length})</option>
      ${options.map(key=>`<option value="${key}" ${key===statusFilter?"selected":""}>${label[key]} (${rows.filter(row=>row.status===key).length})</option>`).join("")}
      </select></label></div>
      <p id="no-results" hidden>No matches. ${button("clear","Clear filters")}</p>
      ${rows.map(accounts?memberRow:eventRow).join("")}`:
      accounts?"No account requests.":me.status==="approved"?"No event submissions yet.":""}`;
  if (rows.length) {
    $("#find").oninput=e=>{query=e.target.value;filterRows();};
    $("#filter").onchange=e=>{statusFilter=e.target.value;filterRows();};
    filterRows();
  }
  if (me.admin) document.querySelectorAll("nav button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.action===tab));
}
function editor(row) {
  current = row;
  content.innerHTML = "<h1>"+(row?"Edit submission":"Submit an event")+"</h1>";
  content.append($("#editor").content.cloneNode(true));
  const fields = $("#submission").elements;
  fields.contact.value = row?.contact || email;
  $("#timezone").textContent = "Times in " + Intl.DateTimeFormat().resolvedOptions().timeZone;
  fields.flyer.required = !row;
  if (row) {
    for (const [key,value] of Object.entries(row.data)) {
      if (key==="image") continue;
      if (key==="online") fields.online.checked=value;
      else if (key==="start" || key==="end") {
        const date = new Date(value);
        fields[key].value = new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
      } else fields[key].value=value;
    }
    $("#flyer-preview").src=row.data.image;
    $("#flyer-preview").hidden=false;
  }
  fields.flyer.onchange=()=>{
    const file=fields.flyer.files[0];
    if(file) {
      $("#flyer-preview").src=URL.createObjectURL(file);
      $("#flyer-preview").hidden=false;
    }
  };
}
async function flyer(file) {
  if (!file.size && current) return current.data.image;
  if (file.size>5*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(file.type))
    throw Error("Choose a JPG, PNG or WebP up to 5 MB.");
  const image=await createImageBitmap(file);
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,900/Math.max(image.width,image.height));
  canvas.width=image.width*scale;
  canvas.height=image.height*scale;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="white";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg",0.78);
}
async function submit(form) {
  const {contact,flyer:file,...data}=Object.fromEntries(new FormData(form));
  if (form.id==="resend") {
    await resendVerification(data.email.trim());
    message.textContent="Check your inbox for a new verification link.";
    return;
  }
  if (form.id==="login" || form.id==="register") {
    message.textContent=form.id==="register"?"Creating your account...":"Signing in...";
    if (!await signIn(data.email.trim(),data.password,form.id==="register")) {
      verification(data.email);
      message.textContent="";
      return;
    }
    message.textContent="";
  } else if (form.id==="join") await call("join",data);
  else {
    if (new Date(data.end)<=new Date(data.start) || new Date(data.end)<=new Date())
      throw Error("End time must follow the start and be in the future.");
    data.start=new Date(data.start).toISOString();
    data.end=new Date(data.end).toISOString();
    data.online=Boolean(data.online);
    data.image=await flyer(file);
    await call("submit",{id:current?.id,updated:current?.updated,data,contact});
    message.textContent="Submitted for review.";
    query=statusFilter="";
  }
  await refresh();
}
async function action(btn) {
  const op=btn.dataset.action;
  const article=btn.closest("article");
  const id=article?.dataset.id;
  const row=state?.events.find(e=>e.id===id);
  if (op==="verify") return verification(content.querySelector("input[name=email]")?.value);
  if (["members","events","logout","clear"].includes(op)) query=statusFilter="";
  if (op==="clear") {
    $("#find").value=$("#filter").value="";
    return filterRows();
  }
  if (op==="login" || op==="register") return access(op==="register");
  if (op==="new" || op==="edit") return editor(row);
  if (op==="logout") {await signOut();state=null;tab="events";}
  if (op==="events" || op==="members") tab=op;
  if (id) {
    if (op==="declined" && !confirm(row?"Decline this event?":"Decline or revoke this organizer's submission access?")) return;
    await call(row?"review":"account",{id,decision:op,updated:row?.updated,note:article.querySelector("textarea")?.value||""});
    message.textContent="Decision saved.";
  }
  await refresh();
}
let busy=false;
async function run(task) {
  if (busy) return;
  busy=true;
  document.querySelectorAll("main button").forEach(b=>b.disabled=true);
  message.textContent="";
  try {await task();} catch(error) {
    message.textContent=error.code==="over_email_send_rate_limit" ? "Email limit reached. Please wait before requesting another link." :
      /failed to fetch|networkerror|load failed/i.test(error.message)
      ? "Connection interrupted. Check your inbox for a confirmation before trying again. Reload the page if the problem continues."
      : error.message || "Please try again.";
  }
  finally {busy=false;document.querySelectorAll("main button").forEach(b=>b.disabled=false);window.scrollTo(0,0);}
}
document.addEventListener("submit",event=>{event.preventDefault();run(()=>submit(event.target));});
document.addEventListener("click",event=>{
  const btn=event.target.closest("[data-action]");
  if(btn) run(()=>action(btn));
});
run(refresh);
