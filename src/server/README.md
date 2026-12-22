# Server-side application boundary

Place server-only orchestration and application services here. Keep provider adapters and domain rules behind explicit interfaces. Never import server-only modules into Client Components or expose secrets to the browser. Add a server-only guard when executable server modules are introduced.
