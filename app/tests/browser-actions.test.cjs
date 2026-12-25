const test = require("node:test");
const assert = require("node:assert/strict");
const { browserActions, composeLink } = require("../electron/browser-actions.cjs");

function fixture(overrides = {}) {
  const calls = [];
  const services = Object.fromEntries(["requirePermission","confirm","launch","openExternal"].map(k => [k, (...args) => calls.push([k,...args])]));
  const run = browserActions({...services, locate: async key => key + ".exe", ...overrides});
  return {run,calls};
}
test("requested Brave receives exactly one validated URL after approval", async () => {
  const {run,calls} = fixture();
  await run("webAction",{url:"https://search.brave.com/",browser:"brave"});
  assert.deepEqual(calls.map(c=>c[0]), ["requirePermission","requirePermission","confirm","launch"]);
  assert.deepEqual(calls.at(-1),["launch","brave.exe",["https://search.brave.com/"]]);
});
test("requested Chrome receives exactly one validated URL after approval", async () => {
  const {run,calls} = fixture();
  await run("webAction",{url:"https://www.youtube.com",browser:"chrome"});
  assert.deepEqual(calls.map(c=>c[0]), ["requirePermission","requirePermission","confirm","launch"]);
  assert.deepEqual(calls.at(-1),["launch","chrome.exe",["https://www.youtube.com/"]]);
});
test("no shell commands, credentials, or arbitrary browser executables", async () => {
  for(const a of [{url:"file:///etc"},{url:"javascript:alert(1)"},{url:"https://x:y@example.com"},{url:"https://example.com",browser:"cmd"}]){
    const {run,calls}=fixture();
    await assert.rejects(run("webAction",a));
    assert.equal(calls.some(c=>["openExternal","launch"].includes(c[0])),false);
  }
});
test("denied permission or cancelled confirmation opens nothing",async()=>{
  for(const name of ["requirePermission","confirm"]){
    const {run,calls}=fixture({[name](){throw Error("Denied")}});
    await assert.rejects(run("webAction",{url:"https://example.com"}),/Denied/);
    assert.equal(calls.some(c=>c[0]==="openExternal"),false);
  }
});
test("missing browser fallback requires approval",async()=>{
  const {run,calls}=fixture({locate:async()=>{throw Error("Absent")}});
  await run("webAction",{url:"https://example.com",browser:"edge"});
  assert.equal(calls.filter(c=>c[0]==="confirm").length,2);
  assert.equal(calls.at(-1)[0],"openExternal");
});
test("Gmail uses compose only, keeping punctuation and newlines in their own field",async()=>{
  const input={to:"demo+test@example.com",subject:"Time & place",body:"Hi!\n&bcc=x@y.com #1 ☀"};
  const url=new URL(composeLink(input));
  assert.equal(url.origin,"https://mail.google.com");
  assert.deepEqual(Object.fromEntries(url.searchParams),{view:"cm",fs:"1",to:input.to,su:input.subject,body:input.body});
  for(const bad of [{to:"Alex"},{subject:"a\nb"},{body:"x".repeat(2001)}]) assert.throws(()=>composeLink(bad));
  const {run,calls}=fixture();
  await run("gmailDraft",input);
  assert.deepEqual(calls.at(-1),["openExternal",url.href]);
});
test("Spotify opens encoded search only, never claims playback",async()=>{
  const {run,calls}=fixture();
  const reply=await run("spotifyAction",{query:"A & B/Live?",play:true});
  assert.equal(calls.at(-1)[1],"https://open.spotify.com/search/A%20%26%20B%2FLive%3F");
  assert.match(reply,/press Play/);
});
