export async function healthResponse(checkDatabase: () => Promise<unknown>) {
  let connected = false;
  try {
    await checkDatabase();
    connected = true;
  } catch {
    // The endpoint intentionally uses a stable public response for every database failure.
  }
  return Response.json({
    status: connected ? "healthy" : "degraded",
    application: "available",
    database: connected ? "connected" : "unavailable",
    timestamp: new Date().toISOString(),
  }, { status: connected ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
