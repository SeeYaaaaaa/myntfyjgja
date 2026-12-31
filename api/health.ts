import type { IncomingMessage, ServerResponse } from 'node:http';

type VercelRequest = IncomingMessage & {
  method?: string;
};

type VercelResponse = ServerResponse & {
  status?: (code: number) => VercelResponse;
  json?: (payload: unknown) => void;
};

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const nextRes = res.status(statusCode);
    if (typeof nextRes.json === 'function') {
      nextRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  const fonnteConfigured = Boolean((process.env.FONNTE_TOKEN || '').trim());
  const metaConfigured = Boolean(
    (process.env.WHATSAPP_ACCESS_TOKEN || '').trim() &&
      (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
  );

  sendJson(res, 200, {
    ok: true,
    service: 'MyNotify API',
    otpConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    whatsappOtpConfigured: fonnteConfigured || metaConfigured,
    whatsappProviders: {
      fonnte: fonnteConfigured,
      meta: metaConfigured,
    },
    timestamp: new Date().toISOString(),
  });
}
