// A small client for the BigQuery REST API. Works in Node and in Cloudflare, signs in with a service account key.
const b64 = (x) => btoa(typeof x === "string" ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function bigquery(key, base = "https://bigquery.googleapis.com") {
  let token, until = 0;
  async function signIn() {
    if (token && Date.now() < until) return token;
    const now = Math.floor(Date.now() / 1000), body = `${b64('{"alg":"RS256","typ":"JWT"}')}.${b64(JSON.stringify({ iss: key.client_email, scope: "https://www.googleapis.com/auth/bigquery", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }))}`;
    const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0)), k = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const jwt = `${body}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, new TextEncoder().encode(body)))}`;
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }), signal: AbortSignal.timeout(10000) }), t = await r.json();
    if (!r.ok) throw Object.assign(new Error("BigQuery sign-in failed"), { status: r.status });
    until = Date.now() + (t.expires_in - 120) * 1000; return (token = t.access_token);
  }
  async function call(method, path, body, type = "application/json") {
    const r = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${await signIn()}`, "Content-Type": type }, body: body && typeof body !== "string" && !(body instanceof Uint8Array) ? JSON.stringify(body) : body, signal: AbortSignal.timeout(body instanceof Uint8Array ? 120000 : 30000) });
    const text = await r.text(), data = text ? JSON.parse(text) : {};
    if (!r.ok) throw Object.assign(new Error(data.error?.message || `BigQuery ${r.status}`), { status: r.status, reason: data.error?.errors?.[0]?.reason });
    return data;
  }
  const project = `/bigquery/v2/projects/${key.project_id}`, dataset = (d) => (d ? { defaultDataset: { projectId: key.project_id, datasetId: d } } : {});
  const value = (v, f) => v === null ? null : /INT|FLOAT|NUMERIC/.test(f.type) ? Number(v) : f.type === "BOOLEAN" ? v === "true" : v;
  return {
    project: key.project_id, call, path: project,
    // Runs nothing. BigQuery says what kind of statement it is, which tables it reads and how much, or what is wrong with it.
    async plan(sql, set) {
      const s = (await call("POST", `${project}/jobs`, { configuration: { dryRun: true, query: { query: sql, useLegacySql: false, ...dataset(set) } } })).statistics;
      return { type: s.query.statementType, tables: (s.query.referencedTables || []).map((t) => `${t.datasetId}.${t.tableId}`), bytes: Number(s.totalBytesProcessed) };
    },
    async run(sql, set, { maxBytes = 200e6, maxRows = 200 } = {}) {
      const r = await call("POST", `${project}/queries`, { query: sql, useLegacySql: false, ...dataset(set), maximumBytesBilled: String(maxBytes), maxResults: maxRows, timeoutMs: 20000 });
      if (!r.jobComplete) throw new Error("The query took too long");
      const fields = r.schema?.fields || [];
      return { columns: fields.map((f) => ({ name: f.name, type: f.type })), rows: (r.rows || []).map((x) => x.f.map((c, i) => value(c.v, fields[i]))), total: Number(r.totalRows || 0) };
    },
  };
}
