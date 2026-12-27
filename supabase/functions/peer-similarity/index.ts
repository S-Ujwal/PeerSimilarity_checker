import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

const url = Deno.env.get("SUPABASE_URL")!;
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const secretKey = secretKeys.default;
if (!url || !secretKey) throw new Error("Supabase server secret is not configured.");

const admin = createClient(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function tokens(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function shingles(words: string[], size = 5): Set<string> {
  const result = new Set<string>();
  for (let i = 0; i <= words.length - size; i++) {
    result.add(words.slice(i, i + size).join(" "));
  }
  return result;
}

function similarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  if (ta.length < 20 || tb.length < 20) return 0;
  const sa = shingles(ta), sb = shingles(tb);
  let common = 0;
  for (const item of sa) if (sb.has(item)) common++;
  const union = sa.size + sb.size - common;
  return union ? Math.round((10000 * common) / union) / 100 : 0;
}

async function requireUser(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || token === auth) throw new Error("Sign in again and retry.");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new Error("Your session is invalid or expired. Sign in again.");
  return data.user;
}

async function reportFor(submissionId: string) {
  const { data: rows, error } = await admin.from("similarity_reports")
    .select("pair_left,pair_right,score,created_at")
    .or(`pair_left.eq.${submissionId},pair_right.eq.${submissionId}`)
    .order("score", { ascending: false });
  if (error) throw error;
  const peerIds = [...new Set((rows ?? []).map((r: any) =>
    r.pair_left === submissionId ? r.pair_right : r.pair_left
  ))];
  if (!peerIds.length) return [];
  const { data: submissions, error: subError } = await admin.from("submissions")
    .select("id,user_id,original_name").in("id", peerIds);
  if (subError) throw subError;
  const userIds = [...new Set((submissions ?? []).map((s: any) => s.user_id))];
  const { data: profiles, error: profileError } = await admin.from("profiles")
    .select("user_id,display_name").in("user_id", userIds);
  if (profileError) throw profileError;
  const subMap = new Map((submissions ?? []).map((s: any) => [s.id, s]));
  const profileMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p.display_name]));
  return (rows ?? []).map((r: any) => {
    const peerId = r.pair_left === submissionId ? r.pair_right : r.pair_left;
    const peer: any = subMap.get(peerId);
    return {
      peer_name: peer ? profileMap.get(peer.user_id) || "Student" : "Student",
      peer_file: peer?.original_name || "Submission",
      similarity: Number(r.score),
      checked_at: r.created_at
    };
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const user = await requireUser(req);
    const body = await req.json();
    const action = body?.action;
    const submissionId = String(body?.submission_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) {
      return json({ error: "Invalid submission." }, 400);
    }

    const { data: own, error: ownError } = await admin.from("submissions")
      .select("id,user_id,assignment_id").eq("id", submissionId).maybeSingle();
    if (ownError) throw ownError;
    if (!own || own.user_id !== user.id) return json({ error: "You can only check your own submission." }, 403);

    const { data: assignment, error: assignmentError } = await admin.from("assignments")
      .select("id,group_id").eq("id", own.assignment_id).maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) return json({ error: "Assignment not found." }, 404);

    const { data: membership, error: membershipError } = await admin.from("group_members")
      .select("group_id").eq("group_id", assignment.group_id).eq("user_id", user.id).maybeSingle();
    if (membershipError) throw membershipError;
    const isAdmin = user.app_metadata?.role === "admin";
    if (!membership && !isAdmin) return json({ error: "You are not a member of this assignment's group." }, 403);

    if (action === "get_report") {
      const matches = await reportFor(submissionId);
      return json({ matches });
    }

    if (action !== "submit_text") return json({ error: "Unknown action." }, 400);
    const extractedText = String(body?.text ?? "");
    if (extractedText.length < 100 || extractedText.length > 120000) {
      return json({ error: "Could not process this file. Extracted text must be between 100 and 120,000 characters." }, 400);
    }
    if (tokens(extractedText).length < 20) {
      return json({ error: "Not enough readable text was found. Check that the PDF contains selectable text, then try again." }, 400);
    }

    const { data: allSubs, error: allError } = await admin.from("submissions")
      .select("id,user_id,original_name").eq("assignment_id", own.assignment_id);
    if (allError) throw allError;
    if ((allSubs ?? []).length > 30) {
      return json({ error: "This free version supports up to 30 submissions per assignment. Ask the admin to split the group or reduce the assignment size." }, 400);
    }

    const { error: storeError } = await admin.from("peer_submission_texts").upsert({
      submission_id: submissionId,
      assignment_id: own.assignment_id,
      user_id: user.id,
      extracted_text: extractedText,
      updated_at: new Date().toISOString()
    }, { onConflict: "submission_id" });
    if (storeError) throw storeError;

    const otherIds = (allSubs ?? []).map((s: any) => s.id).filter((id: string) => id !== submissionId);
    let stored: any[] = [];
    if (otherIds.length) {
      const { data, error } = await admin.from("peer_submission_texts")
        .select("submission_id,extracted_text").eq("assignment_id", own.assignment_id)
        .in("submission_id", otherIds);
      if (error) throw error;
      stored = data ?? [];
    }

    const comparisons = stored.map((item: any) => {
      const left = submissionId < item.submission_id ? submissionId : item.submission_id;
      const right = submissionId < item.submission_id ? item.submission_id : submissionId;
      return {
        assignment_id: own.assignment_id,
        pair_left: left,
        pair_right: right,
        score: similarity(extractedText, item.extracted_text),
        matched_excerpt: null,
        algorithm: "server-token-shingle-jaccard-v1"
      };
    });

    const { error: deleteLeftError } = await admin.from("similarity_reports")
      .delete().eq("assignment_id", own.assignment_id).eq("pair_left", submissionId);
    if (deleteLeftError) throw deleteLeftError;
    const { error: deleteRightError } = await admin.from("similarity_reports")
      .delete().eq("assignment_id", own.assignment_id).eq("pair_right", submissionId);
    if (deleteRightError) throw deleteRightError;

    for (let i = 0; i < comparisons.length; i += 100) {
      const { error } = await admin.from("similarity_reports").insert(comparisons.slice(i, i + 100));
      if (error) throw error;
    }

    const matches = await reportFor(submissionId);
    return json({
      matches,
      checked_count: stored.length,
      total_count: Math.max(0, (allSubs ?? []).length - 1),
      pending_count: Math.max(0, (allSubs ?? []).length - 1 - stored.length),
      message: stored.length === otherIds.length
        ? "Comparison complete."
        : "Compared against submissions that have been processed. Other students' submissions will be included after they run their check."
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Similarity check failed." }, 400);
  }
});
