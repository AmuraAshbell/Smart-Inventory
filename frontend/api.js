let token = null;

export async function loadToken() {
  token = (await (await fetch('/api/auth/csrf')).json()).data.csrfToken;
}

export async function api(url, method = 'GET', body, extra = {}) {
  const isFile = body instanceof FormData;
  const res = await fetch(`/api${url}`, {
    method,
    headers: { ...(!isFile && { 'Content-Type': 'application/json' }), 'X-CSRF-Token': token ?? '', ...extra },
    body: isFile ? body : body && JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    const detail = json.errors?.map((e) => `${e.field}: ${e.message}`).join(', ');
    throw Object.assign(new Error(detail ? `${json.message}. ${detail}` : json.message), { status: res.status });
  }
  if (json.data?.csrfToken) token = json.data.csrfToken;
  return json.data;
}
