import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleMultiUser } from "./src/multiuser.js";
import worker from "./src/index.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

function database() {
  const users = new Map(), conversations = new Map(), messages = [], subscriptions = new Map(), subscriptionEvents = [], accountEvents = [], monthlyUsage = new Map(), creationUsage = new Map(), userFiles = new Map(), userMemory = new Map(), projects = new Map();
  return {
    users, conversations, messages, subscriptions, subscriptionEvents, accountEvents, monthlyUsage, creationUsage, userFiles, userMemory, projects,
    async batch(statements) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.startsWith("INSERT INTO user_monthly_usage") && sql.includes("creation_credits_used")) {
            const [user_id,month_key,limit] = values;
            const key = user_id + ":" + month_key;
            const current = creationUsage.get(key) || 0;
            if (current >= limit) return null;
            creationUsage.set(key,current + 1);
            return { creation_credits_used: current + 1 };
          }
          if (sql.startsWith("INSERT INTO user_monthly_usage")) {
            const [user_id,month_key,limit] = values;
            const key = user_id + ":" + month_key;
            const current = monthlyUsage.get(key) || 0;
            if (current >= limit) return null;
            monthlyUsage.set(key,current + 1);
            return { requests_used: current + 1 };
          }
          if (sql.includes("SELECT requests_used,creation_credits_used FROM user_monthly_usage")) {
            const [user_id,month_key] = values;
            const key = user_id + ":" + month_key;
            return { requests_used: monthlyUsage.get(key) || 0, creation_credits_used: creationUsage.get(key) || 0 };
          }
          if (sql.includes("SELECT requests_used FROM user_monthly_usage")) {
            const [user_id,month_key] = values;
            return { requests_used: monthlyUsage.get(user_id + ":" + month_key) || 0 };
          }
          if (sql.includes("SELECT id,email,display_name,status FROM users WHERE id")) return users.get(values[0]) || null;
          if (sql.includes("SELECT id,email,display_name,role,status,created_at,last_login_at FROM users")) return users.get(values[0]) || null;
          if (sql.includes("SELECT COUNT(*) AS conversations_count")) return { conversations_count: [...conversations.values()].filter(x => x.user_id === values[0]).length, last_conversation_at: null };
          if (sql.includes("FROM users WHERE email")) return [...users.values()].find((u) => u.email === values[0]) || null;
          if (sql.includes("FROM users WHERE id")) return users.get(values[0]) || null;
          if (sql.includes("FROM user_subscriptions WHERE user_id")) return subscriptions.get(values[0]) || null;
          if (sql.includes("FROM user_memory WHERE user_id")) return userMemory.has(values[0]) ? { summary:userMemory.get(values[0]), updated_at:"now" } : null;
          if (sql.includes("FROM users WHERE id = ? AND status")) return users.get(values[0]) || null;
          if (sql.includes("FROM users WHERE role='owner'")) return [...users.values()].find((u) => u.role === "owner") || null;
          if (sql.includes("FROM conversations WHERE id")) {
            const c = conversations.get(values[0]);
            return c && c.user_id === values[1] ? c : null;
          }
          if (sql.includes("FROM projects WHERE id")) { const project = projects.get(values[0]); return project && project.user_id === values[1] ? project : null; }
          if (sql.includes("FROM user_files WHERE id")) {
            const file = userFiles.get(values[0]);
            return file && file.user_id === values[1] ? file : null;
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM subscription_events")) return { results: subscriptionEvents };
          if (sql.includes("FROM user_account_events")) return { results: accountEvents };
          if (sql.includes("FROM conversations WHERE user_id")) return { results: [...conversations.values()].filter((c) => c.user_id === values[0]) };
          if (sql.includes("FROM projects WHERE user_id")) return { results: [...projects.values()].filter((p) => p.user_id === values[0]) };
          if (sql.includes("FROM user_files WHERE user_id")) return { results: [...userFiles.values()].filter((f) => f.user_id === values[0]) };
          if (sql.includes("FROM messages WHERE conversation_id")) return { results: messages.filter((m) => m.conversation_id === values[0] && m.user_id === values[1]).map((m) => sql.includes("SELECT id,role") ? m : ({role:m.role,content:m.content,attachments_json:m.attachments_json})) };
          return { results: [] };
        },
        async run() {
          if (sql.startsWith("UPDATE user_monthly_usage SET creation_credits_used=CASE")) {
            const [user_id,month_key] = values;
            const key = user_id + ":" + month_key;
            creationUsage.set(key,Math.max(0,(creationUsage.get(key) || 0)-1));
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE user_monthly_usage SET requests_used=CASE")) {
            const [user_id,month_key] = values;
            const key = user_id + ":" + month_key;
            monthlyUsage.set(key,Math.max(0,(monthlyUsage.get(key) || 0)-1));
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE users SET password_hash=")) {
            const [password_hash,password_salt,id] = values;
            const target = users.get(id);
            if (target) Object.assign(target,{password_hash,password_salt,display_name:"raaddeeb",role:"owner",status:"active"});
            return { meta: { changes: target ? 1 : 0 } };
          } else if (sql.startsWith("INSERT INTO users")) {
            const [id,email,display_name,password_hash,password_salt] = values;
            users.set(id, { id,email,display_name,password_hash,password_salt,role:"user",status:"active" });
          } else if (sql.startsWith("UPDATE users SET role='owner'")) {
            const target = users.get(values[0]);
            const ownerExists = [...users.values()].some((u) => u.role === "owner");
            if (target && target.role === "user" && target.status === "active" && !ownerExists) target.role = "owner";
            return { meta: { changes: target?.role === "owner" && !ownerExists ? 1 : 0 } };
          } else if (sql.startsWith("INSERT INTO user_memory")) {
            const [user_id,summary] = values; userMemory.set(user_id,summary);
          } else if (sql.startsWith("INSERT INTO user_settings") || sql.startsWith("UPDATE users SET last_login_at")) {
            return { meta: { changes: 1 } };
          } else if (sql.startsWith("INSERT INTO user_subscriptions")) {
            const [user_id,plan_id,starts_at,expires_at,granted_by] = values;
            subscriptions.set(user_id,{user_id,plan_id,status:"active",starts_at,expires_at,granted_by});
          } else if (sql.startsWith("INSERT INTO user_account_events")) {
            accountEvents.push({ id: values[0], user_id: values[1], action: values[2], actor_user_id: values[3], reason: values[4], created_at: "now" });
          } else if (sql.startsWith("UPDATE users SET status=")) {
            const [status,id] = values; const target=users.get(id); if(target) target.status=status;
          } else if (sql.startsWith("INSERT INTO subscription_events")) {
            subscriptionEvents.push({ id: values[0], user_id: values[1], plan_id: values[2], action: sql.includes("'cancel'") ? "cancel" : sql.includes("'adjust'") ? "adjust" : "manual_grant", actor_user_id: values[3], note: values[4], starts_at: values[5], expires_at: values[6], created_at: "now" });
          } else if (sql.startsWith("UPDATE user_subscriptions SET status='cancelled'")) {
            const row = subscriptions.get(values[0]); if (row) row.status = "cancelled";
          } else if (sql.startsWith("UPDATE user_subscriptions SET plan_id=")) {
            const [plan_id,starts_at,expires_at,granted_by,user_id] = values;
            const row = subscriptions.get(user_id); if (row) Object.assign(row,{plan_id,status:"active",starts_at,expires_at,granted_by});

          } else if (sql.startsWith("INSERT INTO projects")) {
            const [id,title,description,user_id,project_files_json] = values;
            projects.set(id,{id,title,description,user_id,project_files_json,created_at:"now",updated_at:"now"});
          } else if (sql.startsWith("UPDATE projects SET title=")) {
            const [title,description,project_files_json,id,user_id] = values;
            const project = projects.get(id);
            if (project && project.user_id === user_id) Object.assign(project,{title,description,project_files_json,updated_at:"later"});
            return { meta: { changes: project && project.user_id === user_id ? 1 : 0 } };
          } else if (sql.startsWith("DELETE FROM projects")) {
            const [id,user_id] = values;
            const project = projects.get(id);
            if (project && project.user_id === user_id) projects.delete(id);
          } else if (sql.startsWith("INSERT INTO user_files")) {
            const [id,user_id,object_key,file_name,media_type,byte_size] = values;
            userFiles.set(id,{id,user_id,object_key,file_name,media_type,byte_size,created_at:"now"});
          } else if (sql.startsWith("DELETE FROM user_files")) {
            const [id,user_id] = values;
            const file = userFiles.get(id);
            if (file && file.user_id === user_id) userFiles.delete(id);
          } else if (sql.startsWith("INSERT INTO conversations")) {
            const [id,user_id,title] = values;
            conversations.set(id,{ id,user_id,title,model:null,archived:0,created_at:"now",updated_at:"now" });
          } else if (sql.startsWith("DELETE FROM conversations")) {
            const [id,user_id] = values;
            const c = conversations.get(id);
            if (c && c.user_id === user_id) conversations.delete(id);
          } else if (sql.startsWith("INSERT INTO messages")) {
            const [id,conversation_id,user_id,content,attachments_json] = values;
            messages.push({ id,conversation_id,user_id,role:sql.includes("'assistant'") ? "assistant" : "user",content,created_at:"now",attachments_json:attachments_json || "[]" });
          } else if (sql.startsWith("UPDATE conversations SET title=")) {
            const [title,id,user_id] = values;
            const conversation = conversations.get(id);
            if (conversation && conversation.user_id === user_id) conversation.title = title;
            return { meta: { changes: conversation && conversation.user_id === user_id ? 1 : 0 } };
          } else if (sql.startsWith("UPDATE conversations")) {
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 1 } };
        }
      };
    }
  };
}
function request(path, method = "GET", body, token) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = "Bearer " + token;
  return new Request("https://api.example.test" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const env = () => {
  const objects = new Map();
  return {
    DB: database(),
    FILES: {
      async put(key, value, options) { objects.set(key,{value,options}); },
      async get(key) { const stored=objects.get(key); if (!stored) return null; const blob=new Blob([stored.value]); return {body:blob.stream(),text:()=>blob.text(),arrayBuffer:()=>blob.arrayBuffer()}; },
      async delete(key) { objects.delete(key); }
    },
    fileObjects: objects,
    SESSION_SECRET: "a-secure-session-secret-that-is-long-enough-for-tests",
    VISION_ENABLED: "true",
    PDF_TEXT_ENABLED: "true",
    OWNER_PASSWORD: "owner-secret-password-for-tests",
    aiCalls: [], AI: { aiCalls: [], pdfCalls: [], async toMarkdown(file, options) { this.pdfCalls.push({file,options}); return [{format:"text",data:"نص مستخرج من ملف PDF للاختبار"}]; }, async run(model, input) { this.aiCalls.push(input); return { response: "أهلاً بك" }; } }
  };
};

test("public registration creates a separate user account and session", async () => {
  const e = env();
  const response = await handleMultiUser(request("/api/v2/auth/register","POST",{ email:"one@gmail.com",displayName:"User One",password:"long-password-1" }),e,new URL("https://api.example.test/api/v2/auth/register"));
  assert.equal(response.status,201);
  const data = await response.json();
  assert.ok(data.token);
  assert.equal(data.user.role,"user");
  assert.equal(e.DB.users.size,1);
});


test("owner recovery repairs the approved existing account and issues an owner session", async () => {
  const e = env();
  const registered = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"zazosa03@gmail.com",displayName:"Old Name",password:"old-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  assert.equal(registered.status,201);
  const recovered = await handleMultiUser(request("/api/v2/auth/owner-recover","POST",{
    email:"zazosa03@gmail.com",ownerPassword:e.OWNER_PASSWORD,newPassword:"new-owner-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/owner-recover"));
  assert.equal(recovered.status,200);
  const recoveredData = await recovered.json();
  assert.equal(recoveredData.user.role,"owner");
  assert.equal(recoveredData.user.displayName,"raaddeeb");
  const login = await handleMultiUser(request("/api/v2/auth/login","POST",{
    email:"zazosa03@gmail.com",password:"new-owner-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/login"));
  assert.equal(login.status,200);
  assert.equal((await login.json()).user.role,"owner");
});

test("only the first authenticated account with the owner password can claim the owner role", async () => {
  const e = env();
  const register = async (email, displayName) => {
    const response = await handleMultiUser(request("/api/v2/auth/register","POST",{email,displayName,password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
    return (await response.json()).token;
  };
  const tokenOne = await register("zazosa03@gmail.com","raaddeeb");
  const wrong = await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:"wrong"},tokenOne),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  assert.equal(wrong.status,401);
  const claim = await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},tokenOne),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  assert.equal(claim.status,200);
  const me = await handleMultiUser(request("/api/v2/auth/me","GET",undefined,tokenOne),e,new URL("https://api.example.test/api/v2/auth/me"));
  assert.equal((await me.json()).user.role,"owner");

  const tokenTwo = await register("second@gmail.com","Second");
  const secondClaim = await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},tokenTwo),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  assert.equal(secondClaim.status,403);
  const secondMe = await handleMultiUser(request("/api/v2/auth/me","GET",undefined,tokenTwo),e,new URL("https://api.example.test/api/v2/auth/me"));
  assert.equal((await secondMe.json()).user.role,"user");
  const wrongEmail = await register("not-owner@gmail.com","Not Owner");
  const wrongEmailClaim = await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},wrongEmail),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  assert.equal(wrongEmailClaim.status,403);
});

