// api/_adminAuth.js
// Who is calling? Shared by api/admin.js and api/_sendBrevoEmail.js so both
// apply exactly the same rules. (Underscore file — not deployed as its own
// Vercel function.)

// The signed-in Supabase user behind the request's Bearer token, or null.
export async function callerFrom(db, req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

// Evolve admin wins over Anant roles; an unverified email counts as nobody,
// so signing up with someone else's address gets you nothing.
export async function roleOf(db, user) {
  const email = user?.email?.toLowerCase();
  if (!email || !user.email_confirmed_at) return { role: null };
  const [{ data: evolve }, { data: anuAdmin }, { data: faculty }] = await Promise.all([
    db.from("admin_users").select("email").eq("email", email).maybeSingle(),
    db.from("anu_admins").select("id, first_name, last_name, auth_user_id").eq("anu_email", email).maybeSingle(),
    db.from("anu_faculty").select("id, first_name, last_name, stream, program, auth_user_id").eq("anu_email", email).maybeSingle()
  ]);
  if (evolve) return { role: "evolve", email };
  if (anuAdmin) return { role: "anant_admin", email, person: anuAdmin, table: "anu_admins" };
  if (faculty) return { role: "anant_faculty", email, person: faculty, table: "anu_faculty" };
  return { role: null, email };
}
