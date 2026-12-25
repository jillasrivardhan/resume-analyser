const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const apiSource = fs.readFileSync(path.join(__dirname, "..", "src", "lib", "api.ts"), "utf8");
const apiCode = ts.transpileModule(apiSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;

class TestFormData {
  append() {}
}

function loadApi(fetch) {
  const module = { exports: {} };
  vm.runInNewContext(apiCode, {
    exports: module.exports,
    module,
    fetch,
    window: {},
    process: { env: {} },
    FormData: TestFormData,
  });
  return module.exports;
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test("concurrent first requests share one guest session initialization", async () => {
  let guestRequests = 0;
  const api = loadApi(async (url) => {
    if (url.endsWith("/auth/me")) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return jsonResponse({}, 401);
    }
    if (url.endsWith("/auth/guest")) {
      guestRequests += 1;
      return jsonResponse({ access_token: "one-session-token" });
    }
    throw new Error(`Unexpected request: ${url}`);
  });

  const tokens = await Promise.all(Array.from({ length: 8 }, () => api.ensureSession()));

  assert.equal(guestRequests, 1);
  assert.deepEqual([...new Set(tokens)], ["one-session-token"]);
});

test("resume upload and analysis use the same guest identity", async () => {
  let guestRequests = 0;
  const authorizationHeaders = [];
  const api = loadApi(async (url, init = {}) => {
    if (url.endsWith("/auth/me")) return jsonResponse({}, 401);
    if (url.endsWith("/auth/guest")) {
      guestRequests += 1;
      return jsonResponse({ access_token: "resume-owner-token" });
    }
    if (url.endsWith("/resumes/upload")) {
      authorizationHeaders.push(init.headers.Authorization);
      return jsonResponse({ resume_id: "resume-1", parsed: {} });
    }
    if (url.endsWith("/jobs/analyze")) {
      authorizationHeaders.push(init.headers.Authorization);
      return jsonResponse({ job_id: "job-1" });
    }
    throw new Error(`Unexpected request: ${url}`);
  });

  const uploaded = await api.uploadResume(null, "A sufficiently detailed resume for session testing.");
  const analysis = await api.startAnalysis({
    resume_id: uploaded.resume_id,
    job_description: "A sufficiently detailed target role for session testing.",
    target_role: "Engineer",
    github_username: "octocat",
  });

  assert.equal(analysis.job_id, "job-1");
  assert.equal(guestRequests, 1);
  assert.deepEqual(authorizationHeaders, [
    "Bearer resume-owner-token",
    "Bearer resume-owner-token",
  ]);
});

test("an existing cookie session is reused without creating a guest", async () => {
  let guestRequests = 0;
  const requests = [];
  const api = loadApi(async (url, init = {}) => {
    if (url.endsWith("/auth/me")) return jsonResponse({ user_id: "existing-user" });
    if (url.endsWith("/auth/guest")) {
      guestRequests += 1;
      return jsonResponse({ access_token: "unexpected-token" });
    }
    if (url.endsWith("/resumes/upload") || url.endsWith("/jobs/analyze")) {
      requests.push(init);
      return url.endsWith("/resumes/upload")
        ? jsonResponse({ resume_id: "resume-2", parsed: {} })
        : jsonResponse({ job_id: "job-2" });
    }
    throw new Error(`Unexpected request: ${url}`);
  });

  const uploaded = await api.uploadResume(null, "Another detailed resume for cookie session testing.");
  await api.startAnalysis({
    resume_id: uploaded.resume_id,
    job_description: "Another detailed target role for cookie session testing.",
    target_role: "Engineer",
    github_username: "octocat",
  });

  assert.equal(guestRequests, 0);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => request.credentials === "include"));
  assert.ok(requests.every((request) => !request.headers.Authorization));
});