test("registered user can log in and see only their own conversations", async () => {
  const e = env();
  const register = await handleMultiUser(request("/api/v2/auth/register","POST",{ email:"one@gmail.com",displayName:"User One",password:"long-password-1" }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await register.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"My chat"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  assert.equal(created.status,201);
  const login = await handleMultiUser(request("/api/v2/auth/login","POST",{email:"one@gmail.com",password:"long-password-1"}),e,new URL("https://api.example.test/api/v2/auth/login"));
  assert.equal(login.status,200);
  const data = await login.json();
  const list = await handleMultiUser(request("/api/v2/conversations","GET",undefined,data.token),e,new URL("https://api.example.test/api/v2/conversations"));
  assert.equal((await list.json()).conversations.length,1);
});

test("private file upload, listing, download and deletion are scoped to the owning user", async () => {
  const e = env();
  const register = async (email) => {
    const response = await handleMultiUser(request("/api/v2/auth/register","POST",{email,displayName:"File User",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
    return (await response.json()).token;
  };
  const tokenA = await register("file-a@gmail.com");
  const tokenB = await register("file-b@gmail.com");
  const form = new FormData();
  form.append("file",new Blob(["private document"],{type:"text/plain"}),"notes.txt");
  const upload = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+tokenA},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  assert.equal(upload.status,201);
  const uploaded = await upload.json();
  const id = uploaded.file.id;
  assert.equal(uploaded.file.file_name,"notes.txt");
  assert.equal(e.fileObjects.size,1);
  const listA = await handleMultiUser(request("/api/v2/files","GET",undefined,tokenA),e,new URL("https://api.example.test/api/v2/files"));
  assert.equal((await listA.json()).files.length,1);
  const listB = await handleMultiUser(request("/api/v2/files","GET",undefined,tokenB),e,new URL("https://api.example.test/api/v2/files"));
  assert.equal((await listB.json()).files.length,0);
  const denied = await handleMultiUser(request("/api/v2/files/"+id+"/content","GET",undefined,tokenB),e,new URL("https://api.example.test/api/v2/files/"+id+"/content"));
  assert.equal(denied.status,404);
  const downloaded = await handleMultiUser(request("/api/v2/files/"+id+"/content","GET",undefined,tokenA),e,new URL("https://api.example.test/api/v2/files/"+id+"/content"));
  assert.equal(downloaded.status,200);
  assert.equal(await downloaded.text(),"private document");
  assert.match(downloaded.headers.get("content-disposition"),/attachment/);
  const deleted = await handleMultiUser(request("/api/v2/files/"+id,"DELETE",undefined,tokenA),e,new URL("https://api.example.test/api/v2/files/"+id));
  assert.equal(deleted.status,200);
  assert.equal(e.fileObjects.size,0);
  assert.equal(e.DB.userFiles.size,0);
});

test("file uploads fail closed when private R2 storage is not configured", async () => {
  const e = env();
  delete e.FILES;
  const register = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"no-storage@gmail.com",displayName:"No Storage",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await register.json()).token;
  const form = new FormData();
  form.append("file",new Blob(["x"],{type:"text/plain"}),"x.txt");
  const response = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  assert.equal(response.status,503);
  assert.equal((await response.json()).code,"PRIVATE_STORAGE_UNAVAILABLE");
});

test("chat reads a user's attached text file as model context", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"chat-file@gmail.com",displayName:"Chat File",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"ملف"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob(["unique attachment text"],{type:"text/plain"}),"context.txt");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"اقرأ الملف",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,200);
  assert.match(e.AI.aiCalls[0].messages.at(-1).content,/unique attachment text/);
  assert.equal(JSON.parse(e.DB.messages[0].attachments_json)[0].id,fileId);
});

