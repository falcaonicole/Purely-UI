import { storage } from '#imports';
import { z } from 'zod';
import { env } from '@/lib/env';
import { analysisJobSchema, analysisResultSchema, type AnalysisJob } from '@/schemas/analysis';
import { NonEmptyStringSchema } from '@/schemas/common';

const baseUrl = env.VITE_API_BASE_URL;
const tokenKey = `local:analysis_client:${baseUrl}` as const;
const tokenLifetime = 24 * 60 * 60 * 1000;
const clientSchema = z.object({ token: NonEmptyStringSchema });
const cachedClientSchema = clientSchema.extend({ expiresAt: z.number() });

async function registerClient(): Promise<string> {
  const expiresAt = Date.now() + tokenLifetime;
  const response = await fetch(`${baseUrl}/v1/clients`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 201) throw new Error('Client registration failed');
  const { token } = clientSchema.parse(await response.json());
  await storage.setItem(tokenKey, { token, expiresAt });
  return token;
}

// Simultaneous captures and polls share one registration, including after a 401.
let registration: Promise<string> | undefined;
export async function getClientToken(rejectedToken?: string): Promise<string> {
  if (registration) return registration;
  const cached = cachedClientSchema.safeParse(await storage.getItem(tokenKey));
  if (cached.success && cached.data.expiresAt > Date.now() && cached.data.token !== rejectedToken) {
    return cached.data.token;
  }
  registration ??= registerClient().finally(() => {
    registration = undefined;
  });
  return registration;
}

async function authorisedRequest(path: string, body?: string): Promise<Response> {
  const send = (token: string) =>
    fetch(`${baseUrl}/v1/analyse${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

  const token = await getClientToken();
  const response = await send(token);
  if (response.status !== 401) return response;
  return send(await getClientToken(token));
}

export async function submitProduct(fields: Record<string, string>) {
  const response = await authorisedRequest('', JSON.stringify(fields));
  if (response.status === 200) return analysisResultSchema.parse(await response.json());
  if (response.status !== 202) throw new Error('Analysis submission failed');
  return { status: 'pending' as const, ...analysisJobSchema.parse(await response.json()) };
}

export async function retrieveAnalysis({ jobId, requestId }: AnalysisJob) {
  const response = await authorisedRequest(
    `/${encodeURIComponent(jobId)}?requestId=${encodeURIComponent(requestId)}`,
  );
  if (response.status === 202) return null;
  if (response.status !== 200) throw new Error('Analysis lookup failed');
  const body = await response.json();
  if ((body.requestId && body.requestId !== requestId) || (body.jobId && body.jobId !== jobId)) {
    throw new Error('Mismatched analysis response');
  }
  return analysisResultSchema.parse(body);
}
