import React,{createContext,useContext} from "react";
import { customerLinkRel, safeCustomerHref } from "./customer-link-security.js";
export const CustomerPreviewContext=createContext(false);
export function CustomerPreviewLink({href,target,download,ping,rel,...props}){
 const isolated=useContext(CustomerPreviewContext);
 return isolated?<a {...props} rel={rel} href="#" data-flow-destination={typeof href==="string"?href:""}/>:<a {...props} href={safeCustomerHref(href) || undefined} target={target} download={download} ping={ping} rel={customerLinkRel(target,rel)}/>;
}