test("users can rename only their own conversations", async () => {
  const e = env();
  const first = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"rename-owner@gmail.com",displayName:"First",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const firstData = await first.json();
  const second = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"rename-other@gmail.com",displayName:"Second",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const secondToken = (await second.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"العنوان القديم"},firstData.token),e,new URL("https://api.example.test/api/v2/conversations"));
  const id = (await created.json()).id;
  const renamed = await handleMultiUser(request("/api/v2/conversations/"+id,"PATCH",{title:"عنوان جديد"},firstData.token),e,new URL("https://api.example.test/api/v2/conversations/"+id));
  assert.equal(renamed.status,200);
  assert.equal(e.DB.conversations.get(id).title,"عنوان جديد");
  const forbidden = await handleMultiUser(request("/api/v2/conversations/"+id,"PATCH",{title:"محاولة تغيير"},secondToken),e,new URL("https://api.example.test/api/v2/conversations/"+id));
  assert.equal(forbidden.status,404);
  assert.equal(e.DB.conversations.get(id).title,"عنوان جديد");
  const invalid = await handleMultiUser(request("/api/v2/conversations/"+id,"PATCH",{title:"   "},firstData.token),e,new URL("https://api.example.test/api/v2/conversations/"+id));
  assert.equal(invalid.status,400);
});

