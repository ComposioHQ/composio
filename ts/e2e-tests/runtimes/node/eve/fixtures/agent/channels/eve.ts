import type { AuthFn } from 'eve/channels/auth';
import { eveChannel } from 'eve/channels/eve';

// Bearer tokens name two fixed test users, so one session can be steered by a
// second person. Never accept this outside a test fixture.
const testUsers: AuthFn<Request> = async request => {
  const id = request.headers.get('authorization')?.replace(/^Bearer /, '');

  if (id !== 'alice' && id !== 'bob') return null;

  return { authenticator: 'e2e', principalId: id, principalType: 'user', attributes: {} };
};

export default eveChannel({
  auth: [testUsers],
  // eve serves a session only to its members; the steering test needs bob in alice's.
  sessionAccess: () => true,
  turnPolicy: { mode: 'steer', principal: 'retain' },
});
