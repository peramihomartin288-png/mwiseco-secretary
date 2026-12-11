import "jsr:@supabase/functions-js/edge-runtime.d.ts"

// The temporary payment-test endpoint is retired in production.
Deno.serve((_req: Request) => {
  return new Response(JSON.stringify({
    error: "Endpoint ya majaribio imezimwa. Mfumo wa production hutumia Dvary Pay Live.",
  }), {
    status: 410,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  })
})