test("another user cannot read or delete a conversation they do not own", async () => {
  const e = env();
  const registerOne = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"one@gmail.com",displayName:"One",password:"long-password-1"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const tokenOne = (await registerOne.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"Private"},tokenOne),e,new URL("https://api.example.test/api/v2/conversations"));
  const id = (await created.json()).id;
  const registerTwo = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"two@gmail.com",displayName:"Two",password:"long-password-2"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const tokenTwo = (await registerTwo.json()).token;
  const read = await handleMultiUser(request("/api/v2/conversations/"+id+"/messages","GET",undefined,tokenTwo),e,new URL("https://api.example.test/api/v2/conversations/"+id+"/messages"));
  assert.equal(read.status,404);
  const remove = await handleMultiUser(request("/api/v2/conversations/"+id,"DELETE",undefined,tokenTwo),e,new URL("https://api.example.test/api/v2/conversations/"+id));
  assert.equal(remove.status,404);
  assert.ok(e.DB.conversations.has(id));
});


test("CORS allows only exact HTTPS origins from the configured allowlist", async () => {
  const e = { APP_ORIGIN: "https://dahab-ai.pages.dev, https://rebuild-multi-user-platform.dahab-ai.pages.dev" };
  const allowed = await worker.fetch(new Request("https://api.example.test/api/v2/auth/login", {
    method: "OPTIONS",
    headers: { Origin: "https://rebuild-multi-user-platform.dahab-ai.pages.dev" }
  }), e);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://rebuild-multi-user-platform.dahab-ai.pages.dev");
  assert.match(allowed.headers.get("access-control-allow-methods") || "", /PUT/);

  const blocked = await worker.fetch(new Request("https://api.example.test/api/v2/auth/login", {
    method: "OPTIONS",
    headers: { Origin: "https://malicious.example" }
  }), e);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("video payments stay disabled until a real video engine is available", async () => {
  const e = env();
  const registered = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"video-user@gmail.com",displayName:"Video User",password:"long-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await registered.json()).token;
  const status = await handleMultiUser(request("/api/v2/video/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/video/subscription"));
  assert.equal(status.status,200);
  const offer = (await status.json()).offer;
  assert.equal(offer.available,false);
  assert.equal(offer.amount,null);
  const payment = await handleMultiUser(request("/api/v2/video/payment-requests","POST",{
    senderReference:"TEST-REFERENCE-1234"
  },token),e,new URL("https://api.example.test/api/v2/video/payment-requests"));
  assert.equal(payment.status,503);
});


test("public plan catalogue shows owner-approved monthly prices without enabling payments", async () => {
  const response = await handleMultiUser(request("/api/v2/plans"),env(),new URL("https://api.example.test/api/v2/plans"));
  assert.equal(response.status,200);
  const data = await response.json();
  assert.deepEqual(data.plans.map((p) => [p.id,p.price,p.monthlyMessages,p.monthlyCreationCredits]), [["free",0,20,6],["start",100,100,12],["plus",250,300,24],["business",500,1000,48]]);
  assert.equal(data.paymentsEnabled,false);
});

test("only owner can manually grant a time-limited plan and the event is audited", async () => {
  const e = env();
  const register = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"zazosa03@gmail.com",displayName:"Owner",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const ownerToken = (await register.json()).token;
  const claim = await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},ownerToken),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  assert.equal(claim.status,200);
  const userRegister = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"plan-user@gmail.com",displayName:"Customer",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const customerData = await userRegister.json();
  const customer = customerData.user;
  const assigned = await handleMultiUser(request("/api/v2/admin/subscriptions","POST",{userId:customer.id,planId:"plus",durationDays:30,note:"تم التحقق من الدفع يدوياً"},ownerToken),e,new URL("https://api.example.test/api/v2/admin/subscriptions"));
  assert.equal(assigned.status,201);
  assert.equal(e.DB.subscriptions.get(customer.id).plan_id,"plus");
  assert.equal(e.DB.subscriptionEvents.length,1);
  const customerToken=customerData.token;
  const status=await handleMultiUser(request("/api/v2/subscription","GET",undefined,customerToken),e,new URL("https://api.example.test/api/v2/subscription"));
  assert.equal((await status.json()).subscription.plan.id,"plus");
});

