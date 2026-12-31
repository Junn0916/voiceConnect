import { Mp3Encoder } from "npm:@breezystack/lamejs@1.2.7";
import WebSocket from "npm:ws@8.23.0";
import { handleEcho } from "./handler.mjs";

Deno.serve((req: Request) => handleEcho(req, {
  get: (key: string) => Deno.env.get(key),
  request: fetch,
  Encoder: Mp3Encoder,
  connect: (token: string) => new WebSocket(
    "wss://api.openai.com/v1/realtime/translations?model=gpt-realtime-translate",
    { headers: { Authorization: "Bearer " + token }, handshakeTimeout: 7000,
      maxPayload: 1048576, followRedirects: false, perMessageDeflate: false },
  ),
}));
