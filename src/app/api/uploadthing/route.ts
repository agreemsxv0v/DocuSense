import { createRouteHandler } from "uploadthing/next";
 
import { ourFileRouter } from "./core";
 
// seconds a hosted request may run; reading and indexing a large file is slow
export const maxDuration = 300;

// Export routes for Next App Router
export const { GET, POST } = createRouteHandler({
  router: ourFileRouter,
});