test("ordinary users cannot grant subscriptions", async () => {
  const e=env();
  const registered=await handleMultiUser(request("/api/v2/auth/register","POST",{email:"regular@gmail.com",displayName:"Regular",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token=(await registered.json()).token;
  const response=await handleMultiUser(request("/api/v2/admin/subscriptions","POST",{userId:"someone",planId:"business",durationDays:30,note:"test"},token),e,new URL("https://api.example.test/api/v2/admin/subscriptions"));
  assert.equal(response.status,403);
});



test("owner can view subscription history and cancel with an audited reason", async () => {
  const e = env();
  const ownerReg = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"zazosa03@gmail.com",displayName:"Owner",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const ownerToken = (await ownerReg.json()).token;
  await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},ownerToken),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  const userReg = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"history-user@gmail.com",displayName:"Customer",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const customer = await userReg.json();
  await handleMultiUser(request("/api/v2/admin/subscriptions","POST",{userId:customer.user.id,planId:"start",durationDays:30,note:"تحقق دفع تجريبي"},ownerToken),e,new URL("https://api.example.test/api/v2/admin/subscriptions"));
  const history = await handleMultiUser(request("/api/v2/admin/subscriptions?userId="+customer.user.id,"GET",undefined,ownerToken),e,new URL("https://api.example.test/api/v2/admin/subscriptions?userId="+customer.user.id));
  assert.equal(history.status,200);
  assert.equal((await history.json()).history.length,1);
  const cancelled = await handleMultiUser(request("/api/v2/admin/subscriptions/"+customer.user.id+"/cancel","POST",{note:"طلب المستخدم إيقاف الاشتراك"},ownerToken),e,new URL("https://api.example.test/api/v2/admin/subscriptions/"+customer.user.id+"/cancel"));
  assert.equal(cancelled.status,200);
  assert.equal(e.DB.subscriptions.get(customer.user.id).status,"cancelled");
  assert.equal(e.DB.subscriptionEvents.length,2);
  assert.equal(e.DB.subscriptionEvents[1].action,"cancel");
});

test("ordinary users cannot read subscription administration history", async () => {
  const e = env();
  const registered = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"history-normal@gmail.com",displayName:"Normal",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await registered.json()).token;
  const response = await handleMultiUser(request("/api/v2/admin/subscriptions?userId=abc","GET",undefined,token),e,new URL("https://api.example.test/api/v2/admin/subscriptions"));
  assert.equal(response.status,403);
});


test("owner can suspend and reactivate a user with audited reasons", async () => {
  const e = env();
  const ownerReg = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"zazosa03@gmail.com",displayName:"Owner",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const ownerToken = (await ownerReg.json()).token;
  await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},ownerToken),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  const userReg = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"account-user@gmail.com",displayName:"Customer",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const customer = await userReg.json();
  const suspend = await handleMultiUser(request("/api/v2/admin/users/"+customer.user.id+"/status","POST",{status:"suspended",reason:"مخالفة شروط الاستخدام"},ownerToken),e,new URL("https://api.example.test/api/v2/admin/users/"+customer.user.id+"/status"));
  assert.equal(suspend.status,200);
  assert.equal(e.DB.users.get(customer.user.id).status,"suspended");
  const oldSession = await handleMultiUser(request("/api/v2/auth/me","GET",undefined,customer.token),e,new URL("https://api.example.test/api/v2/auth/me"));
  assert.equal(oldSession.status,401);
  const reactivate = await handleMultiUser(request("/api/v2/admin/users/"+customer.user.id+"/status","POST",{status:"active",reason:"تمت مراجعة البلاغ"},ownerToken),e,new URL("https://api.example.test/api/v2/admin/users/"+customer.user.id+"/status"));
  assert.equal(reactivate.status,200);
  assert.equal(e.DB.users.get(customer.user.id).status,"active");
  assert.equal(e.DB.accountEvents.length,2);
  assert.equal(e.DB.accountEvents[0].action,"suspend");
  assert.equal(e.DB.accountEvents[1].action,"reactivate");
});

test("owner cannot suspend their own account or another owner", async () => {
  const e = env();
  const reg = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"zazosa03@gmail.com",displayName:"Owner",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const owner = await reg.json();
  await handleMultiUser(request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},owner.token),e,new URL("https://api.example.test/api/v2/auth/claim-owner"));
  const self = await handleMultiUser(request("/api/v2/admin/users/"+owner.user.id+"/status","POST",{status:"suspended",reason:"سبب اختباري"},owner.token),e,new URL("https://api.example.test/api/v2/admin/users/"+owner.user.id+"/status"));
  assert.equal(self.status,409);
});

test("monthly AI message quotas are enforced on the server for the free plan", async () => {
  const e = env();
  let aiCalls = 0;
  e.AI.run = async () => { aiCalls += 1; return { response: "رد تجريبي" }; };
  const registered = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"quota-user@gmail.com",displayName:"Quota User",password:"long-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await registered.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"Quota test"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  for (let i = 0; i < 20; i++) {
    const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"رسالة اختبار "+i},token),e,new URL("https://api.example.test/api/v2/chat"));
    assert.equal(response.status,200);
  }
  const blocked = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"الرسالة رقم 21"},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(blocked.status,429);
  assert.equal((await blocked.json()).code,"MONTHLY_LIMIT_REACHED");
  assert.equal(aiCalls,20);
  const status = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  const data = await status.json();
  assert.equal(data.usage.monthlyLimit,20);
  assert.equal(data.usage.requestsUsed,20);
  assert.equal(data.usage.remaining,0);
});

