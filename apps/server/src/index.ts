import { createServer } from "./server.js";

const port = Number(process.env.PORT ?? 8080);
createServer(port).on("listening", () => console.log(`mahjong server listening on :${port}`));
