import type {SupabaseClient} from '@supabase/supabase-js';
import {getProfiProfitSupabase} from '../supabase';

type SignedAsset = {src: string; expiresAt: number};
type AssetBucket = 'classroom-images' | 'classroom-media';
const inFlightByClient = new WeakMap<SupabaseClient, Map<string, Promise<SignedAsset>>>();

async function requestSignedAsset(
  client: SupabaseClient,
  body: Record<string, unknown>,
  failureMessage: string,
): Promise<SignedAsset> {
  const started = Date.now();
  const {data, error} = await client.functions.invoke('student-material-image', {body});
  if (error || !data?.signedUrl) throw Error(failureMessage);
  const value = data.expiresIn;
  const seconds = typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(value, 300) : 300;
  return {src: data.signedUrl, expiresAt: started + seconds * 1000};
}

export function teacherClassroomAssetUrl(bucket: AssetBucket, path: string) {
  return requestSignedAsset(getProfiProfitSupabase(), {teacher: true, bucket, path},
    'Unable to open media. Check your access.');
}

export function studentClassroomAssetUrl(
  bucket: AssetBucket,
  path: string,
  scope: string,
  failureMessage: string,
): Promise<SignedAsset> {
  const context = JSON.parse(scope.slice('public-image:'.length));
  const token = new URLSearchParams(location.search).get('token');
  const body = bucket === 'classroom-images'
    ? {...context, ...(token !== null ? {accessToken: token} : {}), path}
    : {...context, ...(token ? {accessToken: token} : {}), bucket, path};
  const client = getProfiProfitSupabase();
  // The student signer checks the capability and material context from the body.
  // Teacher authorization is tied to the current session on each request.
  if (body.teacher === true) return requestSignedAsset(client, body, failureMessage);

  const key = JSON.stringify([bucket, scope, body]);
  let inFlight = inFlightByClient.get(client);
  if (!inFlight) {
    inFlight = new Map();
    inFlightByClient.set(client, inFlight);
  }
  const existing = inFlight.get(key);
  if (existing) return existing;
  const pending = requestSignedAsset(client, body, failureMessage).finally(() => inFlight.delete(key));
  inFlight.set(key, pending);
  return pending;
}

export function studentDiagnosticAudioUrl(
  client: SupabaseClient, accessToken: string, attemptId: string, exerciseId: string,
) {
  return requestSignedAsset(client, {diagnostic:true, accessToken, attemptId, exerciseId},
    'Unable to open media. Check your access.');
}
