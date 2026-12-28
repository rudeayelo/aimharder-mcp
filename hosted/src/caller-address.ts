import { getIP } from 'better-auth/api';

/** Cloudflare's address of the caller (an IPv6 one by its /64), for the limits that count per address. Requests without one share a count. */
export const callerAddress = (request: Request) => getIP(request, { advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } } }) ?? 'unknown';
