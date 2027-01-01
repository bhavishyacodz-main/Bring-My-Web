import {test,expect} from "vitest";
import {verifiedAuthenticationTime as time} from "../src/server/auth/recent-auth";
import {effectiveListingPlans as plans} from "../src/features/designs/listing-prices";

test("Google freshness comes from the verified login, never refresh time",()=>{
 const amr=[{method:"oauth",timestamp:100},{method:"token_refresh",timestamp:900}];
 expect(time({amr})).toBe(100);
 expect(time({auth_time:70,amr})).toBe(70);
 expect(Number.isFinite(time({iat:900,amr:amr.slice(1)}))).toBe(false);
 expect(Number.isFinite(time({auth_time:"bad",amr}))).toBe(false);
});
test("selected plans replace the family durations and inherit active limits",()=>{
 const family=[{durationDays:30,priceInr:299,limit:10}];
 expect(plans(family,{"3":49,"15":99,"365":999},true).map(p=>[p.durationDays,p.priceInr,p.limit])).toEqual([[3,49,10],[15,99,10],[365,999,10]]);
 expect(plans(family,{"30":199})[0].priceInr).toBe(199);
 expect(plans([],{"3":49},true)).toEqual([]);
});