test("image generation uses separate monthly creation credits and refunds failures", async () => {
  const e = env();
  let imageCalls = 0;
  e.AI.run = async () => { imageCalls += 1; return { image: "aGVsbG8=" }; };
  const registered = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"image-credit-user@gmail.com",displayName:"Image Credit User",password:"long-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await registered.json()).token;
  for (let i = 0; i < 6; i++) {
    const response = await handleMultiUser(request("/api/v2/video/generate-image","POST",{prompt:"A cinematic landscape"},token),e,new URL("https://api.example.test/api/v2/video/generate-image"));
    assert.equal(response.status,200);
  }
  const blocked = await handleMultiUser(request("/api/v2/video/generate-image","POST",{prompt:"One more image"},token),e,new URL("https://api.example.test/api/v2/video/generate-image"));
  assert.equal(blocked.status,429);
  assert.equal((await blocked.json()).code,"CREATION_LIMIT_REACHED");
  assert.equal(imageCalls,6);
  const status = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  const usage = (await status.json()).usage;
  assert.equal(usage.creationCreditsUsed,6);
  assert.equal(usage.monthlyCreationCredits,6);
  assert.equal(usage.creationCreditsRemaining,0);

  const failedEnv = env();
  failedEnv.AI.run = async () => { throw new Error("provider unavailable"); };
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"image-credit-refund@gmail.com",displayName:"Image Credit Refund",password:"long-password-123"
  }),failedEnv,new URL("https://api.example.test/api/v2/auth/register"));
  const failedToken = (await signup.json()).token;
  const failed = await handleMultiUser(request("/api/v2/video/generate-image","POST",{prompt:"A mountain"},failedToken),failedEnv,new URL("https://api.example.test/api/v2/video/generate-image"));
  assert.equal(failed.status,502);
  const afterFailure = await handleMultiUser(request("/api/v2/subscription","GET",undefined,failedToken),failedEnv,new URL("https://api.example.test/api/v2/subscription"));
  assert.equal((await afterFailure.json()).usage.creationCreditsUsed,0);
});

test("failed AI generation releases the reserved monthly quota", async () => {
  const e = env();
  e.AI.run = async () => { throw new Error("provider unavailable"); };
  const registered = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"quota-refund@gmail.com",displayName:"Quota Refund",password:"long-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await registered.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"Quota refund"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const failed = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"جرّب"},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(failed.status,502);
  const status = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  const data = await status.json();
  assert.equal(data.usage.requestsUsed,0);
  assert.equal(data.usage.remaining,20);
});

test("chat enforces private file ownership and supports attachment-only messages", async () => {
  const e = env();
  const register = async (email) => {
    const response = await handleMultiUser(request("/api/v2/auth/register","POST",{email,displayName:"Attachment User",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
    return (await response.json()).token;
  };
  const ownerToken = await register("attachment-owner@gmail.com");
  const otherToken = await register("attachment-other@gmail.com");
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"مرفق فقط"},ownerToken),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob(["private content"],{type:"text/plain"}),"other.txt");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+otherToken},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const foreignFileId = (await uploaded.json()).file.id;
  const denied = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"",fileIds:[foreignFileId]},ownerToken),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(denied.status,404);
  assert.equal(e.AI.aiCalls.length,0);
  const ownForm = new FormData();
  ownForm.append("file",new Blob(["own attachment content"],{type:"text/plain"}),"own.txt");
  const ownUpload = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+ownerToken},body:ownForm}),e,new URL("https://api.example.test/api/v2/files"));
  const ownFileId = (await ownUpload.json()).file.id;
  const attachmentOnly = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"",fileIds:[ownFileId]},ownerToken),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(attachmentOnly.status,200);
  assert.match(e.AI.aiCalls[0].messages.at(-1).content,/own attachment content/);
});

test("chat sends owned image attachments to the vision-capable model", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"vision-file@gmail.com",displayName:"Vision File",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"صورة"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:"image/png"}),"picture.png");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"اشرح الصورة",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,200);
  const content = e.AI.aiCalls[0].messages.at(-1).content;
  assert.ok(Array.isArray(content));
  assert.equal(content[1].type,"image_url");
  assert.match(content[1].image_url.url,/^data:image\/png;base64,/);
});

test("chat rejects oversized images before reserving quota", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"vision-limits@gmail.com",displayName:"Vision Limits",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"حدود الصور"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob([new Uint8Array(2 * 1024 * 1024 + 1)],{type:"image/png"}),"large.png");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"حلل",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,413);
  const usage = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  assert.equal((await usage.json()).usage.requestsUsed,0);
});

test("image analysis stays disabled unless explicitly enabled in the Worker environment", async () => {
  const e = env();
  delete e.VISION_ENABLED;
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"vision-off@gmail.com",displayName:"Vision Off",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"رؤية معطلة"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob([new Uint8Array([137,80,78,71])],{type:"image/png"}),"off.png");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"اشرح",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,503);
  assert.equal(e.AI.aiCalls.length,0);
});

test("chat extracts owned PDF text into the current model request", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"pdf-context@gmail.com",displayName:"PDF Context",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"PDF"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob(["%PDF-1.4 test"],{type:"application/pdf"}),"report.pdf");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"لخص التقرير",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,200);
  assert.equal(e.AI.pdfCalls.length,1);
  assert.match(e.AI.aiCalls[0].messages.at(-1).content,/نص مستخرج من ملف PDF للاختبار/);
  assert.equal(e.AI.pdfCalls[0].options.conversionOptions.output.format,"text");
});

test("PDF text extraction is disabled unless explicitly enabled", async () => {
  const e = env();
  delete e.PDF_TEXT_ENABLED;
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"pdf-disabled@gmail.com",displayName:"PDF Disabled",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"PDF"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob(["%PDF-1.4 test"],{type:"application/pdf"}),"report.pdf");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"لخص",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,503);
  assert.equal(e.AI.pdfCalls.length,0);
  const usage = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  assert.equal((await usage.json()).usage.requestsUsed,0);
});

