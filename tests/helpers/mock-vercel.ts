/**
 * A tiny Vercel-style request/response harness so API route handlers can be
 * exercised end-to-end (routing, validation, error envelopes) without a server.
 */
export type MockResponse = {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  ended: boolean;
  setHeader(name: string, value: string): void;
  getHeader(name: string): string | undefined;
  status(code: number): MockResponse;
  json(payload: unknown): MockResponse;
  end(): MockResponse;
};

export function createRes(): MockResponse {
  const res: MockResponse = {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
    setHeader(name, value) {
      res.headers[name.toLowerCase()] = String(value);
    },
    getHeader(name) {
      return res.headers[name.toLowerCase()];
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      res.ended = true;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

export type MockRequest = {
  method: string;
  url: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body?: unknown;
};

export function createReq(
  url = '/api/test',
  { method = 'GET', body, headers = {}, query }: Partial<MockRequest> & { query?: Record<string, string> } = {}
): MockRequest {
  const parsed = new URL(url, 'http://localhost');
  const merged: Record<string, string> = {};
  parsed.searchParams.forEach((value, key) => {
    merged[key] = value;
  });
  return {
    method,
    url,
    query: { ...merged, ...query },
    headers: { 'content-type': 'application/json', ...headers },
    body,
  };
}

export const VALID_LISTENER = '3f0c1a7e-9b2d-4c5e-8f1a-2b3c4d5e6f70';
