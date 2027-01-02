import { beforeEach, describe, expect, it, vi } from "vitest";
import { affiliateAction } from "@/features/affiliate/actions";

const mocks = vi.hoisted(() => ({
  user:vi.fn(), owner:vi.fn(), mfa:vi.fn(), rpc:vi.fn(), redirect:vi.fn(), refresh:vi.fn(),
}));
vi.mock("@/lib/supabase/server",()=>({createClient:()=>({auth:{getUser:mocks.user}})}));
vi.mock("@/lib/supabase/service",()=>({createServiceClient:()=>({rpc:mocks.rpc})}));
vi.mock("@/server/auth/require-owner",()=>({isOwnerUserId:mocks.owner}));
vi.mock("@/server/auth/owner-step-up",()=>({hasOwnerStepUp:mocks.mfa}));
vi.mock("next/cache",()=>({revalidatePath:mocks.refresh}));
vi.mock("next/navigation",()=>({redirect:mocks.redirect}));

const actor="11111111-1111-4111-8111-111111111111";
const id="22222222-2222-4222-8222-222222222222";
function submit(action:string,value="",confirmed="yes"){
  const form=new FormData();
  for(const [key,item] of Object.entries({action,value,id,confirmed,p_actor:id,p_owner:"true",amount:"90000"})) form.set(key,item);
  return affiliateAction("",form);
}
describe("affiliate server authorization",()=>{
  beforeEach(()=>{
    vi.clearAllMocks();
    mocks.user.mockResolvedValue({data:{user:{id:actor}}});
    mocks.owner.mockReturnValue(false);
    mocks.mfa.mockResolvedValue(false);
    mocks.rpc.mockResolvedValue({data:"saved"});
  });
  it.each([["digital-invitation", "/templates/digital-invitation"], ["//example.org", "/templates"]])("opens a safe destination after accepting %s", async (design, path) => {
    mocks.rpc.mockResolvedValue({data:"accepted"});
    const form = new FormData();
    form.set("action","accept");
    form.set("value","1234567890abcdef");
    form.set("design",design);
    await affiliateAction("",form);
    expect(mocks.redirect).toHaveBeenCalledWith(path);
  });
  it("rejects unverified sessions and missing consent",async()=>{
    await submit("join");
    mocks.user.mockResolvedValue({data:{user:null}});
    await submit("request","partner@upi");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each(["reserve","paid","return"])("requires both owner and step-up for %s",async action=>{
    await submit(action,"123456789012");
    mocks.owner.mockReturnValue(true);
    await submit(action,"123456789012");
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.mfa.mockResolvedValue(true);
    await submit(action,"123456789012");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("affiliate_action",{
      p_actor:actor,p_action:action,p_id:id,p_value:"123456789012",
    });
  });
  it("ignores forged amounts and actor fields",async()=>{
    await submit("request","partner@upi");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("affiliate_action",{
      p_actor:actor,p_action:"request",p_id:id,p_value:"partner@upi",
    });
  });
  it("requires transfer confirmation and hides database errors",async()=>{
    mocks.owner.mockReturnValue(true);
    mocks.mfa.mockResolvedValue(true);
    await submit("paid","123456789012","no");
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({error:{message:"hidden"}});
    expect(await submit("paid","123456789012")).toContain("Couldn’t confirm");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("only redirects to the gallery on confirmed acceptance",async()=>{
    mocks.rpc.mockResolvedValue({data:"existing"});
    await submit("accept","aabbccddeeff0011");
    expect(mocks.redirect).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({data:"accepted"});
    await submit("accept","aabbccddeeff0011");
    expect(mocks.redirect).toHaveBeenCalledWith("/templates");
  });
});
