import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Only these backend paths are forwarded; anything else gets a 404.
const id = "[a-f0-9]{32}";
const instructorPath = new RegExp(
  `^instructor/(?:auth/(?:register|login|logout|me)|courses(?:/${id}(?:/(?:` +
    [
      `documents(?:/${id})?`,
      `enrolments(?:/${id})?`,
      `history`,
      `insights/status`,
      `reinforcement-weeks`,
      `weeks/[0-9]{1,2}/insights(?:/status)?`,
      `weeks/[0-9]{1,2}/class-insights(?:/retry)?`,
      `quiz-schedules(?:/${id})?`,
      `question-sets(?:/${id}(?:/(?:publish|close|reopen|results|questions/${id}(?:/options/[0-3]/review)?))?)?`,
    ].join("|") +
    `))?)?)$`,
);
const studentPath = new RegExp(
  `^student/(?:` +
    [
      `auth/(?:register|login|logout|me)`,
      `dashboard`,
      `enrolments/[A-Za-z0-9_-]+`,
      `courses/${id}/(?:question-sets|answered-question-sets(?:/${id})?)`,
      `courses/${id}/insights(?:/[0-9]{1,2})?`,
      `question-sets/${id}(?:/responses)?`,
    ].join("|") +
    `)$`,
);
// PATCH only edits a course's details (B6).
const patchPath = new RegExp(`^instructor/courses/${id}$`);

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) 
{
  const path = (await context.params).path.join("/");
  if ((!instructorPath.test(path) && !studentPath.test(path)) || (request.method === "PATCH" && !patchPath.test(path))) {
    return Response.json({ detail: "Not found." }, { status: 404 });
  }
  try {
    const url = new URL(`/api/${path}${request.nextUrl.search}`, process.env.API_BASE_URL);
    const options: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers: {
        "Content-Type": request.headers.get("content-type") || "application/json",
        ...(request.headers.get("cookie") ? { Cookie: request.headers.get("cookie")! } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(600_000),
    };
    if (request.method === "POST" || request.method === "PATCH") {
      options.body = request.body;
      options.duplex = "half";
    }
    const response = await fetch(url, options);
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...(response.headers.get("set-cookie")
          ? { "Set-Cookie": response.headers.get("set-cookie")! }
          : {}),
      },
    });
  } catch {
    return Response.json(
      { detail: "Couldn’t reach EduCatalyst. Try again shortly." },
      { status: 503 },
    );
  }
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
