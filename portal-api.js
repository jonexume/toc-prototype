import {projectUrl, publishableKey} from "./portal-config.js?v=2";

import {createClient} from "./supabase-client.js";
const client = createClient(projectUrl, publishableKey, {auth:{flowType:"pkce"}});
export async function identity() {
  return (await client.auth.getSession()).data.session?.user.email;
}
export async function signIn(email,password,create) {
  // A tab can stay open across a deployment that changes the auth project.
  const config = await fetch("./portal-config.js", {cache:"no-store"});
  if (!config.ok || !(await config.text()).includes(JSON.stringify(projectUrl))) {
    throw Error("The portal configuration changed. Reload this page before continuing.");
  }
  const {data,error} = create ? await client.auth.signUp({email,password,
    options:{emailRedirectTo:location.origin + location.pathname}}) :
    await client.auth.signInWithPassword({email,password});
  if (error) throw error;
  return data.session;
}
export async function signOut() {
  const {error} = await client.auth.signOut();
  if (error) throw error;
}
export async function resendVerification(email) {
  const {error} = await client.auth.resend({
    type:"signup", email, options:{emailRedirectTo:location.origin + location.pathname}
  });
  if (error) throw error;
}
export async function call(op,payload={}) {
  const {data,error} = await client.rpc("toc_portal",{op,payload}).abortSignal(AbortSignal.timeout(12000));
  if (error) throw error;
  return data;
}
export async function published() {
  const rows = await call("public");
  return rows.map(row=>({...row,source:"portal",type:"community"}));
}
