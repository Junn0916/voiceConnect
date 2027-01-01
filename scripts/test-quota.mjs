import assert from "node:assert/strict";
import { createSharedQuota } from "../src/quota-flame.mjs";
import { liveTransport } from "../src/cloud-live.mjs";
const now = Date.now();
const grant = {
  id: "first", allowance: 600000, spent: 10000, authorized_until: new Date(now + 60000).toISOString(),
  ends_at: new Date(now + 120000).toISOString(),
};
const measure = createSharedQuota();
const zero = { left: 0, maximum: 0, fueled: false };
assert.deepEqual(measure([grant],now),{left:590000, maximum:600000, fueled:false});
const batch = [grant, {...grant,id:"second",room_closed:true}, {...grant,id:"expired",authorized_until:new Date(now).toISOString()},
  {...grant,id:"stopped",stopped:true}, {...grant,id:"used",spent:grant.allowance}, grant];
assert.deepEqual(measure(batch,now),{left:1180000,maximum:1200000,fueled:true});
assert.equal(measure(batch,now).fueled, false);
assert.equal(measure([grant,{...batch[1],spent:600000}],now).fueled,false);
assert.equal(measure(batch,now).fueled,false,"refunding a reservation is not a new pledge");
assert.deepEqual(measure([{...grant,spent:12000,room_closed:true}],now),{left:588000,maximum:600000,fueled:false});
assert.deepEqual(measure(batch,now+61000),zero);
assert.deepEqual(measure([],now),zero);
const many = Array.from({length:103},(_,id)=>({...grant,id:String(id)}));
assert.deepEqual(measure(many, now), {left:590000*103,maximum:600000*103,fueled:true});
const base = "https://test.invalid";
const echo = liveTransport(base,(input,init)=>({input,init}),true);
const live = liveTransport(base,echo.request);
for (const [rpc,operation] of [["sonora_live","create"],["sonora_echo_room","enter"]]) {
  live.request(base+"/rest/v1/rpc/"+rpc,{method:"POST",body:JSON.stringify({operation,instance:rpc})});
}
assert.equal(echo.cancel("sonora_live","other"),null);
const left = echo.cancel("sonora_echo_room","channel");
assert.equal(left.input,base+"/rest/v1/rpc/sonora_echo_room");
assert.equal(left.init.keepalive,true);
assert.deepEqual(JSON.parse(left.init.body),{operation:"leave",instance:"sonora_echo_room",target:"channel"});
assert.equal(JSON.parse(live.cancel("sonora_live","ticket").init.body).operation,"cancel");
console.log("Verified pooled time, single bursts, deadlines and independent exit requests.");