test("PDF conversion failure releases the reserved message quota", async () => {
  const e = env();
  e.AI.toMarkdown = async () => { throw new Error("conversion unavailable"); };
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"pdf-fail@gmail.com",displayName:"PDF Fail",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"PDF"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const form = new FormData();
  form.append("file",new Blob(["%PDF-1.4 test"],{type:"application/pdf"}),"report.pdf");
  const uploaded = await handleMultiUser(new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+token},body:form}),e,new URL("https://api.example.test/api/v2/files"));
  const fileId = (await uploaded.json()).file.id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"لخص",fileIds:[fileId]},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,502);
  const usage = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  assert.equal((await usage.json()).usage.requestsUsed,0);
});

test("private memory is isolated per user and included only in that user's AI context", async () => {
  const e = env();
  const register = async (email) => {
    const response = await handleMultiUser(request("/api/v2/auth/register","POST",{email,displayName:"Memory User",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
    return (await response.json()).token;
  };
  const tokenA = await register("memory-a@gmail.com");
  const tokenB = await register("memory-b@gmail.com");
  const save = await handleMultiUser(request("/api/v2/memory","PUT",{summary:"أفضل أن تكون الإجابات باللهجة السورية، ومشروعي اسمه مشروع خاص أ."},tokenA),e,new URL("https://api.example.test/api/v2/memory"));
  assert.equal(save.status,200);
  const readA = await handleMultiUser(request("/api/v2/memory","GET",undefined,tokenA),e,new URL("https://api.example.test/api/v2/memory"));
  assert.match((await readA.json()).memory,/مشروعي اسمه مشروع خاص أ/);
  const readB = await handleMultiUser(request("/api/v2/memory","GET",undefined,tokenB),e,new URL("https://api.example.test/api/v2/memory"));
  assert.equal((await readB.json()).memory,"");
  const createdA = await handleMultiUser(request("/api/v2/conversations","POST",{title:"A"},tokenA),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationA = (await createdA.json()).id;
  const createdB = await handleMultiUser(request("/api/v2/conversations","POST",{title:"B"},tokenB),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationB = (await createdB.json()).id;
  await handleMultiUser(request("/api/v2/chat","POST",{conversationId:conversationA,message:"مرحبا"},tokenA),e,new URL("https://api.example.test/api/v2/chat"));
  await handleMultiUser(request("/api/v2/chat","POST",{conversationId:conversationB,message:"مرحبا"},tokenB),e,new URL("https://api.example.test/api/v2/chat"));
  const systemA = e.AI.aiCalls[0].messages[0].content;
  const systemB = e.AI.aiCalls[1].messages[0].content;
  assert.match(systemA,/مشروعي اسمه مشروع خاص أ/);
  assert.doesNotMatch(systemB,/مشروعي اسمه مشروع خاص أ/);
});


test("project source is saved remotely and isolated from other users", async () => {
  const e = env();
  const register = async (email) => {
    const response = await handleMultiUser(request("/api/v2/auth/register","POST",{email,displayName:"Project User",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
    return (await response.json()).token;
  };
  const tokenA = await register("project-a@gmail.com");
  const tokenB = await register("project-b@gmail.com");
  const files = { html:"<h1>مشروع أ خاص</h1>", css:"h1{color:green}", js:"console.log('private')" };
  const created = await handleMultiUser(request("/api/v2/projects","POST",{title:"موقعي",description:"اختبار",files},tokenA),e,new URL("https://api.example.test/api/v2/projects"));
  assert.equal(created.status,201);
  const projectId = (await created.json()).id;
  const readOwn = await handleMultiUser(request("/api/v2/projects/"+projectId,"GET",undefined,tokenA),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal(readOwn.status,200);
  assert.equal((await readOwn.json()).project.files.html,files.html);
  const readOther = await handleMultiUser(request("/api/v2/projects/"+projectId,"GET",undefined,tokenB),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal(readOther.status,404);
  const deniedUpdate = await handleMultiUser(request("/api/v2/projects/"+projectId,"PUT",{title:"اختراق",files},tokenB),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal(deniedUpdate.status,404);
  const update = await handleMultiUser(request("/api/v2/projects/"+projectId,"PUT",{title:"نسخة معدلة",description:"تم الحفظ",files:{...files,html:"<h1>تحديث</h1>"}},tokenA),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal(update.status,200);
  const listOther = await handleMultiUser(request("/api/v2/projects","GET",undefined,tokenB),e,new URL("https://api.example.test/api/v2/projects"));
  assert.equal((await listOther.json()).projects.length,0);
  const deniedDelete = await handleMultiUser(request("/api/v2/projects/"+projectId,"DELETE",undefined,tokenB),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal(deniedDelete.status,404);
  const readUpdated = await handleMultiUser(request("/api/v2/projects/"+projectId,"GET",undefined,tokenA),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal((await readUpdated.json()).project.files.html,"<h1>تحديث</h1>");
  const deleted = await handleMultiUser(request("/api/v2/projects/"+projectId,"DELETE",undefined,tokenA),e,new URL("https://api.example.test/api/v2/projects/"+projectId));
  assert.equal(deleted.status,200);
});

test("project source rejects invalid file shapes and oversized content", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"project-validation@gmail.com",displayName:"Project",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const invalid = await handleMultiUser(request("/api/v2/projects","POST",{title:"Bad",files:{html:7,css:"",js:""}},token),e,new URL("https://api.example.test/api/v2/projects"));
  assert.equal(invalid.status,400);
  const oversized = await handleMultiUser(request("/api/v2/projects","POST",{title:"Too large",files:{html:"x".repeat(100001),css:"",js:""}},token),e,new URL("https://api.example.test/api/v2/projects"));
  assert.equal(oversized.status,400);
});


test("chat refunds its quota if a database read fails before Workers AI is called", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"preparation-failure@gmail.com",displayName:"Preparation Failure",password:"long-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"Failure"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const originalPrepare = e.DB.prepare.bind(e.DB);
  e.DB.prepare = (sql) => {
    if (sql.includes("FROM user_memory WHERE user_id")) {
      return { bind() { return this; }, async first() { throw new Error("simulated D1 read failure"); } };
    }
    return originalPrepare(sql);
  };

  const response = await worker.fetch(request("/api/v2/chat","POST",{conversationId,message:"مرحبا"},token),e);
  assert.equal(response.status,502);
  const usage = await handleMultiUser(request("/api/v2/subscription","GET",undefined,token),e,new URL("https://api.example.test/api/v2/subscription"));
  assert.equal((await usage.json()).usage.requestsUsed,0);
  assert.equal(e.AI.aiCalls.length,0);
});


test("identity question returns the short official Dahab AI sentence without calling the model", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{email:"identity@gmail.com",displayName:"Identity User",password:"long-password-123"}),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"الهوية"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"من أنت؟"},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,200);
  assert.equal((await response.json()).reply,"أنا دهب AI، ذكاء اصطناعي من تطوير رائد (Raaddeeb).");
  assert.equal(e.AI.aiCalls.length,0);
});

test("chat requests have a bounded completion length and user attribution", async () => {
  const e = env();
  const signup = await handleMultiUser(request("/api/v2/auth/register","POST",{
    email:"bounded-output@gmail.com",displayName:"Bounded Output",password:"long-password-123"
  }),e,new URL("https://api.example.test/api/v2/auth/register"));
  const token = (await signup.json()).token;
  const created = await handleMultiUser(request("/api/v2/conversations","POST",{title:"Bounded"},token),e,new URL("https://api.example.test/api/v2/conversations"));
  const conversationId = (await created.json()).id;
  const response = await handleMultiUser(request("/api/v2/chat","POST",{conversationId,message:"مرحبا"},token),e,new URL("https://api.example.test/api/v2/chat"));
  assert.equal(response.status,200);
  assert.equal(e.AI.aiCalls[0].max_completion_tokens,1024);
  assert.equal(e.AI.aiCalls[0].user,[...e.DB.users.keys()][0]);
  assert.match(e.AI.aiCalls[0].messages[0].content,/رائد/);
  assert.match(e.AI.aiCalls[0].messages[0].content,/Raaddeeb/);
  assert.match(e.AI.aiCalls[0].messages[0].content,/Gemma من Google/);
  assert.match(e.AI.aiCalls[0].messages[0].content,/لا تنسب تطوير دهب AI إلى Google/);
});


test("guest can start an isolated temporary chat session without registration", async () => {
  const e = env();
  const guestResponse = await handleMultiUser(
    request("/api/v2/auth/guest","POST"),
    e,
    new URL("https://api.example.test/api/v2/auth/guest")
  );
  assert.equal(guestResponse.status,201);
  const guest = await guestResponse.json();
  assert.ok(guest.token);
  assert.equal(guest.expiresIn,24*60*60);
  assert.equal(guest.user.isGuest,true);
  assert.equal(guest.user.email,null);
  assert.equal(guest.user.role,"user");
  assert.equal(e.DB.users.size,1);

  const meResponse = await handleMultiUser(
    request("/api/v2/auth/me","GET",undefined,guest.token),
    e,
    new URL("https://api.example.test/api/v2/auth/me")
  );
  assert.equal(meResponse.status,200);
  assert.equal((await meResponse.json()).user.isGuest,true);

  const conversationResponse = await handleMultiUser(
    request("/api/v2/conversations","POST",{title:"زيارة تجريبية"},guest.token),
    e,
    new URL("https://api.example.test/api/v2/conversations")
  );
  assert.equal(conversationResponse.status,201);
  const conversationId = (await conversationResponse.json()).id;

  const chatResponse = await handleMultiUser(
    request("/api/v2/chat","POST",{conversationId,message:"مرحبا"},guest.token),
    e,
    new URL("https://api.example.test/api/v2/chat")
  );
  assert.equal(chatResponse.status,200);
  assert.equal((await chatResponse.json()).reply,"أهلاً بك");

  const ownerClaim = await handleMultiUser(
    request("/api/v2/auth/claim-owner","POST",{ownerPassword:e.OWNER_PASSWORD},guest.token),
    e,
    new URL("https://api.example.test/api/v2/auth/claim-owner")
  );
  assert.equal(ownerClaim.status,403);
  assert.equal([...e.DB.users.values()][0].role,"user");

  const privateFiles = await handleMultiUser(
    request("/api/v2/files","GET",undefined,guest.token),
    e,
    new URL("https://api.example.test/api/v2/files")
  );
  assert.equal(privateFiles.status,200);
  assert.equal((await privateFiles.json()).storageConfigured,true);
  const guestForm = new FormData();
  guestForm.append("file",new Blob(["guest source code"],{type:"text/plain"}),"guest.js");
  const guestUpload = await handleMultiUser(
    new Request("https://api.example.test/api/v2/files",{method:"POST",headers:{authorization:"Bearer "+guest.token},body:guestForm}),
    e,
    new URL("https://api.example.test/api/v2/files")
  );
  assert.equal(guestUpload.status,201);
  assert.equal((await guestUpload.json()).file.file_name,"guest.js");

  const privateMemory = await handleMultiUser(
    request("/api/v2/memory","GET",undefined,guest.token),
    e,
    new URL("https://api.example.test/api/v2/memory")
  );
  assert.equal(privateMemory.status,403);
});
