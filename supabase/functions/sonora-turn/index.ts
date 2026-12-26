import { issueRelay } from "./relay.mjs";

Deno.serve((request) => issueRelay(request, (name: string) => Deno.env.get(name), fetch));
