import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient, type Session } from "@supabase/supabase-js";

function localUrl(value: string | undefined, label: string) {
  const url = new URL(value ?? "");
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname)
  ) {
    throw new Error(
      label + " must point to a local HTTP service for this test.",
    );
  }
  return url;
}

const supabaseUrl = localUrl(process.env.SUPABASE_URL, "SUPABASE_URL");
const apiUrl = localUrl(
  process.env.STAGE1_API_URL ?? "http://127.0.0.1:3001",
  "STAGE1_API_URL",
);
const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!publicKey || !secretKey)
  throw new Error("Configure the local Supabase keys before running.");

const auth = { autoRefreshToken: false, persistSession: false };
const admin = createClient(supabaseUrl.href, secretKey, { auth });
const fixtureIds: string[] = [];

async function register(): Promise<Session> {
  const client = createClient(supabaseUrl.href, publicKey!, { auth });
  const credentials = {
    email: "alumnx-" + randomUUID() + "@example.org",
    password: randomUUID() + "Aa1!",
  };
  const { data, error } = await client.auth.signUp({
    ...credentials,
    options: { data: { role: "ADMIN" } },
  });
  if (data.user) fixtureIds.push(data.user.id);
  if (error || !data.session)
    throw new Error("Local signup did not issue a session.");
  const signIn = await client.auth.signInWithPassword(credentials);
  if (signIn.error || !signIn.data.session)
    throw new Error("Local password login did not issue a session.");
  return signIn.data.session;
}

async function request(
  path: string,
  status: number,
  session?: Session,
  body?: object,
) {
  const response = await fetch(new URL(path, apiUrl), {
    method: body ? "POST" : "GET",
    headers: {
      ...(session ? { Authorization: "Bearer " + session.access_token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(
    response.status,
    status,
    path + " returned an unexpected status",
  );
  return response.json();
}

try {
  await request("/api/me", 401);
  const owner = await register();
  const visitor = await register();
  const profile = await request("/api/me", 200, owner);
  assert.equal(profile.id, owner.user.id);
  assert.equal(profile.role, "USER");

  const conversation = await request("/api/conversations", 201, owner, {
    title: "Stage 1 fixture",
  });
  const messagesPath = "/api/conversations/" + conversation.id + "/messages";
  const sent = await request(messagesPath, 201, owner, {
    text: "Local persistence check.",
  });
  assert.equal(sent[0].author, "USER");
  assert.equal((await request(messagesPath, 200, owner))[0].id, sent[0].id);
  assert.deepEqual(await request("/api/conversations", 200, visitor), []);
  await request(messagesPath, 404, visitor);
  await request("/api/admin/staff/invitations", 403, owner, {});

  const suspension = await admin
    .from("profiles")
    .update({ status: "SUSPENDED" })
    .eq("id", owner.user.id);
  if (suspension.error)
    throw new Error("Local fixture could not be suspended.");
  await request("/api/conversations", 403, owner);
  console.log(
    "Passed local signup, role, conversation, ownership, and suspension checks.",
  );
} finally {
  for (const id of fixtureIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) {
      console.error("Could not remove a synthetic local test user.");
      process.exitCode = 1;
    }
  }
}
