export class ApiError extends Error {
  constructor(status, { error, fields } = {}) {
    super(error || 'Something went wrong. Please try again.');
    this.status = status;
    this.fields = fields || {};
  }
}

export async function api(method, path, body, headers = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { ...(method !== 'GET' && { 'Content-Type': 'application/json' }), ...headers },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, { error: 'You seem to be offline. Check your connection and try again.' });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}
